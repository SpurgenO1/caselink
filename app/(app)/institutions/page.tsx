import { Suspense } from "react";
import { InstitutionsList } from "./institutions-list";

export const metadata = { title: "Institutions" };

export default function InstitutionsPage() {
  return (
    <Suspense>
      <InstitutionsList />
    </Suspense>
  );
}
