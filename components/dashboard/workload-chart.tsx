"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AXIS_TEXT, GRID, SERIES, SURFACE } from "./chart-colors";

type Row = { id: string; code: string; name: string; pending: number; underProcess: number; transferred: number; beyondSla: number };

const PARTS = [
  { key: "pending", label: "Pending", color: SERIES[0] },
  { key: "underProcess", label: "Under process", color: SERIES[1] },
  { key: "transferred", label: "Transferred", color: SERIES[2] },
] as const;

/** Open cases per bureau, stacked by stage. Click a bar to open that bureau's cases. */
export function WorkloadChart({ rows }: { rows: Row[] }) {
  const router = useRouter();
  const [table, setTable] = useState(false);
  const data = rows.map((r) => ({ ...r, open: r.pending + r.underProcess + r.transferred }));

  return (
    <div>
      <ul className="mb-2 flex flex-wrap gap-4 text-xs text-muted" aria-label="Legend">
        {PARTS.map((p) => (
          <li key={p.key} className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm" style={{ background: p.color }} aria-hidden /> {p.label}
          </li>
        ))}
      </ul>
      {table ? (
        <table className="w-full text-sm">
          <thead className="text-xs text-muted">
            <tr>
              <th className="py-1 text-left font-medium">Bureau</th>
              {PARTS.map((p) => <th key={p.key} className="py-1 text-right font-medium">{p.label}</th>)}
              <th className="py-1 text-right font-medium">Beyond SLA</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {data.map((r) => (
              <tr key={r.id}>
                <td className="py-1.5">{r.name}</td>
                {PARTS.map((p) => <td key={p.key} className="py-1.5 text-right tabular-nums">{r[p.key]}</td>)}
                <td className="py-1.5 text-right tabular-nums">{r.beyondSla}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="h-48" role="img" aria-label={data.map((r) => `${r.name}: ${r.pending} pending, ${r.underProcess} under process, ${r.transferred} transferred`).join("; ")}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} layout="vertical" margin={{ top: 0, right: 40, bottom: 0, left: 0 }} barCategoryGap="28%">
              <CartesianGrid horizontal={false} stroke={GRID} />
              <XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: AXIS_TEXT, fontSize: 12 }} />
              <YAxis type="category" dataKey="code" width={52} tickLine={false} axisLine={false} tick={{ fill: "#0f172a", fontSize: 12, fontWeight: 600 }} />
              <Tooltip
                cursor={{ fill: "#f1f5f9" }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const r = payload[0].payload as (typeof data)[number];
                  return (
                    <div className="rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-md">
                      <p className="font-semibold text-ink">{r.name}: {r.open} open</p>
                      {PARTS.map((p) => (
                        <p key={p.key} className="flex items-center gap-1.5 text-muted">
                          <span className="size-2 rounded-sm" style={{ background: p.color }} aria-hidden /> {p.label}: {r[p.key]}
                        </p>
                      ))}
                      <p className="mt-1 text-danger">Beyond SLA: {r.beyondSla}</p>
                    </div>
                  );
                }}
              />
              {PARTS.map((p, i) => (
                <Bar
                  key={p.key}
                  dataKey={p.key}
                  stackId="open"
                  fill={p.color}
                  stroke={SURFACE}
                  strokeWidth={2}
                  radius={i === PARTS.length - 1 ? [0, 4, 4, 0] : 0}
                  cursor="pointer"
                  onClick={(d) => router.push(`/cases?bureau=${(d as unknown as { payload: Row }).payload.id}`)}
                >
                  {i === PARTS.length - 1 && (
                    <LabelList
                      position="right"
                      fill="#0f172a"
                      fontSize={12}
                      valueAccessor={(e) => (e.payload as { open: number } | undefined)?.open}
                    />
                  )}
                </Bar>
              ))}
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
