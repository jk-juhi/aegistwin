import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/components/marketing/ForgotPasswordForm";

export const metadata: Metadata = { title: "Forgot password", description: "Request a password reset link for your AEGISTWIN account.", robots: { index: false } };

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}
