import type { Metadata } from "next";
import { Callout, Container, PageHero } from "@/components/marketing/blocks";
import { ContactForm } from "@/components/marketing/ContactForm";

export const metadata: Metadata = {
  title: "Contact",
  description: "Send a message about AEGISTWIN. Messages are stored in the demo database; there is no automated reply.",
};

export default function ContactPage() {
  return (
    <>
      <PageHero eyebrow="Contact" title="Send a message" lede="Questions, corrections or feedback about the demonstration are welcome." />
      <Container className="grid gap-8 py-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="rounded-2xl border border-ink-700/80 bg-ink-850/80 p-5 sm:p-7"><ContactForm /></div>
        <aside className="space-y-4" aria-label="What happens to your message">
          <Callout tone="info" title="What happens to your message">
            It is stored in the demonstration database together with the name, e-mail and organisation you enter. An administrator can read it. There is <b>no automated reply</b> and no promised response time.
          </Callout>
          <Callout title="Please do not send">
            Confidential, personal or security-sensitive information. This is a demo environment with no service commitments.
          </Callout>
          <p className="text-xs leading-relaxed text-slate-500">Submissions are limited to a few per hour per network address to deter abuse.</p>
        </aside>
      </Container>
    </>
  );
}
