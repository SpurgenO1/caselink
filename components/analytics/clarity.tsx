"use client";

import Script from "next/script";
import { useEffect } from "react";

// Microsoft Clarity (free): session recordings and heatmaps of how visitors use the demo.
// Loads only when NEXT_PUBLIC_CLARITY_ID is set, so laptops and forks send nothing.

const ID = process.env.NEXT_PUBLIC_CLARITY_ID;

type ClarityFn = (...args: unknown[]) => void;

export function Clarity() {
  if (!ID) return null;
  return (
    <Script id="clarity" strategy="afterInteractive">
      {`(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window,document,"clarity","script",${JSON.stringify(ID)});`}
    </Script>
  );
}

/** Tags the recording with the demo role, so Clarity can filter sessions by officer. */
export function useClarityRole(role: string | undefined) {
  useEffect(() => {
    if (!ID || !role) return;
    // Same queue stub as the snippet, so a call made before the script loads is not lost.
    const w = window as unknown as { clarity?: ClarityFn & { q?: unknown[][] } };
    w.clarity ??= Object.assign((...args: unknown[]) => (w.clarity!.q ??= []).push(args), {});
    w.clarity("set", "role", role);
  }, [role]);
}
