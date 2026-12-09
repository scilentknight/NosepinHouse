import { redirect } from "next/navigation";

// Password reset is now a code-based flow handled entirely on /forgot-password.
export default function ResetPasswordPage() {
  redirect("/forgot-password");
}
