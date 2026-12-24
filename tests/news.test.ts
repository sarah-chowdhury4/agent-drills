// The daily news job and the feed, with no network and no model.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ATTACK_IDS } from "../lib/attacks.mjs";
import { groupNews, type NewsItem } from "../lib/news";
import { MAX_LINK_LENGTH, linkBatches } from "../jobs/news/batches.mjs";
import { checkMessage, checkSchema, decisions, slugify, SYSTEM_PROMPT } from "../jobs/news/check.mjs";
import { parseFeed, parseJinaArticle, parseJinaListing, plainText } from "../jobs/news/fetch.mjs";
import { keywordReason } from "../jobs/news/filter.mjs";

describe("feeds", () => {
  it("reads RSS items with CDATA, entities and HTML descriptions", () => {
    const rss = `<?xml version="1.0"?><rss><channel><title>Site</title>
      <item><title><![CDATA[Fake MCP server &amp; friends]]></title><link>https://news.example.com/a</link>
        <pubDate>Mon, 21 Dec 2026 10:00:00 GMT</pubDate><description>&lt;p&gt;An &lt;b&gt;npm&lt;/b&gt; worm&lt;/p&gt;</description></item>
      <item><title>Not https</title><link>http://news.example.com/b</link></item>
    </channel></rss>`;
    const items = parseFeed(rss);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ title: "Fake MCP server & friends", url: "https://news.example.com/a", text: "An npm worm" });
    expect(items[0].published?.toISOString()).toBe("2026-12-21T10:00:00.000Z");
  });

  it("reads Atom entries and their alternate link", () => {
    const atom = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title type="html">Skill stealer</title>
      <link rel="self" href="https://blog.example.com/self"/><link rel="alternate" href="https://blog.example.com/post"/>
      <published>2026-12-20T08:00:00Z</published><summary>About PyPI</summary></entry></feed>`;
    expect(parseFeed(atom)).toEqual([
      { title: "Skill stealer", url: "https://blog.example.com/post", published: new Date("2026-12-20T08:00:00Z"), text: "About PyPI" },
    ]);
  });

  it("still reads a feed that is not well-formed XML", () => {
    const broken = `<rss><channel><item><title>Tom & Jerry's npm worm</title><link>https://x.example.com/1</link></item></channel>`;
    expect(parseFeed(broken).map((i) => i.title)).toEqual(["Tom & Jerry's npm worm"]);
  });

  it("decodes numeric entities in text", () => {
    expect(plainText("Agent&#8217;s skill &#x26; more")).toBe("Agent\u2019s skill & more");
  });
});

describe("pages read through r.jina.ai", () => {
  it("keeps links that match the pattern, with clean titles, once each", () => {
    const md = `[All](https://www.wiz.io/blog)[Research](https://www.wiz.io/blog/tag/research)
[![Image 1](https://img.example.com/a.png) ##### Research Fake skills steal tokens](https://www.wiz.io/blog/fake-skills-steal-tokens)
[Fake skills steal tokens](https://www.wiz.io/blog/fake-skills-steal-tokens?utm=1)
[Short](https://www.wiz.io/blog/abc)`;
    expect(parseJinaListing(md, "^https://www\\.wiz\\.io/blog/[a-z0-9-]{8,}$")).toEqual([
      { url: "https://www.wiz.io/blog/fake-skills-steal-tokens", title: "Research Fake skills steal tokens" }, // the longer of the two link texts
    ]);
  });

  it("reads an article's title, date and opening text", () => {
    const md = "Title: Agentic Attacks\n\nURL Source: https://www.wiz.io/blog/x\n\nPublished Time: 2026-11-23T09:46:19-05:00\n\nMarkdown Content:\nWiz [tracks](https://a.example.com) ![i](https://b.example.com/i.png) agents.";
    expect(parseJinaArticle(md)).toEqual({ title: "Agentic Attacks", published: new Date("2026-11-23T14:46:19Z"), text: "Wiz tracks agents." });
  });
});

describe("keyword filter", () => {
  it("passes agent and supply-chain news and stops the rest", () => {
    expect(keywordReason({ title: "Fake fixes in Claude Code GitHub issues push malware" })).toBe("Claude Code");
    expect(keywordReason({ title: "Compromised release on PyPI" })).toBe("PyPI");
    expect(keywordReason({ title: "Weekly roundup", text: "a prompt injection in a README" })).toBe("prompt injection");
    expect(keywordReason({ title: "Ransomware gang hits a hospital", text: "Patch your VPN." })).toBeNull();
  });
});

