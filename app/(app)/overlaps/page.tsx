import { GitMerge } from "lucide-react";
import { PageHeader } from "@/components/layout/app-shell";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata = { title: "Overlaps" };

export default function Page() {
  return (
    <>
      <PageHeader title="Overlaps" description="Cases that may be about the same institution or issue." />
      <Card>
        <EmptyState icon={GitMerge} title="No overlaps right now">
          New cases are checked automatically once matching is built in phase 2.
        </EmptyState>
      </Card>
    </>
  );
}
