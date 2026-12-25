"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ATTACKS } from "@/lib/attacks.mjs";
import { backend } from "@/lib/backend";
import { NEWS_COLUMNS, ago, groupNews, type NewsItem, type NewsStory } from "@/lib/news";
import { splitWeeks, weekLabel } from "@/lib/weeks";
import { WeekTabs } from "../week-tabs";

type Practice = { slug: string; title: string };
type Load = { status: "loading" } | { status: "ready"; stories: NewsStory[]; drills: Map<string, Practice>; now: Date } | { status: "error" };

/**
 * The stories on /threats: articles from the daily news job, grouped by incident, in two tabs: this
 * week's, and every older one by week. A story is in the week of its latest report.
 */
export function ThreatFeed() {
  const showPast = useSearchParams().get("show") === "past";
  const [load, setLoad] = useState<Load>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const now = new Date();
        const [news, played] = await Promise.all([
          // Relevant articles are the ones with a summary (editors can also read the others). About
          // ten a week; if they ever pass the limit, the oldest are left out.
          backend().from("news_items").select(NEWS_COLUMNS).not("summary", "is", null).order("sort_at", { ascending: false }).limit(1000),
          // Drills drafted from a story that this visitor may play (RLS: approved ones).
          backend().from("drills").select("slug, title, news_topic").not("news_topic", "is", null).not("published_at", "is", null),
        ]);
        if (news.error) throw news.error;
        const stories = groupNews(news.data as NewsItem[], { now, days: Infinity, limit: Infinity });
        const drills = new Map(((played.data ?? []) as (Practice & { news_topic: string })[]).map((d) => [d.news_topic, d]));
        if (!cancelled) setLoad({ status: "ready", stories, drills, now });
      } catch {
        if (!cancelled) setLoad({ status: "error" });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (load.status === "loading") return <p className="text-zinc-500 dark:text-zinc-400">Loading threats…</p>;
  if (load.status === "error") {
    return (
      <p role="alert" className="text-rose-700 dark:text-rose-400">
        We couldn&apos;t load the threats. Check your connection and reload the page.
      </p>
    );
  }

  const { stories, drills, now } = load;
  const { latest, past } = splitWeeks(stories, now, (s) => s.latest);
  const list = (rows: NewsStory[], heading: "h2" | "h3") => (
    <ol className="space-y-3">
      {rows.map((story) => (
        <Story key={story.key} story={story} practice={drills.get(story.key)} now={now} heading={heading} />
      ))}
    </ol>
  );
  return (
    <div className="space-y-6">
      <WeekTabs path="/threats" label="Which threats" past="Past Threats" showPast={showPast} />
      {showPast ? (
        past.length === 0 ? (
          <p className="text-zinc-600 dark:text-zinc-400">No past threats yet. The latest ones move here when newer ones are reported.</p>
        ) : (
          past.map((w) => {
            const id = `week-${w.start.toISOString().slice(0, 10)}`;
            return (
              <section key={id} className="space-y-2" aria-labelledby={id}>
                <h2 id={id} className="font-semibold">Week of {weekLabel(w.start, now)}</h2>
                {list(w.rows, "h3")}
              </section>
            );
          })
        )
      ) : latest === null ? (
        <p className="text-zinc-600 dark:text-zinc-400">No threats collected yet. New ones are added every day.</p>
      ) : (
        <>
          {!latest.isThisWeek && (
            <p className="text-zinc-600 dark:text-zinc-400">
              Nothing new reported yet this week. Here are the latest threats, from the week of {weekLabel(latest.start, now)}.
            </p>
          )}
          {list(latest.rows, "h2")}
        </>
      )}
    </div>
  );
}

function Story({ story, practice, now, heading: Heading }: { story: NewsStory; practice?: Practice; now: Date; heading: "h2" | "h3" }) {
  const attack = story.attack ? ATTACKS[story.attack as keyof typeof ATTACKS] : undefined;
  return (
    <li className="rounded-lg border border-zinc-300 p-4 dark:border-zinc-700">
      <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
        {attack && <span className="rounded-full bg-zinc-100 px-2 py-0.5 font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">{attack.name}</span>}
        <span>{ago(story.latest, now)}</span>
        {story.reports.length > 1 && <span>· covered by {story.reports.length} sources</span>}
      </div>
      <Heading className="font-medium leading-6">
        <a href={story.reports[0].url} target="_blank" rel="noopener noreferrer" className="link-nav">
          {story.title}
        </a>
      </Heading>
      {story.summary && <p className="mt-1 text-sm leading-6 text-zinc-700 dark:text-zinc-300">{story.summary}</p>}
      <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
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
