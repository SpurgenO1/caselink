"use client";

import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

/** Shown if a screen crashes. The rest of the app (sidebar, top bar) keeps working. */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <Card className="mx-auto mt-10 max-w-lg p-8 text-center">
      <AlertTriangle className="mx-auto size-8 text-danger" aria-hidden />
      <h1 className="mt-3 text-lg font-semibold">This screen hit a problem</h1>
      <p className="mt-1 text-sm text-muted">Nothing was changed. Try again, or go back to the dashboard.</p>
      {error.digest && <p className="mt-2 text-xs text-muted">Reference: {error.digest}</p>}
      <div className="mt-5 flex justify-center gap-2">
        <Link href="/dashboard" className={buttonVariants({ variant: "secondary" })}>Dashboard</Link>
        <Button variant="primary" onClick={reset}>Try again</Button>
      </div>
    </Card>
  );
}
