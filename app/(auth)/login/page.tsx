import { Suspense } from "react";
import { Link2 } from "lucide-react";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <main className="grid min-h-screen lg:grid-cols-[1fr_520px]">
      <section className="hidden flex-col justify-between bg-ink p-12 text-white lg:flex">
        <div className="flex items-center gap-2 text-lg font-semibold">
          <Link2 className="size-5" aria-hidden /> CaseLink
        </div>
        <div className="max-w-lg">
          <p className="text-3xl font-semibold leading-tight">
            Every complaint about an institution, from every bureau, in one place.
          </p>
          <p className="mt-4 text-slate-300">
            CaseLink finds cases about the same institution, explains why it thinks they are related, and asks
            bureaus to coordinate before they act. Officers always decide.
          </p>
        </div>
        <p className="text-xs text-slate-400">Prototype for SIH26264. All institutions, people and complaints are fictional.</p>
      </section>

      <section className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-2 text-lg font-semibold lg:hidden">
            <Link2 className="size-5 text-accent" aria-hidden /> CaseLink
          </div>
          <h1 className="text-2xl font-semibold">Sign in</h1>
          <p className="mt-1 text-muted">Use your officer email and password.</p>
          <Suspense>
            <LoginForm />
          </Suspense>
        </div>
      </section>
    </main>
  );
}
