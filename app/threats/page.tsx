import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingRings } from "../loading-rings";
import { ThreatFeed } from "./threat-feed";

export const metadata: Metadata = {
  title: "Threats · AgentDrills",
  alternates: { types: { "application/rss+xml": "/feed.xml" } },
};

export default function ThreatsPage() {
  return (
    <main className="flex-1 pb-16 pt-[clamp(34px,5vw,60px)]">
      <div className="wrap mb-5 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="title">Threats</h1>
          <a href="/feed.xml" className="link inline-flex min-h-11 items-center">
            Subscribe (RSS)
          </a>
        </div>
        <p className="max-w-[60ch] text-lg text-muted">
          Attacks on AI coding agents and the tools they use, collected every day from security news sites and research blogs.
        </p>
      </div>
      {/* The feed reads the chosen tab from the address, which only the browser knows. */}
      <Suspense fallback={<LoadingRings label="Loading threats" />}>
        <ThreatFeed />
      </Suspense>
    </main>
  );
}
