import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { AccountMenu } from "./account-menu";
import { AgentFace } from "./agent-face";
import { AgentGaze } from "./agent-gaze";
import { NavLinks } from "./nav-links";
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
        <header className="border-b border-line">
          <div className="wrap flex min-h-[calc(var(--header)-1px)] flex-wrap items-center justify-between gap-x-6 py-2">
            <Link href="/" className="flex min-h-11 items-center gap-2.5 text-[19px] font-semibold tracking-tight">
              <AgentFace className="h-10 w-[33px]" />
              AgentDrills
            </Link>
            <nav aria-label="Main" className="-mx-3 flex flex-wrap items-center sm:mx-0 sm:gap-1">
              <NavLinks />
              <AccountMenu />
            </nav>
          </div>
        </header>
        {/* The loading screen covers the stage, and the page opens over it (globals.css). */}
        <div id="stage" className="flex flex-1 flex-col">
          <div id="page" className="flex flex-1 flex-col">
            {children}
          </div>
        </div>
        <footer className="border-t border-line text-sm text-muted">
          <div className="wrap flex flex-wrap items-center gap-x-6 gap-y-2 py-6">
            <span>All data in the drills is made up.</span>
            <Link href="/privacy" className="link">
              Privacy
            </Link>
            <a href="https://github.com/sarah-chowdhury4/agent-drills" className="link" target="_blank" rel="noopener noreferrer">
              Source code
            </a>
          </div>
        </footer>
        <AgentGaze />
        <WarmUp />
      </body>
    </html>
  );
}
