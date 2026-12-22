// The news feed: articles grouped by incident, used by the drills page and /feed.xml.

export type NewsItem = {
  id: number;
  url: string;
  source: string;
  title: string;
  published_at: string | null;
  sort_at: string;
  summary: string | null;
  attack: string | null;
  topic: string | null;
};

export type NewsStory = {
  key: string;
  /** Headline of the first report. */
  title: string;
  /** Our own one-line summary (from the first report that has one). */
  summary: string | null;
  attack: string | null;
  /** Every report, earliest first; one per source. */
  reports: NewsItem[];
  first: string;
  latest: string;
};

/** The columns players may read (see the news_items migration). */
export const NEWS_COLUMNS = "id, url, source, title, published_at, sort_at, summary, attack, topic";

/**
 * Groups articles about the same incident (same topic) into stories, newest activity in the last
 * `days` days, ranked by how many sources covered them, then by recency.
 */
export function groupNews(items: NewsItem[], { now = new Date(), days = 7, limit = 8 } = {}): NewsStory[] {
  const since = now.getTime() - days * 24 * 3600 * 1000;
  const groups = new Map<string, NewsItem[]>();
  for (const item of items) {
    if (!/^https:\/\//i.test(item.url)) continue;
    const key = item.topic ?? `item-${item.id}`;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  const stories: NewsStory[] = [];
  for (const [key, group] of groups) {
    const sorted = [...group].sort((a, b) => a.sort_at.localeCompare(b.sort_at));
    const reports: NewsItem[] = [];
    for (const r of sorted) if (!reports.some((x) => x.source === r.source)) reports.push(r);
    const latest = sorted[sorted.length - 1].sort_at;
    if (new Date(latest).getTime() < since) continue;
    stories.push({
      key,
      title: reports[0].title,
      summary: reports.find((r) => r.summary)?.summary ?? null,
      attack: reports.find((r) => r.attack)?.attack ?? null,
      reports,
      first: reports[0].sort_at,
      latest,
    });
  }
  return stories
    .sort((a, b) => b.reports.length - a.reports.length || b.latest.localeCompare(a.latest))
    .slice(0, limit);
}

/** "today", "yesterday", "3 days ago" or a date. */
export function ago(iso: string, now = new Date()): string {
  const days = Math.floor((now.getTime() - new Date(iso).getTime()) / (24 * 3600 * 1000));
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  return new Date(iso).toLocaleDateString("en", { day: "numeric", month: "short" });
}
