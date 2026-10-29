import { cn } from "@/lib/utils";

/** Confidence as a number, a word and a bar, so meaning never depends on colour alone. */
export function ConfidenceMeter({ value, level, className }: { value: number; level?: "High" | "Medium" | null; className?: string }) {
  const word = level ?? (value >= 75 ? "High" : value >= 50 ? "Medium" : "Low");
  const tone = word === "High" ? "bg-overlap" : word === "Medium" ? "bg-pending" : "bg-muted";
  return (
    <div className={cn("min-w-28", className)}>
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="font-semibold">{word} confidence</span>
        <span className="tabular-nums text-muted">{value}%</span>
      </div>
      <div
        className="mt-1 h-1.5 overflow-hidden rounded-full bg-line"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
        aria-label={`${word} confidence, ${value} percent`}
      >
        <div className={cn("h-full rounded-full", tone)} style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}
