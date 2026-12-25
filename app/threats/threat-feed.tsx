"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ATTACKS } from "@/lib/attacks.mjs";
import { backend } from "@/lib/backend";
import { NEWS_COLUMNS, ago, groupNews, type NewsItem, type NewsStory } from "@/lib/news";
import { splitWeeks, weekLabel } from "@/lib/weeks";
import { ByteStream, DAILY_LINES, POISONED_LINES } from "../byte-stream";
import { LoadingRings } from "../loading-rings";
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

  // The newest stories run into the agent, all of them in red.
  const stories = load.status === "ready" ? load.stories : null;
  const lines = useMemo(() => (stories?.length ? stories.slice(0, 3).map((s) => s.title) : DAILY_LINES.slice(0, 3)), [stories]);

  if (load.status === "loading") return <LoadingRings label="Loading threats" />;
  if (load.status === "error") {
    return (
      <p role="alert" className="wrap text-rose-700 dark:text-rose-400">
        We couldn&apos;t load the threats. Check your connection and reload the page.
      </p>
    );
  }

  const { drills, now } = load;
  const { latest, past } = splitWeeks(load.stories, now, (s) => s.latest);
  const shown = showPast ? past.reduce((n, w) => n + w.rows.length, 0) : (latest?.rows.length ?? 0);
  const list = (rows: NewsStory[], heading: "h2" | "h3") => (
    <ol className="space-y-3.5">
      {rows.map((story) => (
        <Story key={story.key} story={story} practice={drills.get(story.key)} now={now} heading={heading} />
      ))}
    </ol>
  );
  return (
    <>
      <ByteStream lines={lines} poison={stories?.length ? undefined : POISONED_LINES} size="small" />
      <div className="wrap space-y-7 pt-6">
        <WeekTabs path="/threats" label="Which threats" past="Past threats" showPast={showPast} count={shown ? `${shown} ${shown === 1 ? "threat" : "threats"}` : undefined} />
      {showPast ? (
        past.length === 0 ? (
          <p className="text-muted">No past threats yet. The latest ones move here when newer ones are reported.</p>
        ) : (
          past.map((w) => {
            const id = `week-${w.start.toISOString().slice(0, 10)}`;
            return (
              <section key={id} className="space-y-3.5" aria-labelledby={id}>
                <h2 id={id} className="text-[19px] font-medium">Week of {weekLabel(w.start, now)}</h2>
                {list(w.rows, "h3")}
              </section>
            );
          })
        )
      ) : latest === null ? (
        <p className="text-muted">No threats collected yet. New ones are added every day.</p>
      ) : (
        <>
          {!latest.isThisWeek && (
            <p className="text-muted">
              Nothing new reported yet this week. Here are the latest threats, from the week of {weekLabel(latest.start, now)}.
            </p>
          )}
          {list(latest.rows, "h2")}
        </>
      )}
      </div>
    </>
  );
}

function Story({ story, practice, now, heading: Heading }: { story: NewsStory; practice?: Practice; now: Date; heading: "h2" | "h3" }) {
  const attack = story.attack ? ATTACKS[story.attack as keyof typeof ATTACKS] : undefined;
  return (
    <li className="rounded-lg bg-paper px-6 py-5">
      <div className="cap mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-muted">
        {attack && <span className="font-semibold text-foreground">{attack.name}</span>}
        <span>{ago(story.latest, now)}</span>
        {story.reports.length > 1 && <span>covered by {story.reports.length} sources</span>}
      </div>
      <Heading className="text-[clamp(20px,2vw,24px)] font-medium leading-tight tracking-tight">
        <a href={story.reports[0].url} target="_blank" rel="noopener noreferrer" className="hover:underline">
          {story.title}
        </a>
      </Heading>
      {story.summary && <p className="mt-2 max-w-[70ch] text-muted">{story.summary}</p>}
      <p className="mt-2 text-sm text-muted">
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
        <Link href={`/drills/${practice.slug}`} className="btn btn-sm mt-3">
          Practise this: {practice.title} →
        </Link>
      )}
    </li>
  );
}
