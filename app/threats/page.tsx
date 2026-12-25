import type { Metadata } from "next";
import { ThreatFeed } from "./threat-feed";

export const metadata: Metadata = {
  title: "Threats · AgentDrills",
  alternates: { types: { "application/rss+xml": "/feed.xml" } },
};

export default function ThreatsPage() {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 space-y-4 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-semibold">This week&apos;s biggest threats</h1>
        <a href="/feed.xml" className="link text-sm">
          Subscribe (RSS)
        </a>
      </div>
      <p className="text-sm leading-6 text-zinc-600 dark:text-zinc-400">
        Attacks on AI coding agents and the tools they use, collected every day from security news sites and research blogs.
      </p>
      <ThreatFeed />
    </main>
  );
}
