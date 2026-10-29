import { Building2, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { ConfidenceMeter } from "./confidence-meter";
import { WhyList, type Reason } from "./why-list";

export type MatchCandidate = {
  institution: {
    id: string;
    name: string;
    permanentId: string;
    district: string | null;
    state: string | null;
    pincode: string | null;
    regionCode: string | null;
  };
  confidence: number;
  level: "High" | "Medium";
  reasons: Reason[];
};

/** One "Did you mean…" card on the New Case form. Clicking it is the officer's confirmation. */
export function MatchCard({ match, selected, onSelect }: { match: MatchCandidate; selected: boolean; onSelect: () => void }) {
  const i = match.institution;
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        "flex w-full flex-col gap-3 rounded-card border bg-surface p-4 text-left sm:flex-row sm:items-start",
        selected ? "border-accent ring-2 ring-accent/20" : "border-line hover:border-accent",
      )}
    >
      <Building2 className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-medium">{i.name}</p>
        <p className="text-xs text-muted">
          Permanent ID {i.permanentId} · {i.district}, {i.state} {i.pincode}
        </p>
        <WhyList reasons={match.reasons} title={null} className="mt-2" />
      </div>
      <div className="flex shrink-0 items-center gap-3 sm:flex-col sm:items-end">
        <ConfidenceMeter value={match.confidence} level={match.level} className="w-32" />
        {selected ? (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-accent">
            <Check className="size-3.5" aria-hidden /> Selected
          </span>
        ) : (
          <span className="text-xs text-muted">Click to use this</span>
        )}
      </div>
    </button>
  );
}
