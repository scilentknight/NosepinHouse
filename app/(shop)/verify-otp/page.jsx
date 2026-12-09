"use client";
import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AuthCard } from "@/components/forms/FormFields";
import { OtpVerificationPanel } from "@/components/auth/OtpVerificationPanel";

function VerifyEmail() {
  const router = useRouter();
  const email = useSearchParams().get("email") || "";
  const [done, setDone] = useState(null);

  if (!email) {
    return (
      <AuthCard title="Verify your email" subtitle="We couldn't tell which email to verify.">
        <Link href="/register" className="block text-center font-semibold text-primary-700 hover:underline">
          Back to sign up
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title={done ? "Email verified" : "Verify your email"}
      subtitle={done ?? "One last step before you can sign in."}
      footer={
        <Link href="/login" className="font-semibold text-primary-700 hover:underline">
          Back to sign in
        </Link>
      }
    >
      {done ? (
        <button
          type="button"
          onClick={() => router.push(`/login?verified=1&email=${encodeURIComponent(email)}`)}
          className="w-full rounded-full bg-primary-500 px-6 py-3 font-medium text-white hover:bg-primary-600"
        >
          Continue to sign in
        </button>
      ) : (
        <OtpVerificationPanel
          email={email}
          verifyUrl="/api/register/verify-otp"
          resendUrl="/api/register/resend-otp"
          verifyLabel="Verify email"
          onVerified={(body) => setDone(body.message)}
        />
      )}
    </AuthCard>
  );
}

export default function VerifyOtpPage() {
  return (
    <Suspense>
      <VerifyEmail />
    </Suspense>
  );
}
