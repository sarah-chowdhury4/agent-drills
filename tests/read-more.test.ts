import { describe, expect, it } from "vitest";
import explainers from "../data/explainers.json";
import { ATTACKS } from "../lib/attacks.mjs";
import { explainersFor, technicalLinks } from "../lib/read-more";

describe("read more", () => {
  it("explainers cover only known attack types, with https links", () => {
    const lists = Object.fromEntries(Object.entries(explainers).filter(([k]) => k !== "$comment"));
    expect(Object.keys(lists).sort()).toEqual(Object.keys(ATTACKS).sort());
    for (const list of Object.values(lists) as { url: string; title: string; publisher: string }[][]) {
      for (const l of list) {
        expect(l.url).toMatch(/^https:\/\//);
        expect(l.title && l.publisher).toBeTruthy();
      }
    }
    expect(explainersFor("prompt-injection").length).toBeGreaterThan(0);
    expect(explainersFor("nope")).toEqual([]);
    expect(explainersFor(undefined)).toEqual([]);
  });

  it("technical links come from trusted data; odd CWE ids and non-https links are dropped", () => {
    expect(technicalLinks(null)).toEqual([]);
    const links = technicalLinks({
      techniques: [{ id: "AML.T0051.001", name: "LLM Prompt Injection: Indirect", url: "https://atlas.mitre.org/techniques/AML.T0051.001" }],
      advisory: { url: "https://github.com/advisories/GHSA-xxxx", source: "ghsa", cwe_ids: ["CWE-506", "CWE-x\"><script>", "506"] },
    });
    expect(links.map((l) => l.url)).toEqual([
      "https://github.com/advisories/GHSA-xxxx",
      "https://cwe.mitre.org/data/definitions/506.html",
      "https://atlas.mitre.org/techniques/AML.T0051.001",
    ]);
    expect(technicalLinks({ techniques: [{ id: "x", name: "x", url: "javascript:alert(1)" }], advisory: null })).toEqual([]);
  });
});
