import { LayoutDashboard } from "lucide-react";
import { PageHeader } from "@/components/layout/app-shell";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata = { title: "Dashboard" };

export default function Page() {
  return (
    <>
      <PageHeader title="Dashboard" description="Totals, pending cases, alerts and bureau workload." />
      <Card>
        <EmptyState icon={LayoutDashboard} title="The dashboard comes in phase 5">
          KPI cards, the Needs your attention strip, ageing chart and bureau workload bars will show here.
        </EmptyState>
      </Card>
    </>
  );
}
