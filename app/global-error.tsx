"use client";

/** Last resort if the app's outer frame crashes, so nobody sees the browser-level error text. */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, background: "#f5f7fb", color: "#0f172a", fontFamily: "system-ui, sans-serif" }}>
        <main style={{ maxWidth: 440, margin: "18vh auto 0", padding: 24, textAlign: "center" }}>
          <h1 style={{ fontSize: 20, margin: 0 }}>This page hit a problem</h1>
          <p style={{ color: "#64748b", fontSize: 14 }}>Nothing was changed. Please try again.</p>
          <button
            onClick={() => {
              reset();
              window.location.reload();
            }}
            style={{ marginTop: 8, padding: "10px 18px", border: 0, borderRadius: 8, background: "#4338ca", color: "#fff", fontSize: 14, fontWeight: 600, cursor: "pointer" }}
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
