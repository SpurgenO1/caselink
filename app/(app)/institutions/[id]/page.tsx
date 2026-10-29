import { Building2 } from "lucide-react";
import { PageHeader } from "@/components/layout/app-shell";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata = { title: "Institution" };

export default function InstitutionPage() {
  return (
    <>
      <PageHeader title="Institution" description="Profile with every case across bureaus." />
      <Card>
        <EmptyState icon={Building2} title="Institution 360 comes in phase 5">
          The profile, alias chips, cross-bureau timeline and replay slider will show here.
        </EmptyState>
      </Card>
    </>
  );
}
