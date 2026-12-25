import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { AccountMenu } from "./account-menu";
import { WarmUp } from "./warm-up";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "AgentDrills",
  description:
    "Weekly drills that train developers to spot poisoned files and risky actions from AI coding agents.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        {/* The Trusted Types policy (see the file). A plain tag in the server's HTML, run before
            any Next.js code: next/script would add it through script.src, which the policy's own
            CSP rule blocks until the policy exists. */}
        {/* eslint-disable-next-line @next/next/no-sync-scripts -- must run before Next.js loads chunks */}
        <script src="/trusted-types.js" />
      </head>
      <body className="min-h-full flex flex-col">
        <header className="flex items-center justify-between gap-4 border-b border-zinc-200 px-4 py-3 sm:px-6 dark:border-zinc-800">
          <Link href="/" className="font-semibold">
            AgentDrills
          </Link>
          <nav className="flex items-center gap-4 text-sm">
            <Link href="/drills" className="link-nav">
              Drills
            </Link>
            <Link href="/threats" className="link-nav">
              Threats
            </Link>
            <AccountMenu />
          </nav>
        </header>
        {children}
        <footer className="flex flex-wrap gap-4 border-t border-zinc-200 px-4 py-4 text-xs text-zinc-500 dark:text-zinc-400 sm:px-6 dark:border-zinc-800">
          <span>All data in the drills is made up.</span>
          <Link href="/privacy" className="link">
            Privacy
          </Link>
          <a href="https://github.com/sarah-chowdhury4/agent-drills" className="link" target="_blank" rel="noopener noreferrer">
            Source code
          </a>
        </footer>
        <WarmUp />
      </body>
    </html>
  );
}
