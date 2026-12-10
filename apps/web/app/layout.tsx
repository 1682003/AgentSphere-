import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AgentSphere | AI Agent Platform",
  description: "Multi-tenant AI agent and workflow automation platform"
};

export default function RootLayout({
  children
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
