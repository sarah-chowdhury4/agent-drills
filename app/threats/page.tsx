import type { Metadata } from "next";
import { Suspense } from "react";
import { ATTACKS } from "@/lib/attacks.mjs";
import { LoadingRings } from "../loading-rings";
import { TextField } from "../text-field";
import { ThreatFeed } from "./threat-feed";

export const metadata: Metadata = {
  title: "Threats · AgentDrills",
  alternates: { types: { "application/rss+xml": "/feed.xml" } },
};

export default function ThreatsPage() {
  return (
    <main className="field-box dk flex-1">
      <TextField words={Object.values(ATTACKS).map((a) => a.name)} />
      <div className="clear space-y-8 px-(--side) pb-24 min-[861px]:max-w-[60%] min-[861px]:pr-0">
        <div className="grid justify-items-start gap-3">
          <h1 className="title">Threats</h1>
          <p className="max-w-[52ch] text-lg">
            Attacks on AI coding agents and the tools they use, collected every day from security news sites and research blogs.
          </p>
          <a href="/feed.xml" className="link inline-flex min-h-11 items-center">
            Subscribe (RSS)
          </a>
        </div>
        {/* The feed reads the chosen tab from the address, which only the browser knows. */}
        <Suspense fallback={<LoadingRings label="Loading threats" />}>
          <ThreatFeed />
        </Suspense>
      </div>
    </main>
  );
}
