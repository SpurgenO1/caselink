import { Building2 } from "lucide-react";
import { PageHeader } from "@/components/layout/app-shell";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata = { title: "Institutions" };

export default function Page() {
  return (
    <>
      <PageHeader title="Institutions" description="Institution profiles with every case across bureaus." />
      <Card>
        <EmptyState icon={Building2} title="Institution 360 comes in phase 5">
          Profiles, alias chips, the cross-bureau timeline and the replay slider will show here.
        </EmptyState>
      </Card>
    </>
  );
}
