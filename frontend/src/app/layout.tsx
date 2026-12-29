import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { UsageTracker } from "@/components/UsageTracker";
import { AuthProvider } from "@/lib/auth";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "AEGISTWIN – Predict. Protect. Optimize.", template: "%s · AEGISTWIN" },
  description: "AI industrial intelligence: predictive maintenance, industrial cybersecurity and a digital twin in one platform. Demo environment with simulated data.",
};
export const viewport: Viewport = { themeColor: "#060a12", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-brand-500 focus:px-3 focus:py-2 focus:text-white">
          Skip to content
        </a>
        <AuthProvider>{children}</AuthProvider>
        <UsageTracker />
      </body>
    </html>
  );
}
