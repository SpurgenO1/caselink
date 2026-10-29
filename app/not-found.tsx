import Link from "next/link";
import { Compass } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="max-w-md text-center">
        <Compass className="mx-auto size-8 text-accent" aria-hidden />
        <h1 className="mt-3 text-xl font-semibold">Page not found</h1>
        <p className="mt-1 text-sm text-muted">The link may be old, or the page has moved.</p>
        <Link href="/dashboard" className={`${buttonVariants({ variant: "primary" })} mt-5`}>Go to the dashboard</Link>
      </div>
    </main>
  );
}
