// /feed.xml: this week's biggest threats as an RSS feed anyone can subscribe to. One entry per
// incident (articles about the same incident are grouped), linking to the first report and naming
// every source that covered it. Reads with the publishable key, so it sees exactly what a guest sees.
import { cacheLife } from "next/cache";
import { createClient } from "@aws-amplifygen3/backend-client-js";
import { ATTACKS } from "@/lib/attacks.mjs";
import { NEWS_COLUMNS, groupNews, type NewsItem } from "@/lib/news";

async function recentNews(): Promise<NewsItem[]> {
  "use cache";
  cacheLife("hours");
  const db = createClient(process.env.AMPLIFY_BACKEND_URL!, process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY!);
  const since = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
  const res = await db.from("news_items").select(NEWS_COLUMNS).not("summary", "is", null).gte("sort_at", since).order("sort_at", { ascending: false }).limit(500);
  if (res.error) throw new Error(`news_items: ${res.error.message}`);
  return res.data as NewsItem[];
}

function xml(s: string): string {
  return s.replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]!);
}

export async function GET(request: Request) {
  const origin = new URL(request.url).origin;
  let items: NewsItem[];
  try {
    items = await recentNews();
  } catch {
    return new Response("The feed is unavailable right now. Try again later.", { status: 503, headers: { "Retry-After": "600" } });
  }
  const stories = groupNews(items, { days: 30, limit: 50 }).sort((a, b) => b.latest.localeCompare(a.latest));
  const entries = stories
    .map((s) => {
      const attack = s.attack ? ATTACKS[s.attack as keyof typeof ATTACKS]?.name : undefined;
      const sources = s.reports.map((r) => r.source).join(", ");
      const summary = s.summary && !/[.!?]$/.test(s.summary) ? `${s.summary}.` : s.summary;
      const description = [summary, attack ? `Attack type: ${attack}.` : "", `Reported by ${sources}.`].filter(Boolean).join(" ");
      return [
        "    <item>",
        `      <title>${xml(s.title)}</title>`,
        `      <link>${xml(s.reports[0].url)}</link>`,
        `      <guid isPermaLink="false">agentdrills-${xml(s.key)}</guid>`,
        `      <pubDate>${new Date(s.first).toUTCString()}</pubDate>`,
        attack ? `      <category>${xml(attack)}</category>` : "",
        `      <description>${xml(description)}</description>`,
        "    </item>",
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n");

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>AgentDrills: threats to AI coding agents</title>
    <link>${xml(origin)}/threats</link>
    <atom:link href="${xml(origin)}/feed.xml" rel="self" type="application/rss+xml"/>
    <description>Attacks on AI coding agents and the tools they use, collected every day from security news sites and research blogs and grouped by incident.</description>
    <language>en</language>
${entries}
  </channel>
</rss>
`;
  return new Response(body, { headers: { "Content-Type": "application/rss+xml; charset=utf-8" } });
}
