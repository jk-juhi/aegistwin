import type { Metadata } from "next";
import { RegisterForm } from "@/components/marketing/RegisterForm";

export const metadata: Metadata = { title: "Create account", description: "Create a viewer account on the AEGISTWIN demo environment.", robots: { index: false } };

export default function RegisterPage() {
  return <RegisterForm />;
}
