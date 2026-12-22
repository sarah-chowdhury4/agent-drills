export type Tool = { id: number; kind: "agent" | "mcp_server" | "skill" | "plugin"; name: string; slug: string };

export const KIND_LABELS: Record<Tool["kind"], string> = {
  agent: "Coding agents",
  mcp_server: "MCP servers",
  skill: "Skills",
  plugin: "Plugins and rules files",
};

/**
 * Splits drills into those tagged with any of the player's tools and the rest, keeping order.
 * Nothing is hidden: with no tools picked, everything is in `others`.
 */
export function splitByTools<T extends { tool_slugs: string[] | null }>(rows: T[], picked: Set<string>): { forYou: T[]; others: T[] } {
  const forYou: T[] = [];
  const others: T[] = [];
  for (const r of rows) ((r.tool_slugs ?? []).some((s) => picked.has(s)) ? forYou : others).push(r);
  return { forYou, others };
}

/** What to insert and delete to go from the saved picks to the new ones. */
export function diffPicks(saved: Set<number>, next: Set<number>): { add: number[]; remove: number[] } {
  return { add: [...next].filter((id) => !saved.has(id)), remove: [...saved].filter((id) => !next.has(id)) };
}
