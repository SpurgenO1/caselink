import { useId } from "react";
import { cn } from "@/lib/utils";

/**
 * The CaseLink seal: an original mark (not any government emblem). Lettering around a ring,
 * two linked case files in the centre. Draws in currentColor so it works on navy and on white.
 */
export function Seal({ className, title = "CaseLink" }: { className?: string; title?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 120 120" className={cn("shrink-0", className)} role="img" aria-label={title}>
      <defs>
        <path id={`ring-${id}`} d="M60,60 m-41,0 a41,41 0 1,1 82,0 a41,41 0 1,1 -82,0" />
      </defs>
      <circle cx="60" cy="60" r="57" fill="none" stroke="currentColor" strokeWidth="2.5" />
      <circle cx="60" cy="60" r="51" fill="none" stroke="currentColor" strokeWidth="1" opacity="0.55" />
      <circle cx="60" cy="60" r="32" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <text fill="currentColor" fontSize="10.5" fontWeight="700" letterSpacing="2.6" fontFamily="var(--font-inter), sans-serif">
        <textPath href={`#ring-${id}`} startOffset="2%">
          CASELINK · INTER-BUREAU · CASE FILES ·
        </textPath>
      </text>
      {/* two case files, linked */}
      <g fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">
        <path d="M42 47 h11 l4 4 h7 v20 h-22 z" />
        <path d="M56 55 h11 l4 4 h7 v20 h-22 z" opacity="0.85" />
      </g>
      <circle cx="60" cy="60" r="2.2" fill="currentColor" />
    </svg>
  );
}

/** Seal + name, for the sidebar and the login page. */
export function Wordmark({ className, subtitle = true }: { className?: string; subtitle?: boolean }) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <Seal className="size-9" />
      <span className="leading-tight">
        <span className="block text-[15px] font-bold tracking-wide">CaseLink</span>
        {subtitle && <span className="block text-[10.5px] font-medium tracking-[0.08em] uppercase opacity-70">Inter-bureau case desk</span>}
      </span>
    </span>
  );
}
