"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AuthCard, TextField, PasswordField, ValidationSummary } from "@/components/forms/FormFields";
import { OtpVerificationPanel } from "@/components/auth/OtpVerificationPanel";
import { Button } from "@/components/ui/Button";
import { useFormValidation } from "@/hooks/useFormValidation";
import { postJson } from "@/lib/http";

const STEPS = ["Email", "Code", "New password"];

function Steps({ current }) {
  return (
    <ol className="mb-6 flex items-center justify-between gap-2 text-xs" aria-label="Progress">
      {STEPS.map((label, i) => (
        <li key={label} className="flex flex-1 items-center gap-2" aria-current={i === current ? "step" : undefined}>
          <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-semibold ${i <= current ? "bg-primary-500 text-white" : "bg-primary-50 text-primary-400"}`}>{i + 1}</span>
          <span className={i === current ? "font-semibold text-primary-900" : "text-gray-500"}>{label}</span>
        </li>
      ))}
    </ol>
  );
}

function EmailStep({ onSent }) {
  const form = useFormValidation("forgotPassword", { email: "" });
  const onSubmit = form.submit(async (data, { applyServerErrors }) => {
    const { ok, body } = await postJson("/api/auth/forgot-password", data);
    if (!ok) return applyServerErrors(body);
    onSent(data.email);
  });
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <TextField label="Email" type="email" autoComplete="email" {...form.bind("email")} />
      {form.formError && <ValidationSummary message={form.formError} />}
      <Button type="submit" size="lg" isLoading={form.submitting}>
        Send reset code
      </Button>
    </form>
  );
}

function PasswordStep({ email, resetToken, onExpired }) {
  const router = useRouter();
  const form = useFormValidation("resetPassword", { email, resetToken, password: "", confirmPassword: "" });
  const onSubmit = form.submit(async (data, { applyServerErrors }) => {
    const { ok, body } = await postJson("/api/auth/reset-password", { ...data, confirmPassword: form.values.confirmPassword });
    if (!ok) {
      if (/expired/i.test(body.message ?? "")) return onExpired(body.message);
      return applyServerErrors(body);
    }
    router.push(`/login?reset=1&email=${encodeURIComponent(email)}`);
  });
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <PasswordField label="New password" autoComplete="new-password" showPolicy {...form.bind("password")} />
      <PasswordField label="Confirm new password" autoComplete="new-password" {...form.bind("confirmPassword")} />
      {form.formError && <ValidationSummary message={form.formError} />}
      <Button type="submit" size="lg" isLoading={form.submitting}>
        Update password
      </Button>
    </form>
  );
}

export default function ForgotPasswordPage() {
  const [step, setStep] = useState(0);
  const [email, setEmail] = useState("");
  const [resetToken, setResetToken] = useState(null);
  const [notice, setNotice] = useState(null);

  return (
    <AuthCard
      title="Reset your password"
      subtitle={["Enter your account email and we'll send you a code.", "Enter the code from your email.", "Choose a strong new password."][step]}
      footer={
        <Link href="/login" className="font-semibold text-primary-700 hover:underline">
          Back to sign in
        </Link>
      }
    >
      <Steps current={step} />
      {notice && <p className="mb-4 rounded-xl bg-secondary-50 px-4 py-3 text-sm text-primary-900">{notice}</p>}
      {step === 0 && (
        <EmailStep
          onSent={(value) => {
            setEmail(value);
            setNotice(null);
            setStep(1);
          }}
        />
      )}
      {step === 1 && (
        <OtpVerificationPanel
          email={email}
          verifyUrl="/api/auth/verify-reset-otp"
          resendUrl="/api/auth/forgot-password"
          verifyLabel="Continue"
          onVerified={(body) => {
            setResetToken(body.data.resetToken);
            setStep(2);
          }}
        />
      )}
      {step === 2 && (
        <PasswordStep
          email={email}
          resetToken={resetToken}
          onExpired={(message) => {
            setNotice(message);
            setStep(0);
          }}
        />
      )}
    </AuthCard>
  );
}
