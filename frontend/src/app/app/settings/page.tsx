"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo } from "react";
import { PageHeader, Spinner, Tabs } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { AuditTab } from "./AuditTab";
import { EnvironmentTab } from "./EnvironmentTab";
import { InboxTab } from "./InboxTab";
import { ProfileTab } from "./ProfileTab";
import { SecurityTab } from "./SecurityTab";
import { UsersTab } from "./UsersTab";

type Tab = "profile" | "security" | "environment" | "users" | "audit" | "inbox";

function SettingsPage() {
  const { user, can } = useAuth();
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const tabs = useMemo(() => {
    const t: { key: Tab; label: string }[] = [
      { key: "profile", label: "Profile" },
      { key: "security", label: "Security" },
      { key: "environment", label: "Environment" },
    ];
    if (can("admin:users")) t.push({ key: "users", label: "Users" });
    if (can("read:audit")) t.push({ key: "audit", label: "Audit log" });
    if (can("admin:users")) t.push({ key: "inbox", label: "Inbox" });
    return t;
  }, [can]);

  const want = sp.get("tab") as Tab | null;
  const tab: Tab = tabs.some((t) => t.key === want) ? (want as Tab) : "profile";
  const setTab = (k: Tab) => router.replace(k === "profile" ? pathname : `${pathname}?tab=${k}`, { scroll: false });
  if (!user) return null;

  return (
    <div>
      <PageHeader title="Settings" subtitle={`${user.name} · ${user.email}`} />
      <div className="mb-4 overflow-x-auto">
        <Tabs tabs={tabs} value={tab} onChange={setTab} />
      </div>
      <div role="tabpanel" aria-label={tabs.find((t) => t.key === tab)?.label} className="max-w-6xl">
        {tab === "profile" && <ProfileTab />}
        {tab === "security" && <SecurityTab />}
        {tab === "environment" && <EnvironmentTab />}
        {tab === "users" && <UsersTab />}
        {tab === "audit" && <AuditTab />}
        {tab === "inbox" && <InboxTab />}
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<Spinner label="Loading settings…" />}>
      <SettingsPage />
    </Suspense>
  );
}
