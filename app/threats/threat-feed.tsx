"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ATTACKS } from "@/lib/attacks.mjs";
import { backend } from "@/lib/backend";
import { NEWS_COLUMNS, ago, groupNews, type NewsItem, type NewsStory } from "@/lib/news";

type Practice = { slug: string; title: string };
type Load = { status: "loading" } | { status: "ready"; stories: NewsStory[]; drills: Map<string, Practice>; now: Date } | { status: "error" };

/** The stories on /threats: incidents from the daily news job, grouped across sources. */
export function ThreatFeed() {
  const [load, setLoad] = useState<Load>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const now = new Date();
        const since = new Date(now.getTime() - 14 * 24 * 3600 * 1000).toISOString();
        // Relevant articles are the ones with a summary (editors can also read the others).
        const res = await backend()
          .from("news_items")
          .select(NEWS_COLUMNS)
          .not("summary", "is", null)
          .gte("sort_at", since)
          .order("sort_at", { ascending: false })
          .limit(300);
        if (res.error) throw res.error;
        const stories = groupNews(res.data as NewsItem[], { now });
        // Drills drafted from these stories that this visitor may play (RLS: approved ones).
        const drills = new Map<string, Practice>();
        if (stories.length) {
          const d = await backend()
            .from("drills")
            .select("slug, title, news_topic")
            .in("news_topic", stories.map((st) => st.key))
            .not("published_at", "is", null);
          for (const row of (d.data ?? []) as (Practice & { news_topic: string })[]) drills.set(row.news_topic, row);
        }
        if (!cancelled) setLoad({ status: "ready", stories, drills, now });
      } catch {
        if (!cancelled) setLoad({ status: "error" });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (load.status === "loading") return <p className="text-zinc-500">Loading this week&apos;s threats…</p>;
  if (load.status === "error") {
    return (
      <p role="alert" className="text-rose-700 dark:text-rose-400">
        We couldn&apos;t load this week&apos;s threats. Check your connection and reload the page.
      </p>
    );
  }
  if (load.stories.length === 0) return <p className="text-zinc-600 dark:text-zinc-400">No new threats reported in the last 7 days.</p>;

  return (
    <ol className="space-y-3">
      {load.stories.map((story) => (
        <Story key={story.key} story={story} practice={load.drills.get(story.key)} now={load.now} />
      ))}
    </ol>
  );
}

function Story({ story, practice, now }: { story: NewsStory; practice?: Practice; now: Date }) {
  const attack = story.attack ? ATTACKS[story.attack as keyof typeof ATTACKS] : undefined;
  return (
    <li className="rounded-lg border border-zinc-300 p-4 dark:border-zinc-700">
      <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
        {attack && <span className="rounded-full bg-zinc-100 px-2 py-0.5 font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">{attack.name}</span>}
        <span>{ago(story.latest, now)}</span>
        {story.reports.length > 1 && <span>· covered by {story.reports.length} sources</span>}
      </div>
      <h2 className="font-medium leading-6">
        <a href={story.reports[0].url} target="_blank" rel="noopener noreferrer" className="link-nav">
          {story.title}
        </a>
      </h2>
      {story.summary && <p className="mt-1 text-sm leading-6 text-zinc-700 dark:text-zinc-300">{story.summary}</p>}
      <p className="mt-2 text-xs text-zinc-500">
        Reported by{" "}
        {story.reports.map((r, i) => (
          <span key={r.id}>
            {i > 0 && ", "}
            <a href={r.url} target="_blank" rel="noopener noreferrer" className="link">
              {r.source}
            </a>
          </span>
        ))}
      </p>
      {practice && (
        <Link href={`/drills/${practice.slug}`} className="btn mt-3 inline-block px-3 py-1.5 text-sm">
          Practise this: {practice.title} →
        </Link>
      )}
    </li>
  );
}
