import type { Metadata } from "next";
import { IBM_Plex_Mono, Inter, Noto_Sans_Devanagari } from "next/font/google";
import { Clarity } from "@/components/analytics/clarity";
import { Providers } from "@/components/providers";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
// File numbers, Permanent IDs and case numbers read like typed file references.
const plexMono = IBM_Plex_Mono({ variable: "--font-plex-mono", subsets: ["latin"], weight: ["400", "500", "600"] });
const devanagari = Noto_Sans_Devanagari({
  variable: "--font-devanagari",
  subsets: ["devanagari"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: { default: "CaseLink", template: "%s · CaseLink" },
  description: "One window for complaints and cases across AICTE bureaus.",
  openGraph: {
    title: "CaseLink",
    description: "Every complaint about an institution, from every bureau, in one file. Smart India Hackathon prototype.",
    type: "website",
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${inter.variable} ${plexMono.variable} ${devanagari.variable} font-sans antialiased`}>
        <Providers>{children}</Providers>
        <Clarity />
      </body>
    </html>
  );
}
