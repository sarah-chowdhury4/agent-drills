import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { AccountMenu } from "./account-menu";
import { AgentFace } from "./agent-face";
import { AgentGaze } from "./agent-gaze";
import { NavLinks } from "./nav-links";
import { SolvedStrip } from "./solved-strip";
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
        <header className="top">
          <div className="top-bar frame dk">
            <div className="flex flex-wrap items-center gap-x-1">
              <Link href="/" className="flex min-h-11 w-full items-center gap-2.5 pl-1.5 pr-3 font-semibold min-[561px]:w-auto">
                <AgentFace className="h-[30px] w-8" />
                AgentDrills
              </Link>
              <nav aria-label="Main" className="flex flex-wrap items-center">
                <NavLinks />
                <AccountMenu />
              </nav>
            </div>
            <SolvedStrip />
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
