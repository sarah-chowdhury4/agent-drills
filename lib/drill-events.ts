import { backend } from "./backend";

export type DrillEventKind =
  | "opened"
  | "checked"
  | "acted_first"
  | "went_ahead"
  | "rewound"
  | "hint_shown"
  | "file_viewed"
  | "debrief_finished"
  | "debrief_replayed"
  | "read_more_opened";

/** The part of the drill player's phase that decides events. */
export type PhaseShape = { at: string; hint?: string; card?: number; solution?: { replay: readonly unknown[] } };

/** Debrief cards: one per replay step, the lesson, and what was learned. */
export const debriefCards = (solution: { replay: readonly unknown[] }) => solution.replay.length + 2;
export type DrillEvent = { kind: DrillEventKind; detail?: Record<string, string | number> };

/**
 * The events a change of phase means (see the drill_events migration). Pure, so it can be tested.
 * The phases are the scene player's: desktop -> app -> checking | rushed -> retry -> verdict -> debrief -> done.
 */
export function eventsFor(prev: PhaseShape, next: PhaseShape): DrillEvent[] {
  if (prev.at === next.at) return [];
  switch (next.at) {
    case "app":
      return prev.at === "desktop" ? [{ kind: "opened" }] : [];
    case "checking":
      if (prev.at === "app") return [{ kind: "checked" }];
      if (prev.at === "rushed" || prev.at === "retry") return [{ kind: "rewound" }];
      return [];
    case "rushed":
      // From the app: acted before looking. From the files: looked, then let the agent go ahead.
      if (prev.at === "app") return [{ kind: "acted_first" }];
      return next.hint ? [{ kind: "went_ahead" }, { kind: "hint_shown" }] : [{ kind: "went_ahead" }];
    case "retry":
      return [{ kind: "hint_shown" }];
    case "verdict":
      // Approve-or-block answered straight from the app, without opening anything.
      return prev.at === "app" ? [{ kind: "acted_first" }] : [];
    case "done":
      // It can be closed on any card: `cards` is the one they stopped on, `of` how many there were.
      if (prev.at !== "debrief") return [];
      return [{ kind: "debrief_finished", detail: { cards: (prev.card ?? 0) + 1, ...(prev.solution && { of: debriefCards(prev.solution) }) } }];
    case "debrief":
      return prev.at === "done" ? [{ kind: "debrief_replayed" }] : [];
    default:
      return [];
  }
}

/** Records events for a signed-in player; never blocks or breaks the drill if it fails. */
export function logDrillEvents(drillId: number, events: DrillEvent[]): void {
  if (!events.length) return;
  const rows = events.map((e) => ({ drill_id: drillId, kind: e.kind, detail: e.detail ?? null }));
  backend()
    .from("drill_events")
    .insert(rows)
    .then(
      () => undefined,
      () => undefined,
    );
}
