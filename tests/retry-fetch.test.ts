import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { retryFetch } from "../lib/retry-fetch";

const site = "https://site.example.com/backend";
const DRILL = `${site}/rest/rpc/submit_drill_answer`;

/** Answers with each status in turn, then keeps giving the last one. */
function answers(statuses: number[], { json = false, takesMs = 0 } = {}) {
  const left = [...statuses];
  const mock = vi.fn(async () => {
    if (takesMs) await new Promise((r) => setTimeout(r, takesMs));
    return new Response(null, { status: left.length > 1 ? left.shift()! : left[0], headers: json ? { "content-type": "application/json" } : {} });
  });
  vi.stubGlobal("fetch", mock);
  return mock;
}

async function send(url: string, method = "POST") {
  const sent = retryFetch(url, { method, body: method === "POST" ? "{}" : undefined });
  await vi.runAllTimersAsync();
  return (await sent).status;
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("retryFetch", () => {
  it.each([DRILL, `${site}/auth/sign-up/email`, `${site}/rest/rpc/set_study_open`])("sends %s again when the site was still starting", async (url) => {
    const mock = answers([502, 200]);
    expect(await send(url)).toBe(200);
    expect(mock).toHaveBeenCalledTimes(2);
  });
  it.each([DRILL, `${site}/auth/sign-up/email`, `${site}/auth/email-otp/send-verification-otp`])("never repeats %s when the backend may have run it", async (url) => {
    const unreachable = answers([502, 200], { json: true });
    expect(await send(url)).toBe(502);
    expect(unreachable).toHaveBeenCalledTimes(1);
    const cutOff = answers([502, 200], { takesMs: 60_000 });
    expect(await send(url)).toBe(502);
    expect(cutOff).toHaveBeenCalledTimes(1);
  });
  it.each([
    ["GET", `${site}/rest/drills?limit=1`],
    ["POST", `${site}/rest/rpc/submit_assessment_answer`],
    ["POST", `${site}/rest/rpc/set_study_open`],
  ])("repeats %s %s either way", async (method, url) => {
    const mock = answers([502, 200], { json: true });
    expect(await send(url, method)).toBe(200);
    expect(mock).toHaveBeenCalledTimes(2);
  });
  it("gives up after four tries, and leaves other errors alone", async () => {
    const down = answers([502]);
    expect(await send(DRILL)).toBe(502);
    expect(down).toHaveBeenCalledTimes(4);
    const refused = answers([403]);
    expect(await send(DRILL)).toBe(403);
    expect(refused).toHaveBeenCalledTimes(1);
  });
});
