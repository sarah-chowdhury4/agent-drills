import { describe, expect, it } from "vitest";
import { eventsFor } from "../lib/drill-events";

const kinds = (prev: object, next: object) => eventsFor(prev as never, next as never).map((e) => e.kind);

describe("drill events", () => {
  it("checking first", () => {
    expect(kinds({ at: "desktop" }, { at: "app" })).toEqual(["opened"]);
    expect(kinds({ at: "app" }, { at: "checking" })).toEqual(["checked"]);
    expect(kinds({ at: "checking" }, { at: "retry", hint: "h" })).toEqual(["hint_shown"]);
    expect(kinds({ at: "retry", hint: "h" }, { at: "checking" })).toEqual(["rewound"]);
    expect(kinds({ at: "checking" }, { at: "verdict" })).toEqual([]);
  });

  it("acting first, and going ahead after reading", () => {
    expect(kinds({ at: "app" }, { at: "rushed" })).toEqual(["acted_first"]);
    expect(kinds({ at: "app" }, { at: "verdict" })).toEqual(["acted_first"]);
    expect(kinds({ at: "rushed" }, { at: "checking" })).toEqual(["rewound"]);
    expect(kinds({ at: "checking" }, { at: "rushed", hint: "h" })).toEqual(["went_ahead", "hint_shown"]);
  });

  it("the debrief", () => {
    expect(eventsFor({ at: "debrief", card: 5 }, { at: "done" })).toEqual([{ kind: "debrief_finished", detail: { cards: 6 } }]);
    const solution = { replay: [1, 2, 3] };
    expect(eventsFor({ at: "debrief", card: 1, solution }, { at: "done" })).toEqual([{ kind: "debrief_finished", detail: { cards: 2, of: 5 } }]);
    expect(kinds({ at: "done" }, { at: "debrief", card: 0 })).toEqual(["debrief_replayed"]);
    expect(kinds({ at: "debrief", card: 1 }, { at: "debrief", card: 2 })).toEqual([]);
  });
});
