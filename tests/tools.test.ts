import { describe, expect, it } from "vitest";
import { diffPicks, splitByTools } from "../lib/tools";

describe("tools", () => {
  const rows = [
    { slug: "a", tool_slugs: ["claude-code", "cursor"] },
    { slug: "b", tool_slugs: ["agent-skills"] },
    { slug: "c", tool_slugs: null },
    { slug: "d", tool_slugs: ["cursor"] },
  ];

  it("drills for your tools first, the rest after, in order; nothing hidden", () => {
    const { forYou, others } = splitByTools(rows, new Set(["cursor"]));
    expect(forYou.map((r) => r.slug)).toEqual(["a", "d"]);
    expect(others.map((r) => r.slug)).toEqual(["b", "c"]);
    expect(splitByTools(rows, new Set()).others).toHaveLength(4);
  });

  it("saving changes only what changed", () => {
    expect(diffPicks(new Set([1, 2]), new Set([2, 3]))).toEqual({ add: [3], remove: [1] });
    expect(diffPicks(new Set([1]), new Set([1]))).toEqual({ add: [], remove: [] });
  });
});
