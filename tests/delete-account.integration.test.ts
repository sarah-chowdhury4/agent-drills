// Deleting an account, against the LOCAL backend (never a deployed one); skipped without it, as in CI.
// Uses its own throwaway users and removes the study data it keeps.
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient } from "@aws-amplifygen3/backend-client-js";
import { createServerAdmin } from "@aws-amplifygen3/auth-js/server";
import { deleteAccount, sameSite } from "../lib/delete-account";
import { STUDY_DRILLS } from "../lib/study";

function localEndpoint(): string | undefined {
  if (!existsSync("amplify.local.json")) return undefined;
  const url: string | undefined = JSON.parse(readFileSync("amplify.local.json", "utf8"))?.local?.endpoint;
  return url && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(url) ? url.replace(/\/$/, "") : undefined;
}
const url = localEndpoint();
const password = randomBytes(18).toString("base64url");
const tag = `${Date.now()}-${randomBytes(3).toString("hex")}`;
const ORIGIN = "http://localhost:3000";
const KEY = "hpk_v1.local";

describe("sameSite", () => {
  it.each([
    [{ origin: "https://a.example.com", host: "a.example.com" }, true],
    [{ origin: "https://a.example.com", host: "a.example.com", "sec-fetch-site": "same-origin" }, true],
    [{ origin: "https://a.example.com", host: "a.example.com", "sec-fetch-site": "cross-site" }, false],
    [{ origin: "https://evil.example.com", host: "a.example.com" }, false],
    [{ host: "a.example.com" }, false],
    [{ origin: "null", host: "a.example.com" }, false],
  ])("%j -> %s", (headers, ok) => expect(sameSite(new Headers(headers as Record<string, string>))).toBe(ok));
});

