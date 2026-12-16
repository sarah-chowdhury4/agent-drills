// The ingest job's pure parts: relevance, stored summaries, ATLAS parsing and suggestions,
// source normalisation and dedupe keys. No network.
import { describe, expect, it } from "vitest";
import { techniquesFrom } from "../jobs/ingest/atlas.mjs";
import { normalizeGithub } from "../jobs/ingest/github.mjs";
import { normalizeOsv } from "../jobs/ingest/osv.mjs";
import { factSummary, loadRules, nextLink, relevanceReason, suggestAtlas } from "../jobs/ingest/relevance.mjs";

const rules = loadRules("data/agent-packages.json");

type Item = { ecosystem: string; packages: string[]; cwe_ids: string[]; kind?: string };
const item = (packages: string[], extra: Partial<Item> = {}): Item => ({ ecosystem: "npm", packages, cwe_ids: [], ...extra });

// A made-up GitHub advisory in the API's shape (no real advisory text).
const ghAdvisory = {
  ghsa_id: "GHSA-aaaa-bbbb-cccc",
  html_url: "https://github.com/advisories/GHSA-aaaa-bbbb-cccc",
  summary: "Example summary that must never be stored",
  description: "Example description that must never be stored. Mentions an MCP server.",
  type: "reviewed",
  severity: "high",
  published_at: "2026-12-01T10:00:00Z",
  withdrawn_at: null,
  identifiers: [{ type: "GHSA", value: "GHSA-aaaa-bbbb-cccc" }, { type: "CVE", value: "CVE-2026-00001" }],
  cwes: [{ cwe_id: "CWE-78", name: "OS Command Injection" }],
  vulnerabilities: [{ package: { ecosystem: "npm", name: "example-mcp-server" }, vulnerable_version_range: "< 1.2.0", first_patched_version: "1.2.0" }],
};

describe("relevance", () => {
  it("keeps listed packages, MCP-named packages and agent keywords", () => {
    expect(relevanceReason(item(["@modelcontextprotocol/sdk"]), "", rules)).toMatch(/listed package/);
    expect(relevanceReason(item(["weather-mcp-server"]), "", rules)).toMatch(/mcp/);
    expect(relevanceReason(item(["@acme/langchain-tools"]), "", rules)).toMatch(/langchain/);
    expect(relevanceReason(item(["some-lib"]), "Lets a crafted page perform prompt injection.", rules)).toMatch(/prompt injection/);
    expect(relevanceReason(item(["some-lib"], { cwe_ids: ["CWE-1427"] }), "", rules)).toBe("CWE-1427");
  });

  it("drops unrelated packages, including look-alikes", () => {
    expect(relevanceReason(item(["left-pad"]), "A regular expression denial of service.", rules)).toBeNull();
    expect(relevanceReason(item(["https-proxy-agent"]), "", rules)).toBeNull();
    expect(relevanceReason(item(["mcpkg-utils"]), "", rules)).toBeNull();
    // General ML text isn't enough on its own.
    expect(relevanceReason(item(["some-ml-lib"]), "An LLM evaluation dashboard leaks tokens.", rules)).toBeNull();
  });
});

describe("stored text", () => {
  it("the summary is built from fields, never from the advisory's own text", () => {
    const n = normalizeGithub(ghAdvisory);
    const summary = factSummary({ ...n.item, atlas_suggested: [] });
    expect(summary).toBe("High-severity vulnerability (CWE-78) in npm package example-mcp-server. Fixed in 1.2.0. Published 2026-12-01.");
    const stored = JSON.stringify({ ...n.item, summary });
    expect(stored).not.toContain("must never be stored");
  });

  it("malware gets its own wording", () => {
    expect(factSummary({ kind: "malware", ecosystem: "pip", packages: ["evil-pkg"], cwe_ids: [], published_at: "2026-11-30T00:00:00Z" })).toBe(
      "Malicious PyPI package reported: evil-pkg. Published 2026-11-30.",
    );
  });
});

