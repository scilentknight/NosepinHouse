"use client";
import { useState } from "react";
import { MailCheck } from "lucide-react";
import { OtpInput } from "@/components/forms/OtpInput";
import { Button } from "@/components/ui/Button";
import { useCountdown, formatSeconds } from "@/hooks/useCountdown";
import { postJson } from "@/lib/http";
import { checkOtp } from "@/lib/validation/validationRules";

const OTP_LENGTH = Number(process.env.NEXT_PUBLIC_EMAIL_OTP_LENGTH || 6);
const RESEND_COOLDOWN = Number(process.env.NEXT_PUBLIC_OTP_RESEND_COOLDOWN || 30);

/**
 * Reusable "enter the code we emailed you" step.
 * @param verifyUrl   POST { email, otp } → success JSON
 * @param resendUrl   POST { email } → success JSON (cooldown restarts on success)
 * @param onVerified  called with the API JSON body after a successful verification
 */
export function OtpVerificationPanel({ email, verifyUrl, resendUrl, onVerified, initialCooldown = RESEND_COOLDOWN, verifyLabel = "Verify code" }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const cooldown = useCountdown(initialCooldown);

  async function verify(value = code) {
    const problem = checkOtp(value, OTP_LENGTH);
    if (problem) return setError(problem);
    setVerifying(true);
    setError(null);
    setNotice(null);
    const { ok, body } = await postJson(verifyUrl, { email, otp: value });
    setVerifying(false);
    if (!ok) {
      setError(body.errors?.otp?.[0] ?? body.message ?? "Verification failed.");
      setCode("");
      return;
    }
    onVerified?.(body);
  }

  async function resend() {
    setResending(true);
    setError(null);
    setNotice(null);
    const { ok, body, retryAfter } = await postJson(resendUrl, { email });
    setResending(false);
    if (!ok) {
      setError(body.message ?? "Could not resend the code.");
      if (retryAfter) cooldown.restart(retryAfter);
      return;
    }
    setCode("");
    setNotice("A new code is on its way. Earlier codes no longer work.");
    cooldown.restart(body.data?.resendAvailableIn ?? RESEND_COOLDOWN);
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-start gap-3 rounded-xl bg-secondary-50 px-4 py-3 text-sm text-primary-900">
        <MailCheck className="mt-0.5 h-5 w-5 shrink-0 text-secondary-600" />
        <p className="min-w-0">
          We sent a {OTP_LENGTH}-digit code to <span className="break-all font-semibold">{email}</span>. It expires in 5 minutes.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          verify();
        }}
        className="flex flex-col gap-4"
      >
        <OtpInput length={OTP_LENGTH} value={code} onChange={(v) => { setCode(v); setError(null); }} onComplete={verify} disabled={verifying} error={Boolean(error)} />
        <div aria-live="polite" className="min-h-5 text-center text-sm">
          {error && <p className="text-red-600">{error}</p>}
          {!error && notice && <p className="text-emerald-700">{notice}</p>}
        </div>
        <Button type="submit" size="lg" isLoading={verifying} disabled={code.length !== OTP_LENGTH}>
          {verifyLabel}
        </Button>
      </form>

      <div className="text-center text-sm text-gray-600">
        Didn&apos;t get it? Check spam, or{" "}
        <button
          type="button"
          onClick={resend}
          disabled={cooldown.running || resending}
          className="font-semibold text-primary-700 underline-offset-2 hover:underline disabled:cursor-not-allowed disabled:text-gray-400 disabled:no-underline"
        >
          {resending ? "sending…" : cooldown.running ? `resend in ${formatSeconds(cooldown.remaining)}` : "resend code"}
        </button>
      </div>
    </div>
  );
}

export default OtpVerificationPanel;
