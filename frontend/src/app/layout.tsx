import type { Metadata } from "next";
import { Geist, Geist_Mono, Inter } from "next/font/google";
import "./globals.css";
import { AppShell } from "@/components/layout";
import { Frontend2Providers } from "@/components/providers/Frontend2Providers";

const geistSans = Geist({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600"],
  variable: "--font-display",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600"],
  variable: "--font-sans",
});

const geistMono = Geist_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
});

export const metadata: Metadata = {
  title: "ICA — Intelligent Coding Agent",
  description:
    "Repo-grounded AI engineering platform with AST RAG indexing, multi-provider free routing, and isolated Docker sandboxes.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`dark ${geistSans.variable} ${inter.variable} ${geistMono.variable}`}
      suppressHydrationWarning
    >
      <body className="min-h-screen bg-[#090802] font-sans text-[#f5f5f5] antialiased overflow-x-clip">
        <Frontend2Providers>
          <AppShell>{children}</AppShell>
        </Frontend2Providers>
      </body>
    </html>
  );
}