describe("dedupe keys", () => {
  it("an OSV record that is a GitHub advisory dedupes with the GitHub source", () => {
    const fromOsv = normalizeOsv({ id: "GHSA-aaaa-bbbb-cccc", published: "2026-12-01T10:00:00Z", affected: [{ package: { name: "x", ecosystem: "npm" } }] });
    const viaAlias = normalizeOsv({ id: "PYSEC-2026-1", aliases: ["GHSA-aaaa-bbbb-cccc"], affected: [] });
    const gh = normalizeGithub(ghAdvisory);
    for (const n of [fromOsv, viaAlias]) expect([n.item.source, n.item.source_id]).toEqual([gh.item.source, gh.item.source_id]);
  });

  it("OSV's MODERATE severity is stored as medium, like GitHub's", () => {
    const n = normalizeOsv({ id: "PYSEC-2026-2", database_specific: { severity: "MODERATE" }, affected: [] });
    expect(n.item.severity).toBe("medium");
  });

  it("other OSV records keep their own ID; MAL records are malware", () => {
    const n = normalizeOsv({ id: "MAL-2026-123", published: "2026-12-01T00:00:00Z", affected: [{ package: { name: "bad", ecosystem: "npm" } }] });
    expect(n.item).toMatchObject({ source: "osv", source_id: "MAL-2026-123", kind: "malware", url: "https://osv.dev/vulnerability/MAL-2026-123" });
  });
});

describe("ATLAS", () => {
  const doc = {
    collection: { version: "2026.11" },
    techniques: {
      "AML.T0051": { name: "LLM Prompt Injection" },
      "AML.T0051.001": { name: "Indirect" },
      "AML.TA0005": { name: "not a technique" },
    },
    relationships: {
      "AML.T0051": { achieves: [{ target: "AML.TA0005" }] },
      "AML.T0051.001": { achieves: [{ target: "AML.TA0005" }], specializes: [{ target: "AML.T0051" }] },
    },
  };

  it("reads techniques with their parent and tactics", () => {
    expect(techniquesFrom(doc)).toEqual([
      { id: "AML.T0051", name: "LLM Prompt Injection", parent_id: null, tactic_ids: ["AML.TA0005"], url: "https://atlas.mitre.org/techniques/AML.T0051", version: "2026.11" },
      { id: "AML.T0051.001", name: "Indirect", parent_id: "AML.T0051", tactic_ids: ["AML.TA0005"], url: "https://atlas.mitre.org/techniques/AML.T0051.001", version: "2026.11" },
    ]);
  });

  it("suggests agent-tool techniques for malicious MCP packages, and only known IDs", () => {
    const known = new Set(["AML.T0010.005", "AML.T0011.002", "AML.T0010.001", "AML.T0011.001", "AML.T0051", "AML.T0053"]);
    expect(suggestAtlas(item(["evil-mcp"], { kind: "malware" }), "", known)).toEqual(["AML.T0010.005", "AML.T0011.002"]);
    expect(suggestAtlas(item(["evil-pkg"], { kind: "malware" }), "", known)).toEqual(["AML.T0010.001", "AML.T0011.001"]);
    expect(suggestAtlas(item(["x-mcp"], { kind: "vulnerability", cwe_ids: ["CWE-78"] }), "", known)).toEqual(["AML.T0053"]);
    expect(suggestAtlas(item(["x"], { kind: "vulnerability" }), "allows prompt injection", known)).toEqual(["AML.T0051"]);
    expect(suggestAtlas(item(["evil-mcp"], { kind: "malware" }), "", new Set())).toEqual([]);
  });
});

describe("GitHub paging", () => {
  it("finds the next page in a Link header", () => {
    const header = '<https://api.github.com/advisories?after=abc>; rel="next", <https://api.github.com/advisories?before=xyz>; rel="prev"';
    expect(nextLink(header)).toBe("https://api.github.com/advisories?after=abc");
    expect(nextLink('<https://api.github.com/advisories?before=xyz>; rel="prev"')).toBeNull();
    expect(nextLink(null)).toBeNull();
  });
});