describe.skipIf(!url)("deleting an account (local stack)", () => {
  let admin: ReturnType<typeof createServerAdmin>;
  let service: ReturnType<typeof createClient>;
  const userIds: string[] = [];
  const keptIds: string[] = [];
  let items: { id: number; item_set: string; position: number }[];
  let drills: { id: number; slug: string }[];

  async function person(name: string) {
    const email = `del-${name}-${tag}@example.com`;
    const created = await admin.createUser({ email, password, name, data: { emailVerified: true } });
    if (created.error || !created.data.user) throw new Error(created.error?.message);
    const id = created.data.user.id;
    userIds.push(id);
    const signIn = await fetch(`${url}/auth/sign-in/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN, apikey: "hpk_v1.local" },
      body: JSON.stringify({ email, password }),
    });
    const cookie = signIn.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    const headers = new Headers({ cookie, origin: ORIGIN, host: "localhost:3000" }); // what the page sends: no key
    const profile = await service.from("profiles").insert({ user_id: id });
    if (profile.error) throw new Error(profile.error.message);
    return { id, email, headers };
  }
  const rowsOf = async (id: string) => {
    const counts: Record<string, number> = {};
    for (const table of ["profiles", "attempts", "drill_events", "assessment_responses", "study_sessions", "user_tools"]) {
      const res = await service.from(table).select("user_id").eq("user_id", id);
      if (res.error) throw new Error(res.error.message);
      counts[table] = res.data.length;
    }
    return counts;
  };
  const exists = async (id: string) => !!(await admin.getUser({ id })).data?.user;

  /** Study rows written directly, so the tests don't depend on the study switch. */
  async function study(id: string, length: "short" | "long", finished: boolean) {
    const at = (h: number) => new Date(Date.parse("2026-12-01T00:00:00Z") + h * 3600_000).toISOString();
    const other = drills.find((d) => !(STUDY_DRILLS as readonly string[]).includes(d.slug))!;
    const own = drills.find((d) => d.slug === STUDY_DRILLS[0])!;
    const last = length === "long" ? 12 : 7;
    const wanted = items.filter((i) => i.position <= last && (finished || i.item_set === "A"));
    for (const res of [
      await service.from("study_sessions").insert({ user_id: id, background: "builder", first_set: "A", length, consented_at: at(1), finished_at: finished ? at(3) : null, feedback_text: finished ? "ok" : null }),
      await service.from("assessment_responses").insert(wanted.map((i) => ({ user_id: id, item_id: i.id, phase: i.item_set === "A" ? "pre" : "post", correct: true, time_ms: 5 }))),
      await service.from("attempts").insert([
        { user_id: id, drill_id: other.id, correct: true, time_ms: 1, created_at: at(0) }, // practised before joining
        { user_id: id, drill_id: own.id, correct: true, time_ms: 1, created_at: at(2) },
        { user_id: id, drill_id: other.id, correct: true, time_ms: 1, created_at: at(40) }, // came back
        { user_id: id, drill_id: other.id, correct: true, time_ms: 1, created_at: at(400) }, // after the week
      ]),
      await service.from("drill_events").insert([
        { user_id: id, drill_id: own.id, kind: "opened", created_at: at(2) },
        { user_id: id, drill_id: other.id, kind: "opened", created_at: at(2) },
      ]),
    ]) if (res.error) throw new Error(res.error.message);
    return wanted.length;
  }
  const keptNow = async () => (await service.from("study_kept").select("*")).data as { participant_id: string; session: Record<string, unknown>; practised: boolean; responses: unknown[]; attempts: unknown[]; events: unknown[]; later: unknown[] }[];

  beforeAll(async () => {
    admin = createServerAdmin({ baseUrl: `${url}/auth` });
    service = createClient(url!, { awsCredentialsProvider: async () => ({ accessKeyId: "local", secretAccessKey: "local" }) });
    items = (await service.from("assessment_items").select("id, item_set, position").not("position", "is", null)).data as typeof items;
    drills = (await service.from("drills").select("id, slug").eq("status", "approved").not("slug", "is", null)).data as typeof drills;
  }, 30_000);
  afterAll(async () => {
    if (keptIds.length) await service.from("study_kept").delete().in("participant_id", keptIds);
    for (const id of userIds) if (await exists(id)) await admin.deleteUser({ userId: id });
  }, 30_000);

  it("refuses a wrong password, no session, another site and editors, and deletes nothing", async () => {
    const p = await person("refused");
    const bystander = await person("bystander");
    expect(await deleteAccount(p.headers, "not-the-password", url!, KEY)).toMatchObject({ ok: false, code: "INVALID_PASSWORD" });
    expect(await deleteAccount(p.headers, undefined, url!, KEY)).toMatchObject({ ok: false, code: "INVALID_PASSWORD" });
    expect(await deleteAccount(new Headers({ origin: ORIGIN, host: "localhost:3000" }), password, url!, KEY)).toMatchObject({ ok: false, code: "SIGNED_OUT" });
    const elsewhere = new Headers(p.headers);
    elsewhere.set("origin", "https://evil.example.com");
    expect(await deleteAccount(elsewhere, password, url!, KEY)).toMatchObject({ ok: false, code: "WRONG_SITE" });
    await service.from("profiles").update({ role: "editor" }).eq("user_id", p.id);
    expect(await deleteAccount(p.headers, password, url!, KEY)).toMatchObject({ ok: false, code: "EDITOR_ACCOUNT" });
    expect(await exists(p.id)).toBe(true);
    // The account is the session's, whatever else the request says.
    await service.from("profiles").update({ role: "player" }).eq("user_id", p.id);
    const spoofed = new Headers(p.headers);
    spoofed.set("x-user-id", bystander.id);
    expect(await deleteAccount(spoofed, password, url!, KEY)).toEqual({ ok: true });
    expect([await exists(p.id), await exists(bystander.id)]).toEqual([false, true]);
  }, 30_000);

  it("someone who never joined the study leaves nothing behind, and can sign up again", async () => {
    const p = await person("player");
    await service.from("attempts").insert({ user_id: p.id, drill_id: drills[0].id, correct: true, time_ms: 1 });
    const before = (await keptNow()).length;
    expect(await deleteAccount(p.headers, password, url!, KEY)).toEqual({ ok: true });
    expect(await exists(p.id)).toBe(false);
    expect(Object.values(await rowsOf(p.id)).every((n) => n === 0)).toBe(true);
    expect((await keptNow()).length).toBe(before);
    const again = await admin.createUser({ email: p.email, password, name: "again", data: { emailVerified: true } });
    expect(again.error).toBeNull();
    userIds.push(again.data!.user!.id);
  }, 30_000);

  it.each([
    ["short", true],
    ["long", true],
    ["short", false],
  ] as const)("study data stays without the person (%s, finished: %s)", async (length, finished) => {
    const p = await person(`study-${length}-${finished}`);
    const answers = await study(p.id, length, finished);
    const known = new Set((await keptNow()).map((k) => k.participant_id));
    expect(await deleteAccount(p.headers, password, url!, KEY)).toEqual({ ok: true });
    const added = (await keptNow()).filter((k) => !known.has(k.participant_id));
    keptIds.push(...added.map((k) => k.participant_id));
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({ practised: true, session: { length, first_set: "A", background: "builder" } });
    expect([added[0].responses.length, added[0].attempts.length, added[0].events.length, added[0].later.length]).toEqual([answers, 1, 1, finished ? 1 : 0]);
    const text = JSON.stringify(added);
    for (const secret of [p.id, p.email, "user_id"]) expect(text).not.toContain(secret);
    expect(await exists(p.id)).toBe(false);
    expect(Object.values(await rowsOf(p.id)).every((n) => n === 0)).toBe(true);
  }, 30_000);

  it("people can't read the kept data or run the function, editors included", async () => {
    for (const role of ["player", "editor"]) {
      const p = await person(`reader-${role}`);
      await service.from("profiles").update({ role }).eq("user_id", p.id);
      const client = createClient(url!, "hpk_v1.local");
      await client.auth.signIn.email({ email: p.email, password });
      expect((await client.from("study_kept").select("*")).error?.code).toBe("42501");
      expect((await client.rpc("keep_study_data", { p_user_id: p.id, p_study_drills: [] })).error?.code).toBe("42501");
    }
  }, 30_000);
});
