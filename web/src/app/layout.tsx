import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FrostGate: Holiday Code-Freeze Gatekeeper on AWS",
  description:
    "Deterministic AST blast-radius checks, AWS Cedar policy-as-code, and atomic DynamoDB break-glass leases built on AWS Cloudscape Design System.",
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
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
