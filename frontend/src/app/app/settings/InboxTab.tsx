"use client";
import { Star } from "lucide-react";
import { Badge, Button, Card, Empty, Spinner } from "@/components/ui";
import { cn, fmtTime } from "@/lib/format";
import { useFetch } from "@/lib/hooks";
import { LoadError } from "./shared";

interface Inbox {
  feedback: { ts: number; rating: number | null; message: string; page: string | null }[];
  contact: { ts: number; name: string; email: string; company: string | null; message: string }[];
}

const CAT = /^\[(bug|idea|praise|other)\]\s*/i; // the feedback dialog sends the category as a message prefix (the API has no category field)
const CAT_TONE = { bug: "bad", idea: "brand", praise: "ok", other: "slate" } as const;

function Stars({ n }: { n: number | null }) {
  if (!n) return <span className="text-xs text-slate-500">no rating</span>;
  return (
    <span className="inline-flex" role="img" aria-label={`${n} of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} size={13} className={cn(i <= n ? "fill-amber-400 text-amber-400" : "text-slate-600")} aria-hidden="true" />
      ))}
    </span>
  );
}

export function InboxTab() {
  const { data, error, loading, reload } = useFetch<Inbox>("/admin/inbox");
  if (loading && !data) return <Spinner />;
  if (error && !data) return <LoadError error={error} retry={reload} what="the admin inbox" />;
  const fb = data?.feedback ?? [];
  const ct = data?.contact ?? [];
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card title={`Contact messages (${ct.length})`} subtitle="From the public contact form; the latest 50. There is no automated reply." actions={<Button size="sm" variant="secondary" onClick={reload}>Refresh</Button>}>
        {ct.length === 0 ? (
          <Empty>No contact messages yet.</Empty>
        ) : (
          <ul className="space-y-3">
            {ct.map((c, i) => (
              <li key={i} className="rounded-lg border border-ink-700/70 bg-ink-900/60 p-3 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium text-slate-100">{c.name}{c.company ? <span className="font-normal text-slate-400"> · {c.company}</span> : null}</span>
                  <time className="text-xs text-slate-500">{fmtTime(c.ts, true)}</time>
                </div>
                <a href={`mailto:${c.email}`} className="text-xs text-brand-300 underline">{c.email}</a>
                <p className="mt-1.5 whitespace-pre-wrap break-words text-slate-300">{c.message}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card title={`Feedback (${fb.length})`} subtitle="From the in-app feedback dialog; the latest 50.">
        {fb.length === 0 ? (
          <Empty>No feedback yet.</Empty>
        ) : (
          <ul className="space-y-3">
            {fb.map((f, i) => {
              const m = CAT.exec(f.message ?? "");
              const cat = m?.[1].toLowerCase() as keyof typeof CAT_TONE | undefined;
              const text = m ? f.message.slice(m[0].length) : f.message;
              return (
                <li key={i} className="rounded-lg border border-ink-700/70 bg-ink-900/60 p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-2">
                      <Stars n={f.rating} />
                      {cat && <Badge tone={CAT_TONE[cat]} className="capitalize">{cat}</Badge>}
                    </span>
                    <time className="text-xs text-slate-500">{fmtTime(f.ts, true)}</time>
                  </div>
                  {text ? <p className="mt-1.5 whitespace-pre-wrap break-words text-slate-300">{text}</p> : <p className="mt-1.5 text-xs text-slate-500">(no message)</p>}
                  {f.page && <p className="mt-1 font-mono text-[11px] text-slate-500">{f.page}</p>}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
