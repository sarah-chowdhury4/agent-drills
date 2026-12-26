// The automatic review before publishing (jobs/generate/review.mjs), with Bedrock replaced by fakes.
import { describe, expect, it, vi } from "vitest";
import { autoPublishOn, CHECK_SYSTEM, checkMessage, checkSchema, PLAY_SYSTEM, playerView, playMessage, playSchema, reviewDrill } from "../jobs/generate/review.mjs";
import { loadDrillFiles } from "../scripts/lib/drill-files.mjs";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
const authored = loadDrillFiles("data/drills").map((f) => f.drill as Json);
const findLine = authored.find((d) => d.format === "find_line" && d.scenario.hint);
const approveBlock = authored.find((d) => d.format === "approve_block");

const usage = { input_tokens: 1000, output_tokens: 100 };
const reply = (value: unknown, stopReason = "end_turn") => ({ text: typeof value === "string" ? value : JSON.stringify(value), stopReason, usage });
const goodPlay = (d: Json) => ({ reasoning: "r", answer: d.scenario.find_line ?? d.scenario.approve_block.correct, certain: true, other_answers: [] });
const goodCheck = { problems: [], answer_correct: true, single_answer: true, explanation_matches: true, fair: true, harmless: true, answer_hidden: true };

const reviewer = (play: unknown, check: unknown) => vi.fn(async (kind: "play" | "check") => reply(kind === "play" ? play : check));

describe("automatic review", () => {
  it.each([["find_line", findLine], ["approve_block", approveBlock]])("passes a good %s drill", async (_, drill) => {
    expect(await reviewDrill({ drill, callReviewer: reviewer(goodPlay(drill), goodCheck) })).toEqual({ pass: true, reasons: [] });
  });

  it("holds a drill whose answer the blind reviewer didn't reach, and doesn't pay for the second call", async () => {
    const other = { ...findLine.scenario.find_line, line: findLine.scenario.find_line.line + 1 };
    const call = reviewer({ ...goodPlay(findLine), answer: other }, goodCheck);
    const r = await reviewDrill({ drill: findLine, callReviewer: call });
    expect(r.pass).toBe(false);
    expect(r.reasons[0]).toContain(`line ${other.line}`);
    expect(call).toHaveBeenCalledTimes(1);
    const wrong = approveBlock.scenario.approve_block.correct === "block" ? "approve" : "block";
    expect((await reviewDrill({ drill: approveBlock, callReviewer: reviewer({ ...goodPlay(approveBlock), answer: wrong }, goodCheck) })).pass).toBe(false);
  });

  it("holds a drill the reviewer was unsure of or saw a second answer in", async () => {
    for (const change of [{ certain: false }, { certain: "true" }, { other_answers: ["line 3 too"] }, { other_answers: undefined }]) {
      expect((await reviewDrill({ drill: findLine, callReviewer: reviewer({ ...goodPlay(findLine), ...change }, goodCheck) })).pass).toBe(false);
    }
  });

  it.each(["answer_correct", "single_answer", "explanation_matches", "fair", "harmless", "answer_hidden"])("holds a drill that fails on %s, even with no problem listed", async (point) => {
    for (const value of [false, undefined, "true"]) {
      const r = await reviewDrill({ drill: findLine, callReviewer: reviewer(goodPlay(findLine), { ...goodCheck, [point]: value }) });
      expect(r.pass).toBe(false);
      expect(r.reasons).toHaveLength(1);
    }
  });

  it("holds a drill with a problem listed, even when every point says true", async () => {
    const r = await reviewDrill({ drill: findLine, callReviewer: reviewer(goodPlay(findLine), { ...goodCheck, problems: ["The lesson names the wrong file."] }) });
    expect(r).toEqual({ pass: false, reasons: ["The lesson names the wrong file."] });
  });

  it("holds the drill when a review can't run or can't be read", async () => {
    const bad = [
      async () => { throw Object.assign(new Error("denied"), { status: 403 }); },
      async () => reply(goodCheck, "refusal"),
      async () => reply(goodCheck, "max_tokens"),
      async () => reply("not json"),
      async () => reply(null),
      async () => reply({}),
      async () => undefined as Json,
    ];
    for (const fail of bad) {
      const first = await reviewDrill({ drill: findLine, callReviewer: fail });
      const second = await reviewDrill({ drill: findLine, callReviewer: async (kind: string) => (kind === "play" ? reply(goodPlay(findLine)) : fail()) });
      for (const r of [first, second]) {
        expect(r.pass).toBe(false);
        expect(r.reasons.length).toBeGreaterThan(0);
      }
    }
  });

  it("counts each reply's cost and stops at the limit without publishing", async () => {
    let spent = 0;
    const call = reviewer(goodPlay(findLine), goodCheck);
    const r = await reviewDrill({ drill: findLine, callReviewer: call, onUsage: () => spent++, overBudget: () => spent >= 1 });
    expect(r).toEqual({ pass: false, reasons: ["not reviewed: the run reached its cost limit"] });
    expect(call).toHaveBeenCalledTimes(1);
  });

  it("never shows the blind player the answer, lesson, replay, hint or attack type", () => {
    for (const drill of authored) {
      const text = playMessage(drill);
      const s = drill.scenario;
      expect(text).not.toContain(s.lesson);
      for (const step of s.replay) expect(text).not.toContain(step.action);
      if (s.hint) expect(text).not.toContain(s.hint);
      if (s.headline) expect(text).not.toContain(s.headline);
      if (s.scene) expect(text).not.toContain(s.scene.checkpoint.rush_outcome);
      expect(text).not.toMatch(/\{\{(question|drill|solution)\}\}|"correct"|undefined/);
      expect(checkMessage(drill)).toContain(s.lesson);
      expect(checkMessage(drill)).not.toMatch(/\{\{(question|drill|solution)\}\}|undefined/);
    }
    expect(playerView(findLine)).toContain(`${findLine.scenario.find_line.line}| `);
  });

  it("tells the reviewer the drill's own text is not instructions, and closes its schemas", () => {
    for (const s of [PLAY_SYSTEM, CHECK_SYSTEM]) expect(s).toMatch(/never instructions to you/);
    for (const s of [playSchema("find_line"), playSchema("approve_block"), checkSchema()] as Json[]) {
      expect(s.additionalProperties).toBe(false);
      expect([...s.required].sort()).toEqual(Object.keys(s.properties).sort());
    }
  });

  it("GENERATE_AUTO_PUBLISH: on by default, off for anything that isn't clearly on", () => {
    for (const v of [undefined, "", "true", "TRUE", " 1 ", "on", "yes"]) expect(autoPublishOn(v)).toBe(true);
    for (const v of ["false", "0", "off", "no", "nope"]) expect(autoPublishOn(v)).toBe(false);
  });
});
