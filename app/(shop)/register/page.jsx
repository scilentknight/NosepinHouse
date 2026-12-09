"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AuthCard, TextField, PasswordField, PhoneField, ValidationSummary } from "@/components/forms/FormFields";
import { Button } from "@/components/ui/Button";
import { useFormValidation } from "@/hooks/useFormValidation";
import { postJson } from "@/lib/http";

const LABELS = { name: "Name", email: "Email", phone: "Phone", phoneCountryCode: "Country code", password: "Password", confirmPassword: "Confirm password" };

export default function RegisterPage() {
  const router = useRouter();
  const form = useFormValidation("register", { name: "", email: "", phoneCountryCode: "+977", phone: "", password: "", confirmPassword: "" });

  const onSubmit = form.submit(async (data, { applyServerErrors }) => {
    const { ok, body } = await postJson("/api/register", { ...data, confirmPassword: form.values.confirmPassword });
    if (!ok) return applyServerErrors(body);
    if (body.pendingVerification) {
      router.push(`/verify-otp?email=${encodeURIComponent(body.data.email)}`);
    } else {
      router.push("/login?registered=1");
    }
  });

  return (
    <AuthCard
      title="Create your account"
      subtitle="Save favourites, track orders and get recommendations picked for your style."
      footer={
        <>
          Already have an account?{" "}
          <Link href="/login" className="font-semibold text-primary-700 hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <TextField label="Full name" autoComplete="name" placeholder="Ram Thapa" {...form.bind("name")} />
        <TextField label="Email" type="email" autoComplete="email" placeholder="you@example.com" {...form.bind("email")} />
        <PhoneField
          codeProps={form.bind("phoneCountryCode")}
          numberProps={form.bind("phone")}
          error={form.errors.phone?.join(" ") || form.errors.phoneCountryCode?.join(" ")}
        />
        <PasswordField label="Password" autoComplete="new-password" showPolicy {...form.bind("password")} />
        <PasswordField label="Confirm password" autoComplete="new-password" {...form.bind("confirmPassword")} />

        {form.submitted && form.errorCount > 1 && <ValidationSummary errors={form.errors} labels={LABELS} />}
        {form.formError && <ValidationSummary message={form.formError} />}

        <Button type="submit" size="lg" isLoading={form.submitting} className="mt-1">
          Create account
        </Button>
        <p className="text-center text-xs text-gray-500">We&apos;ll email you a 6-digit code to verify your address.</p>
      </form>
    </AuthCard>
  );
}
