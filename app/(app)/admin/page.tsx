import { Settings } from "lucide-react";
import { PageHeader } from "@/components/layout/app-shell";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata = { title: "Admin" };

export default function Page() {
  return (
    <>
      <PageHeader title="Admin" description="Thresholds, SLA rules, keywords, users and the demo clock." />
      <Card>
        <EmptyState icon={Settings} title="Admin comes in phases 4 and 5">
          Settings are already stored in the database; these screens let you change them.
        </EmptyState>
      </Card>
    </>
  );
}
