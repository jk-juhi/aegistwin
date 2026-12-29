import { PageHeader, Card } from "./ui";
export function Placeholder({ title }: { title: string }) {
  return (
    <div>
      <PageHeader title={title} subtitle="This page is being built." />
      <Card>Coming soon.</Card>
    </div>
  );
}
