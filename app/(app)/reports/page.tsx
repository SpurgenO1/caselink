import { FileText } from "lucide-react";
import { PageHeader } from "@/components/layout/app-shell";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata = { title: "Reports" };

export default function Page() {
  return (
    <>
      <PageHeader title="Reports" description="Bureau, region, ageing, disposal and overlap reports." />
      <Card>
        <EmptyState icon={FileText} title="Reports come in phase 5">
          Report cards with filters, preview and PDF / CSV export will show here.
        </EmptyState>
      </Card>
    </>
  );
}
