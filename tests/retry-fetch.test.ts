import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { retryFetch } from "../lib/retry-fetch";

const site = "https://site.example.com/backend";
const answers = (...statuses: number[]) => {
  const mock = vi.fn(async () => new Response(null, { status: statuses.length > 1 ? statuses.shift()! : statuses[0] }));
  vi.stubGlobal("fetch", mock);
  return mock;
};

async function send(url: string, method: string) {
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
  it.each([
    ["GET", `${site}/rest/drills?limit=1`],
    ["POST", `${site}/rest/rpc/study_status`],
    ["POST", `${site}/rest/rpc/submit_assessment_answer`],
  ])("sends %s %s again after a 502", async (method, url) => {
    const mock = answers(502, 200);
    expect(await send(url, method)).toBe(200);
    expect(mock).toHaveBeenCalledTimes(2);
  });
  it.each([`${site}/rest/rpc/submit_drill_answer`, `${site}/auth/sign-up/email`, `${site}/auth/email-otp/send-verification-otp`])("never repeats %s", async (url) => {
    const mock = answers(502, 200);
    expect(await send(url, "POST")).toBe(502);
    expect(mock).toHaveBeenCalledTimes(1);
  });
  it("gives up after three tries, and leaves other errors alone", async () => {
    const down = answers(502);
    expect(await send(`${site}/rest/drills`, "GET")).toBe(502);
    expect(down).toHaveBeenCalledTimes(3);
    const refused = answers(403);
    expect(await send(`${site}/rest/drills`, "GET")).toBe(403);
    expect(refused).toHaveBeenCalledTimes(1);
  });
});
