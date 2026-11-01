import { Suspense } from "react";
import { GitMerge, History, Search, Users } from "lucide-react";
import { Seal, Wordmark } from "@/components/brand/seal";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

const STEPS = [
  {
    icon: Search,
    title: "Finds the same college under any spelling",
    body: "“Tamirabarani Inst of Tech” is matched to the institution on record, with the reasons shown.",
  },
  {
    icon: GitMerge,
    title: "Flags overlapping cases across bureaus",
    body: "A grievance in PGRC and an inquiry in RB about the same college are put side by side.",
  },
  {
    icon: Users,
    title: "Makes bureaus coordinate before they act",
    body: "One bureau leads; the others’ final actions wait for its acknowledgement.",
  },
  {
    icon: History,
    title: "Keeps a history nobody can quietly edit",
    body: "Every action is hash-chained, so any later change shows up in the audit check.",
  },
];

export default function LoginPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <div className="tricolour" />
      <main className="grid flex-1 lg:grid-cols-[1.15fr_1fr]">
        <section className="guilloche relative hidden overflow-hidden px-12 py-10 text-white lg:flex lg:flex-col xl:px-16">
          <Wordmark className="text-white" />

          <div className="my-auto max-w-xl py-10">
            <p className="text-xs font-semibold tracking-[0.18em] text-saffron uppercase">For AICTE bureaus and regional offices</p>
            <h1 className="mt-4 text-[40px] leading-[1.1] font-semibold tracking-tight">
              Every complaint about an institution, from every bureau, in one file.
            </h1>
            <p className="mt-4 text-[15px] leading-relaxed text-navy-ink/85">
              CaseLink links cases about the same institution, explains why it thinks they are related, and asks bureaus to
              coordinate before acting. The system suggests; officers always decide.
            </p>

            <ol className="mt-9 grid gap-5 sm:grid-cols-2">
              {STEPS.map(({ icon: Icon, title, body }, i) => (
                <li key={title} className="rounded-xl border border-white/10 bg-white/[0.04] p-4">
                  <p className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.12em] text-navy-ink/70 uppercase">
                    <span className="flex size-6 items-center justify-center rounded-full bg-white/10 text-white">
                      <Icon className="size-3.5" aria-hidden />
                    </span>
                    Step {i + 1}
                  </p>
                  <p className="mt-2 text-sm font-semibold">{title}</p>
                  <p className="mt-1 text-[13px] leading-snug text-navy-ink/75">{body}</p>
                </li>
              ))}
            </ol>
          </div>

          <p className="text-xs text-navy-ink/60">
            Smart India Hackathon prototype · Problem statement SIH26264 · All institutions, people and complaints are fictional.
          </p>

          {/* The seal, large and faint, as a watermark. */}
          <Seal className="pointer-events-none absolute -right-24 -bottom-24 size-[420px] text-white/[0.05]" title="" />
        </section>

        <section className="flex items-center justify-center bg-page px-5 py-10 sm:px-8">
          <div className="w-full max-w-[440px]">
            <div className="mb-8 lg:hidden">
              <Wordmark className="text-navy" />
            </div>
            <div className="rounded-2xl border border-line bg-surface p-7 shadow-lift sm:p-8">
              <p className="eyebrow">Try CaseLink</p>
              <h2 className="mt-1.5 text-2xl font-semibold">Pick an officer to sign in as</h2>
              <p className="mt-1 text-sm text-muted">No password needed. Each officer sees CaseLink from their own desk. Sign out to try another.</p>
              <Suspense>
                <LoginForm />
              </Suspense>
            </div>
            <p className="mt-6 text-center text-xs text-muted">All officers, institutions and complaints here are fictional. Every action is recorded in the audit trail, and Microsoft Clarity records how the demo is used so we can improve it.</p>
          </div>
        </section>
      </main>
    </div>
  );
}
