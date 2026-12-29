import type { Metadata } from "next";
import { Suspense } from "react";
import { ResetPasswordForm } from "@/components/marketing/ResetPasswordForm";
import { Spinner } from "@/components/ui";

export const metadata: Metadata = { title: "Reset password", description: "Choose a new password for your AEGISTWIN account.", robots: { index: false, follow: false } };

export default function ResetPasswordPage() {
  return <Suspense fallback={<div className="mx-auto max-w-md px-4 py-16"><Spinner /></div>}><ResetPasswordForm /></Suspense>;
}
