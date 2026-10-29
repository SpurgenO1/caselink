import { Users } from "lucide-react";
import { PageHeader } from "@/components/layout/app-shell";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata = { title: "Coordination" };

export default function Page() {
  return (
    <>
      <PageHeader title="Coordination" description="Linked case groups, lead bureaus and acknowledgement requests." />
      <Card>
        <EmptyState icon={Users} title="Coordination comes in phase 3">
          Case groups, the Lead Bureau Protocol and coordination notes will show here.
        </EmptyState>
      </Card>
    </>
  );
}
