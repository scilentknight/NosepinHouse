"use client";
import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";
import { AuthCard, TextField, PasswordField, ValidationSummary } from "@/components/forms/FormFields";
import { Button } from "@/components/ui/Button";
import { useFormValidation } from "@/hooks/useFormValidation";
import { postJson } from "@/lib/http";

/** Only same-site relative paths are accepted as post-login redirects (prevents open redirects). */
function safeCallback(value) {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : null;
}

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const callbackUrl = safeCallback(params.get("callbackUrl"));
  const form = useFormValidation("login", { email: params.get("email") || "", password: "" });
  const [unverifiedEmail, setUnverifiedEmail] = useState(null);

  const banner = params.get("verified")
    ? "Email verified — sign in to continue."
    : params.get("reset")
      ? "Password updated — sign in with your new password."
      : params.get("registered")
        ? "Account created — sign in to continue."
        : null;

  const onSubmit = form.submit(async (data, { setFormError }) => {
    setUnverifiedEmail(null);
    const result = await signIn("credentials", { ...data, redirect: false });
    if (result?.error) {
      if (result.error === "EMAIL_NOT_VERIFIED") {
        setUnverifiedEmail(data.email);
        return;
      }
      setFormError(["CredentialsSignin", "Default"].includes(result.error) ? "Invalid email or password." : result.error);
      return;
    }
    const session = await fetch("/api/auth/session").then((r) => r.json()).catch(() => null);
    const fallback = session?.user?.role === "ADMIN" ? "/admin" : "/account";
    router.push(callbackUrl ?? fallback);
    router.refresh();
  });

  async function goVerify() {
    await postJson("/api/register/resend-otp", { email: unverifiedEmail });
    router.push(`/verify-otp?email=${encodeURIComponent(unverifiedEmail)}`);
  }

  return (
    <AuthCard
      title="Welcome back"
      subtitle="Sign in to your NOSEPIN HOUSE account."
      footer={
        <>
          New here?{" "}
          <Link href="/register" className="font-semibold text-primary-700 hover:underline">
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {banner && <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{banner}</p>}
        <TextField label="Email" type="email" autoComplete="email" {...form.bind("email")} />
        <div className="flex flex-col gap-1.5">
          <PasswordField label="Password" autoComplete="current-password" {...form.bind("password")} />
          <Link href="/forgot-password" className="self-end text-xs font-semibold text-primary-700 hover:underline">
            Forgot password?
          </Link>
        </div>

        {form.formError && <ValidationSummary message={form.formError} />}
        {unverifiedEmail && (
          <div className="rounded-xl border border-secondary-200 bg-secondary-50 px-4 py-3 text-sm text-primary-900">
            <p>Your email isn&apos;t verified yet. We can send you a new code.</p>
            <button type="button" onClick={goVerify} className="mt-2 font-semibold text-primary-700 underline">
              Send code &amp; verify
            </button>
          </div>
        )}

        <Button type="submit" size="lg" isLoading={form.submitting}>
          Sign in
        </Button>
      </form>
    </AuthCard>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
