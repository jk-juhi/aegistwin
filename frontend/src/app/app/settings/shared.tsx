"use client";
import { ApiError } from "@/lib/api";
import { Card, ErrorBox } from "@/components/ui";

/** Error state with the graceful 403 message every page needs. */
export function LoadError({ error, retry, what }: { error: Error; retry: () => void; what: string }) {
  if (error instanceof ApiError && error.status === 403) {
    return (
      <Card>
        <p className="text-sm text-slate-300">Your role cannot view {what}. {error.message}</p>
      </Card>
    );
  }
  return <ErrorBox error={error} retry={retry} />;
}
