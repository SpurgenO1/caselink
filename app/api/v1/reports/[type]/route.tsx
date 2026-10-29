import { renderToBuffer } from "@react-pdf/renderer";
import { NextResponse } from "next/server";
import { errors, parseQuery, route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { ReportDocument } from "@/lib/pdf/report-document";
import { ReportQuery, ReportType } from "@/lib/schemas";
import { buildReport, toCsv } from "@/lib/services/reports";

export const runtime = "nodejs";

/** GET /reports/:type?format=json|csv|pdf plus the filters. */
export const GET = route<{ type: string }>(async (req, { type }) => {
  const user = await requireUser();
  const kind = ReportType.safeParse(type);
  if (!kind.success) throw errors.notFound("Report");
  const q = parseQuery(req, ReportQuery);
  const report = await buildReport(user, kind.data, q);
  const file = `caselink-${kind.data}-${report.generatedAt.slice(0, 10)}`;
  if (q.format === "csv") {
    return new NextResponse(toCsv(report), {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${file}.csv"` },
    });
  }
  if (q.format === "pdf") {
    const pdf = await renderToBuffer(<ReportDocument report={report} />);
    return new NextResponse(new Uint8Array(pdf), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${file}.pdf"` },
    });
  }
  return report;
});
