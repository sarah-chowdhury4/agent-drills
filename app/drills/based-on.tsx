"use client";

import { useEffect, useState } from "react";
import { backend } from "@/lib/backend";
import { NEWS_COLUMNS, groupNews, type NewsItem, type NewsStory } from "@/lib/news";

/** "Based on a real incident": the news story a drill was drafted from, with every report linked. */
export function BasedOn({ topic, className = "" }: { topic: string; className?: string }) {
  const [story, setStory] = useState<NewsStory | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await backend().from("news_items").select(NEWS_COLUMNS).eq("topic", topic).not("summary", "is", null).limit(20);
      if (cancelled || res.error || !res.data?.length) return;
      // A story can be older than a week by the time someone plays its drill: no date window here.
      setStory(groupNews(res.data as NewsItem[], { now: new Date(), days: 100_000, limit: 1 })[0] ?? null);
    })();
    return () => {
      cancelled = true;
    };
  }, [topic]);

  if (!story) return null;
  return (
    <p className={`text-sm leading-6 text-zinc-600 dark:text-zinc-400 ${className}`}>
      <span className="font-medium text-zinc-800 dark:text-zinc-200">Based on a real incident:</span> {story.summary} Reported by{" "}
      {story.reports.map((r, i) => (
        <span key={r.id}>
          {i > 0 && ", "}
          <a href={r.url} target="_blank" rel="noopener noreferrer" className="underline">
            {r.source}
          </a>
        </span>
      ))}
      . The drill uses made-up names and files.
    </p>
  );
}