describe("relevance check", () => {
  it("prompt lists every attack type; the task fills every placeholder", () => {
    for (const id of ATTACK_IDS) expect(SYSTEM_PROMPT).toContain(`\`${id}\``);
    const msg = checkMessage([{ source: "Socket", title: "A headline", text: "Some text" }], [{ topic: "zotero-mcp-server-compromise", title: "Zotero" }]);
    expect(msg).not.toMatch(/\{\{\w+\}\}/);
    expect(msg).toContain("1. [Socket] A headline");
    expect(msg).toContain("- zotero-mcp-server-compromise (Zotero)");
  });

  it("schema closes every object and has no length keywords", () => {
    const text = JSON.stringify(checkSchema());
    for (const k of ["minLength", "maxLength", "minItems", "maxItems", "oneOf"]) expect(text).not.toContain(`"${k}"`);
    expect((text.match(/"type":"object"/g) ?? []).length).toBe((text.match(/"additionalProperties":false/g) ?? []).length);
  });

  it("turns the reply into safe decisions and leaves garbled ones for the next run", () => {
    const reply = JSON.stringify({
      articles: [
        { number: 1, relevant: true, summary: "  A compromised MCP server shipped malware. ", attack: "tool-poisoning", topic: "Zotero MCP Server: Compromise!" },
        { number: 2, relevant: false, summary: "", attack: null, topic: "none" },
        { number: 3, relevant: true, summary: "", attack: null, topic: "x" }, // no summary: unusable
        { number: 4, relevant: true, summary: "Something.", attack: "made-up", topic: "a-b" }, // unknown attack -> null
        { number: 9, relevant: true, summary: "Out of range.", attack: null, topic: "c" },
        { number: 1, relevant: false, summary: "", attack: null, topic: "none" }, // duplicate: first one wins
      ],
    });
    expect(decisions(reply, 5)).toEqual([
      { status: "relevant", summary: "A compromised MCP server shipped malware.", attack: "tool-poisoning", topic: "zotero-mcp-server-compromise" },
      { status: "irrelevant", summary: null, attack: null, topic: null },
      null,
      { status: "relevant", summary: "Something.", attack: null, topic: "a-b" },
      null,
    ]);
    expect(decisions("not json", 2)).toEqual([null, null]);
    expect(slugify("--Hello, World--")).toBe("hello-world");
  });
});

describe("looking up stored articles", () => {
  const links = Array.from({ length: 240 }, (_, i) => `https://news.example.com/2026/12/${"a-long-headline-".repeat(1 + (i % 12))}${i}?ref=a,b`);
  // The address the backend's client builds for .in("url", batch).
  const address = (batch: string[]) => {
    const url = new URL("https://source-upload-000000--agentdrills.backend.example.com/rest/news_items?select=url");
    url.searchParams.set("url", `in.(${batch.map((l) => `"${l}"`).join(",")})`);
    return url.href.length;
  };

  it("keeps every request's address short enough for the CDN, and every link", () => {
    expect(address(links.slice(0, 100))).toBeGreaterThan(8192); // what used to be sent
    const batches = linkBatches(links);
    for (const b of batches) expect(address(b)).toBeLessThan(5000);
    expect(batches.flat()).toEqual(links);
  });
  it("handles no links, and the longest link the job accepts", () => {
    expect(linkBatches([])).toEqual([]);
    const longest = "https://example.com/".padEnd(MAX_LINK_LENGTH, "x");
    expect(linkBatches([longest, longest, longest]).flat()).toHaveLength(3);
    expect(address([longest])).toBeLessThan(5000);
  });
});

describe("grouping stories", () => {
  const item = (id: number, source: string, topic: string | null, day: number, summary: string | null = "Summary."): NewsItem => ({
    id,
    url: `https://n.example.com/${id}`,
    source,
    title: `Headline ${id}`,
    published_at: null,
    sort_at: `2026-12-${String(day).padStart(2, "0")}T10:00:00Z`,
    summary,
    attack: null,
    topic,
  });
  const now = new Date("2026-12-22T12:00:00Z");

  it("groups by topic, one report per source, ranks by coverage then recency, and drops old stories", () => {
    const stories = groupNews(
      [
        item(1, "Socket", "zotero", 18),
        item(2, "StepSecurity", "zotero", 19),
        item(3, "Socket", "zotero", 20), // same source again: not a second report
        item(4, "Dark Reading", "worm", 21),
        item(5, "BleepingComputer", null, 21),
        item(6, "The Record", "old", 10), // outside 7 days
      ],
      { now },
    );
    expect(stories.map((s) => s.key)).toEqual(["zotero", "worm", "item-5"]);
    expect(stories[0].reports.map((r) => r.source)).toEqual(["Socket", "StepSecurity"]);
    expect(stories[0].title).toBe("Headline 1");
    expect(stories[0].latest).toBe("2026-12-20T10:00:00Z");
  });

  it("never links to anything but https", () => {
    expect(groupNews([{ ...item(1, "X", "t", 21), url: "javascript:alert(1)" }], { now })).toEqual([]);
  });
});

describe("news sources", () => {
  it("every source has a name, an https homepage and either a feed or a listing with a pattern", () => {
    const { sources } = JSON.parse(readFileSync("data/news-sources.json", "utf8"));
    expect(sources.length).toBeGreaterThan(10);
    const names = new Set<string>();
    for (const s of sources) {
      expect(names.has(s.name)).toBe(false);
      names.add(s.name);
      expect(s.homepage).toMatch(/^https:\/\//);
      expect(["news", "research", "specialist", "context"]).toContain(s.kind);
      if (s.feed) expect(s.feed).toMatch(/^https:\/\//);
      else {
        expect(s.listing).toMatch(/^https:\/\//);
        expect(() => new RegExp(s.link_pattern)).not.toThrow();
      }
    }
  });
});
