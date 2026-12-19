import type { Metadata } from "next";
import { Space_Grotesk, Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const displayFont = Space_Grotesk({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-display",
});

const bodyFont = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-body",
});

const monoFont = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
});

export const metadata: Metadata = {
  title: "FrostGate: Holiday Code-Freeze Gatekeeper on AWS",
  description:
    "Deterministic AST blast-radius checks, AWS Cedar policy-as-code, and atomic DynamoDB break-glass leases that keep engineering teams off call over winter holidays.",
  openGraph: {
    title: "FrostGate: Holiday Code-Freeze Gatekeeper",
    description:
      "Real GitHub PR gating powered by AWS Lambda, Cedar WASM, DynamoDB conditional writes with TTL, and SNS in ap-south-1.",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${displayFont.variable} ${bodyFont.variable} ${monoFont.variable}`}
    >
      <body className="font-sans min-h-screen">{children}</body>
    </html>
  );
}
