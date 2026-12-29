import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "@/components/marketing/LoginForm";
import { Spinner } from "@/components/ui";

export const metadata: Metadata = { title: "Sign in", description: "Sign in to the AEGISTWIN demo environment or continue as a guest.", robots: { index: false } };

export default function LoginPage() {
  return <Suspense fallback={<div className="mx-auto max-w-md px-4 py-16"><Spinner /></div>}><LoginForm /></Suspense>;
}
