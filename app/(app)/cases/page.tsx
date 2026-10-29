import { Suspense } from "react";
import { CasesList } from "./cases-list";

export const metadata = { title: "Cases" };

export default function CasesPage() {
  return (
    <Suspense>
      <CasesList />
    </Suspense>
  );
}
