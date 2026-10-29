"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AXIS_TEXT, GRID, SERIES } from "./chart-colors";

type Bucket = { label: string; total: number; byBureau: Record<string, number> };

/** Open cases by age. One series, so no legend: the title names it. */
export function AgeingChart({ buckets }: { buckets: Bucket[] }) {
  const [table, setTable] = useState(false);
  const codes = [...new Set(buckets.flatMap((b) => Object.keys(b.byBureau)))].sort();

  return (
    <div>
      {table ? (
        <table className="w-full text-sm">
          <thead className="text-xs text-muted">
            <tr>
              <th className="py-1 text-left font-medium">Age</th>
              {codes.map((c) => <th key={c} className="py-1 text-right font-medium">{c}</th>)}
              <th className="py-1 text-right font-medium">Open</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {buckets.map((b) => (
              <tr key={b.label}>
                <td className="py-1.5">{b.label}</td>
                {codes.map((c) => <td key={c} className="py-1.5 text-right tabular-nums">{b.byBureau[c] ?? 0}</td>)}
                <td className="py-1.5 text-right font-medium tabular-nums">{b.total}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="h-56" role="img" aria-label={`Open cases by age: ${buckets.map((b) => `${b.label} ${b.total}`).join(", ")}`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={buckets} margin={{ top: 20, right: 8, bottom: 0, left: -20 }} barCategoryGap="30%">
              <CartesianGrid vertical={false} stroke={GRID} />
              <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: GRID }} tick={{ fill: AXIS_TEXT, fontSize: 12 }} />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: AXIS_TEXT, fontSize: 12 }} />
              <Tooltip
                cursor={{ fill: "#f1f5f9" }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const b = payload[0].payload as Bucket;
                  return (
                    <div className="rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-md">
                      <p className="font-semibold text-ink">{b.label}: {b.total} open</p>
                      {Object.entries(b.byBureau).sort().map(([code, n]) => (
                        <p key={code} className="text-muted">{code}: {n}</p>
                      ))}
                    </div>
                  );
                }}
              />
              <Bar dataKey="total" fill={SERIES[0]} radius={[4, 4, 0, 0]} maxBarSize={56}>
                <LabelList dataKey="total" position="top" fill="#0f172a" fontSize={12} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
      <button className="mt-2 text-xs text-accent hover:underline" onClick={() => setTable((t) => !t)}>
        {table ? "Show as chart" : "Show as table"}
      </button>
    </div>
  );
}
