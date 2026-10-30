import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import "./fonts";
import type { Report } from "@/lib/services/reports";
import { formatDateTime } from "@/lib/utils";

// Any report as a landscape table. Built-in fonts have no ₹ or Devanagari glyphs, so ₹ is "Rs.".

const styles = StyleSheet.create({
  page: { padding: 36, fontSize: 9, fontFamily: "Helvetica", color: "#0F172A" },
  brand: { fontSize: 8, color: "#4338CA", letterSpacing: 1 },
  title: { fontSize: 15, fontFamily: "Helvetica-Bold", marginTop: 4 },
  subtitle: { fontSize: 9, color: "#64748B", marginTop: 2, marginBottom: 14 },
  row: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: "#E2E8F0" },
  head: { backgroundColor: "#F8FAFC", borderBottomColor: "#94A3B8" },
  total: { borderTopWidth: 1, borderTopColor: "#94A3B8", fontFamily: "Helvetica-Bold" },
  cell: { flex: 1, paddingVertical: 4, paddingHorizontal: 4 },
  numeric: { textAlign: "right" },
  headText: { fontFamily: "Helvetica-Bold", color: "#334155" },
  footer: { position: "absolute", bottom: 20, left: 36, right: 36, fontSize: 7, color: "#64748B", flexDirection: "row", justifyContent: "space-between" },
});

const clean = (v: unknown) => (v === null || v === undefined ? "" : String(v).replace(/₹/g, "Rs. "));

export function ReportDocument({ report }: { report: Report }) {
  const wide = report.columns.length > 6;
  return (
    <Document title={report.title} author="CaseLink">
      <Page size="A4" orientation={wide ? "landscape" : "portrait"} style={styles.page}>
        <Text style={styles.brand}>CASELINK · REPORT</Text>
        <Text style={styles.title}>{clean(report.title)}</Text>
        <Text style={styles.subtitle}>{clean(report.subtitle)}</Text>

        <View style={[styles.row, styles.head]} fixed>
          {report.columns.map((c) => (
            <Text key={c.key} style={[styles.cell, styles.headText, ...(c.numeric ? [styles.numeric] : [])]}>{c.label}</Text>
          ))}
        </View>
        {report.rows.map((row, i) => (
          <View key={i} style={styles.row} wrap={false}>
            {report.columns.map((c) => (
              <Text key={c.key} style={[styles.cell, ...(c.numeric ? [styles.numeric] : [])]}>{clean(row[c.key])}</Text>
            ))}
          </View>
        ))}
        {report.totals && (
          <View style={[styles.row, styles.total]} wrap={false}>
            {report.columns.map((c) => (
              <Text key={c.key} style={[styles.cell, ...(c.numeric ? [styles.numeric] : [])]}>{clean(report.totals![c.key])}</Text>
            ))}
          </View>
        )}
        {report.rows.length === 0 && <Text style={{ marginTop: 12, color: "#64748B" }}>No cases match these filters.</Text>}

        <View style={styles.footer} fixed>
          <Text>Generated {formatDateTime(report.generatedAt)} · fictional prototype data</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}
