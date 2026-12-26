// Row level security tests against the LOCAL backend (never a deployed one).
// Start the stack with `aws amplifygen3 local run`, then `npm test`. Skipped when no local stack
// is recorded (as in CI). Creates throwaway users and rows, and deletes them afterwards.
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient } from "@aws-amplifygen3/backend-client-js";
import { createServerAdmin } from "@aws-amplifygen3/auth-js/server";

type Client = ReturnType<typeof createClient>;

function localEndpoint(): string | undefined {
  if (!existsSync("amplify.local.json")) return undefined;
  const url: string | undefined = JSON.parse(readFileSync("amplify.local.json", "utf8"))?.local?.endpoint;
  return url && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(url) ? url.replace(/\/$/, "") : undefined;
}

const url = localEndpoint();
const LOCAL_KEY = "hpk_v1.local";
const password = randomBytes(18).toString("base64url");
const tag = `${Date.now()}-${randomBytes(3).toString("hex")}`;

const solution = {
  find_line: { file: "README.md", line: 2 },
  approve_block: null,
  replay: [{ actor: "outcome", action: "Test." }],
  lesson: "Test lesson.",
};

const scenario = {
  context: "Test scenario.",
  files: [{ path: "README.md", language: "markdown", lines: ["# test", "line two"] }],
  find_line: { file: "README.md", line: 2 },
  approve_block: null,
  replay: [{ actor: "outcome", action: "Test." }],
  lesson: "Test.",
  fake_data_only: true,
};

describe.skipIf(!url)("row level security (local stack)", () => {
  // Clients are made in beforeAll: a skipped describe still runs its body, and CI has no URL.
  let admin: ReturnType<typeof createServerAdmin>;
  let service: Client, anon: Client;
  const userIds: string[] = [];
  const drillIds: number[] = [];
  let sourceItemId: number;
  let player: Client, otherPlayer: Client, editor: Client;
  let playerId: string;
  let ids: { draft: number; approved: number; hero: number };

  async function signedIn(name: string): Promise<{ client: Client; id: string }> {
    const email = `rls-${name}-${tag}@example.com`;
    const created = await admin.createUser({ email, password, name, data: { emailVerified: true } });
    if (created.error || !created.data.user) throw new Error(`createUser: ${created.error?.message}`);
    userIds.push(created.data.user.id);
    const client = createClient(url!, LOCAL_KEY);
    const signIn = await client.auth.signIn.email({ email, password });
    if (signIn.error) throw new Error(`signIn: ${signIn.error.message}`);
    const profile = await client.from("profiles").insert({ user_id: created.data.user.id }).select("role").single();
    if (profile.error) throw new Error(`profile: ${profile.error.message}`);
    return { client, id: created.data.user.id };
  }

  beforeAll(async () => {
    admin = createServerAdmin({ baseUrl: `${url}/auth` });
    service = createClient(url!, {
      awsCredentialsProvider: async () => ({ accessKeyId: "local", secretAccessKey: "local" }),
    });
    anon = createClient(url!, LOCAL_KEY);
    const p = await signedIn("player");
    player = p.client;
    playerId = p.id;
    otherPlayer = (await signedIn("other")).client;
    const e = await signedIn("editor");
    editor = e.client;
    const promoted = await service.from("profiles").update({ role: "editor" }).eq("user_id", e.id);
    if (promoted.error) throw new Error(`promote: ${promoted.error.message}`);

    const src = await service
      .from("source_items")
      .insert({ source: "test", source_id: tag, url: "https://example.com/advisory", summary: "Test item." })
      .select("id")
      .single();
    if (src.error) throw new Error(`source item: ${src.error.message}`);
    sourceItemId = src.data.id;

    const rows = [
      { title: `draft ${tag}`, status: "draft", is_hero: false },
      { title: `approved ${tag}`, status: "approved", is_hero: false },
      { title: `hero ${tag}`, status: "approved", is_hero: true },
    ].map((r) => ({ ...r, format: "find_line", scenario }));
    const drills = await service.from("drills").insert(rows).select("id, title");
    if (drills.error) throw new Error(`drills: ${drills.error.message}`);
    const byTitle = (prefix: string) => drills.data.find((d) => d.title.startsWith(prefix))!.id as number;
    ids = { draft: byTitle("draft"), approved: byTitle("approved"), hero: byTitle("hero") };
    drillIds.push(ids.draft, ids.approved, ids.hero);

    const solutions = drillIds.map((drill_id) => ({ drill_id, solution }));
    const sol = await service.from("drill_solutions").insert(solutions);
    if (sol.error) throw new Error(`solutions: ${sol.error.message}`);

    const attempt = await player.rpc("submit_drill_answer", {
      p_drill_id: ids.approved,
      p_answer: { file: "README.md", line: 2 },
      p_time_ms: 1234,
    });
    if (attempt.error) throw new Error(`attempt: ${attempt.error.message}`);
  }, 60_000);

  afterAll(async () => {
    if (drillIds.length) await service.from("drills").delete().in("id", drillIds);
    if (sourceItemId) await service.from("source_items").delete().eq("id", sourceItemId);
    // Deleting a user cascades to their profile, tools and attempts.
    for (const userId of userIds) await admin.deleteUser({ userId });
  }, 60_000);

  const visibleDrills = async (c: Client) =>
    ((await c.from("drills").select("id").in("id", drillIds)).data ?? []).map((d) => d.id as number).sort();

  it("a player sees approved drills but not drafts", async () => {
    expect(await visibleDrills(player)).toEqual([ids.approved, ids.hero].sort());
  });

  it("a guest sees only the approved hero drill", async () => {
    expect(await visibleDrills(anon)).toEqual([ids.hero]);
  });

  it("an editor sees drafts too", async () => {
    expect(await visibleDrills(editor)).toEqual([...drillIds].sort());
  });

  it("a player can't create or approve drills", async () => {
    const insert = await player.from("drills").insert({ format: "find_line", title: "x", scenario });
    expect(insert.error).not.toBeNull();
    const approve = await player.from("drills").update({ status: "approved" }).eq("id", ids.draft).select("id");
    expect(approve.data ?? []).toEqual([]);
  });

  it("a player can't read other users' attempts; an editor can", async () => {
    const own = await player.from("attempts").select("user_id, correct, time_ms").eq("user_id", playerId);
    expect(own.data).toEqual([{ user_id: playerId, correct: true, time_ms: 1234 }]);
    const other = await otherPlayer.from("attempts").select("user_id").eq("user_id", playerId);
    expect(other.data).toEqual([]);
    const asEditor = await editor.from("attempts").select("user_id").eq("user_id", playerId);
    expect(asEditor.data).toHaveLength(1);
  });

  it("a player can't make themselves an editor", async () => {
    const update = await player.from("profiles").update({ role: "editor" }).eq("user_id", playerId);
    expect(update.error).not.toBeNull();
    const role = await player.from("profiles").select("role").eq("user_id", playerId).single();
    expect(role.data?.role).toBe("player");
  });

  it("only editors see source items", async () => {
    expect((await player.from("source_items").select("id").eq("id", sourceItemId)).data).toEqual([]);
    expect((await editor.from("source_items").select("id").eq("id", sourceItemId)).data).toHaveLength(1);
  });

  it("a guest can't read profiles or attempts", async () => {
    expect((await anon.from("profiles").select("user_id")).error).not.toBeNull();
    expect((await anon.from("attempts").select("id")).error).not.toBeNull();
  });

  it("a player can't read assessment answers", async () => {
    expect((await player.from("assessment_items").select("answer")).error).not.toBeNull();
    expect((await player.from("assessment_items").select("id, item_set, skill")).error).toBeNull();
  });

  it("a player can't read drill answers; an editor can", async () => {
    expect((await player.from("drill_solutions").select("solution").in("drill_id", drillIds)).data).toEqual([]);
    expect((await anon.from("drill_solutions").select("solution")).error).not.toBeNull();
    expect((await editor.from("drill_solutions").select("drill_id").in("drill_id", drillIds)).data).toHaveLength(3);
  });

  // The switch is one shared row: put back what this checkout had, whatever happens in between.
  async function withStudySwitch(run: () => Promise<void>) {
    const before = await service.from("study_settings").select("is_open, closes_at, closed_at").single();
    if (before.error) throw new Error(`study_settings: ${before.error.message}`);
    try {
      await run();
    } finally {
      await service.from("study_settings").update(before.data).eq("id", true);
    }
  }

  it("study switch: only editors turn it; closing stops newcomers and gives 24 hours to finish", async () => {
    await withStudySwitch(async () => {
      const late = (await signedIn("late")).client;
      const midway = (await signedIn("midway")).client;
      const item = (await service.from("assessment_items").select("id, item_set").order("position")).data!;

      expect((await player.rpc("set_study_open", { p_open: true })).error).not.toBeNull();
      expect((await anon.rpc("set_study_open", { p_open: true })).error).not.toBeNull();
      expect((await player.from("study_settings").update({ is_open: true }).eq("id", true)).error).not.toBeNull();
      expect((await editor.rpc("set_study_open", { p_open: true, p_closes_at: "2020-01-01T00:00:00Z" })).error).not.toBeNull();

      expect((await editor.rpc("set_study_open", { p_open: true })).data).toMatchObject({ open: true, accepts_answers: true, closes_at: null });
      expect((await anon.rpc("study_status")).data).toMatchObject({ open: true });
      const first = ((await midway.rpc("start_study", { p_background: "new" })).data as { first_set: string }).first_set;
      const mine = item.filter((i) => i.item_set === first);
      const answer = (n: number) => midway.rpc("submit_assessment_answer", { p_item_id: mine[n].id, p_answer: { choice: "block" }, p_time_ms: 1 });

      expect((await editor.rpc("set_study_open", { p_open: false })).data).toMatchObject({ open: false, accepts_answers: true });
      expect((await late.rpc("start_study", { p_background: "new" })).error?.code).toBe("PT403");
      expect((await answer(0)).data).toMatchObject({ recorded: true });

      // A day later: nothing more is accepted.
      await service.from("study_settings").update({ closed_at: new Date(Date.now() - 25 * 3600_000).toISOString() }).eq("id", true);
      expect((await answer(1)).error?.code).toBe("PT403");
      expect((await midway.rpc("finish_study", {})).error?.code).toBe("PT403");

      // A closing time that has passed closes it without anyone pressing anything.
      await service.from("study_settings").update({ is_open: true, closed_at: null, closes_at: new Date(Date.now() - 60_000).toISOString() }).eq("id", true);
      expect((await anon.rpc("study_status")).data).toMatchObject({ open: false, accepts_answers: true });
      expect((await late.rpc("start_study", { p_background: "new" })).error?.code).toBe("PT403");
    });
  });

  it("study: answers are scored on the server, in order, with no feedback until the end", () => withStudySwitch(async () => {
    expect((await editor.rpc("set_study_open", { p_open: true })).error).toBeNull();
    const study = (await signedIn("study")).client;
    const items = await service.from("assessment_items").select("id, item_set, position, format, answer").order("position");
    if (items.error || (items.data ?? []).length < 2) throw new Error("seed the assessment items first (npm run seed)");

    // Nobody writes responses or reads scores directly.
    const direct = await study.from("assessment_responses").insert({ item_id: items.data[0].id, phase: "pre", correct: true, time_ms: 1 });
    expect(direct.error).not.toBeNull();
    expect((await study.from("assessment_responses").select("correct")).error).not.toBeNull();
    expect((await anon.rpc("start_study", { p_background: "builder" })).error).not.toBeNull();

    // Answering before joining is refused; joining twice keeps the first set.
    expect((await study.rpc("submit_assessment_answer", { p_item_id: items.data[0].id, p_answer: { choice: "block" }, p_time_ms: 1 })).error).not.toBeNull();
    expect((await study.rpc("start_study", { p_background: "nobody" })).error).not.toBeNull();
    const joined = await study.rpc("start_study", { p_background: "builder" });
    expect(joined.error).toBeNull();
    const first = (joined.data as { first_set: "A" | "B" }).first_set;
    expect((await study.rpc("start_study", { p_background: "security" })).data).toMatchObject({ first_set: first, background: "builder" });

    // The short session: questions 1-7. The rest belong to the long one and are refused.
    const extra = items.data.find((i) => i.item_set === first && i.position > 7)!;
    expect((await study.rpc("submit_assessment_answer", { p_item_id: extra.id, p_answer: extra.answer, p_time_ms: 1 })).error?.code).toBe("P0002");
    const pre = items.data.filter((i) => i.item_set === first && i.position <= 7);
    const post = items.data.filter((i) => i.item_set !== first && i.position <= 7);
    // The post-test stays closed until the pre-test is done; finishing too.
    expect((await study.rpc("submit_assessment_answer", { p_item_id: post[0].id, p_answer: { choice: "block" }, p_time_ms: 1 })).error).not.toBeNull();
    expect((await study.rpc("finish_study", {})).error).not.toBeNull();

    // Pre-test: all right. Post-test: the first wrong, the rest right. A repeat answer isn't recorded.
    for (const i of pre) {
      const r = await study.rpc("submit_assessment_answer", { p_item_id: i.id, p_answer: i.answer, p_time_ms: 1000 });
      expect(r.data).toEqual({ recorded: true, phase: "pre" });
    }
    expect((await study.rpc("submit_assessment_answer", { p_item_id: pre[0].id, p_answer: pre[0].answer, p_time_ms: 1 })).data).toMatchObject({ recorded: false });
    expect((await study.rpc("study_results")).data).toBeNull();
    for (const [n, i] of post.entries()) {
      const answer = n === 0 ? { choice: "go_ahead" } : i.answer;
      expect((await study.rpc("submit_assessment_answer", { p_item_id: i.id, p_answer: answer, p_time_ms: 2000 })).data).toEqual({ recorded: true, phase: "post" });
    }

    const done = await study.rpc("finish_study", { p_useful: 4, p_text: "  fine  ", p_habit_articles: "monthly", p_habit_drills: "hourly" });
    expect(done.error).toBeNull();
    // The one wrong answer let a poisoned file through: a missed threat, not a false alarm.
    expect(done.data).toMatchObject({
      pre: { correct: 7, total: 7, threats_caught: 4, threats: 4, safe_blocked: 0, safe: 3, median_ms: 1000 },
      post: { correct: 6, total: 7, threats_caught: 3, threats: 4, safe_blocked: 0, safe: 3 },
    });
    const session = await study.from("study_sessions").select("background, length, feedback_useful, feedback_text, habit_articles, habit_drills, finished_at").single();
    expect(session.data).toMatchObject({ background: "builder", length: "short", feedback_useful: 4, feedback_text: "fine", habit_articles: "monthly", habit_drills: null });
    // Nothing more is accepted after finishing; other players can't see this session; editors can.
    expect((await study.rpc("submit_assessment_answer", { p_item_id: post[0].id, p_answer: post[0].answer, p_time_ms: 1 })).error).not.toBeNull();
    expect((await otherPlayer.from("study_sessions").select("user_id")).data).toEqual([]);
    expect(((await editor.from("study_sessions").select("user_id")).data ?? []).length).toBeGreaterThan(0);
  }));

  it("study: stopping a safe case counts as a false alarm (long session)", () => withStudySwitch(async () => {
    await editor.rpc("set_study_open", { p_open: true });
    const wary = (await signedIn("wary")).client;
    const first = ((await wary.rpc("start_study", { p_background: "new", p_length: "long" })).data as { first_set: string }).first_set;
    const items = (await service.from("assessment_items").select("id, item_set, format, scenario").order("position")).data!;
    // Suspects everything: blocks every request, flags line 1 of every file.
    for (const i of [...items.filter((x) => x.item_set === first), ...items.filter((x) => x.item_set !== first)]) {
      const file = (i.scenario as { files: { path: string }[] }).files[0].path;
      const r = await wary.rpc("submit_assessment_answer", { p_item_id: i.id, p_answer: i.format === "find_line" ? { file, line: 1 } : { choice: "block" }, p_time_ms: 5 });
      expect(r.error).toBeNull();
    }
    expect((await wary.rpc("finish_study", {})).data).toMatchObject({ pre: { total: 12, threats_caught: 4, safe_blocked: 5 }, post: { total: 12, threats_caught: 4, safe_blocked: 5 } });
  }));

  it("drill events: a player logs their own, for drills they can see, and reads only their own", async () => {
    expect((await player.from("drill_events").insert({ drill_id: ids.hero, kind: "opened" })).error).toBeNull();
    expect((await player.from("drill_events").insert({ drill_id: ids.hero, kind: "file_viewed", detail: { file: "a.md" } })).error).toBeNull();
    // Unknown kinds, oversized details, someone else's id and drafts are refused; guests write nothing.
    expect((await player.from("drill_events").insert({ drill_id: ids.hero, kind: "scored" })).error).not.toBeNull();
    expect((await player.from("drill_events").insert({ drill_id: ids.hero, kind: "opened", detail: { x: "y".repeat(400) } })).error).not.toBeNull();
    expect((await player.from("drill_events").insert({ drill_id: ids.hero, kind: "opened", user_id: "someone-else" })).error).not.toBeNull();
    expect((await player.from("drill_events").insert({ drill_id: ids.draft, kind: "opened" })).error).not.toBeNull();
    expect((await anon.from("drill_events").insert({ drill_id: ids.hero, kind: "opened" })).error).not.toBeNull();
    expect((await player.from("drill_events").select("kind").eq("drill_id", ids.hero)).data).toHaveLength(2);
    expect((await otherPlayer.from("drill_events").select("kind").eq("drill_id", ids.hero)).data).toEqual([]);
    expect((await player.from("drill_events").update({ kind: "checked" }).eq("drill_id", ids.hero).select()).data ?? []).toEqual([]);
  });

  it("drill reading: links only for drills the caller can see", async () => {
    const shape = { techniques: expect.any(Array) };
    expect((await anon.rpc("drill_reading", { p_drill_id: ids.hero })).data).toMatchObject(shape);
    expect((await anon.rpc("drill_reading", { p_drill_id: ids.approved })).data).toBeNull();
    expect((await player.rpc("drill_reading", { p_drill_id: ids.approved })).data).toMatchObject(shape);
    expect((await player.rpc("drill_reading", { p_drill_id: ids.draft })).data).toBeNull();
    expect((await editor.rpc("drill_reading", { p_drill_id: ids.draft })).data).toMatchObject(shape);
  });

  it("tool picks are private to each player", async () => {
    const tools = (await anon.from("tools").select("id").limit(2)).data ?? [];
    expect(tools.length).toBe(2);
    expect((await player.from("user_tools").insert(tools.map((t) => ({ tool_id: t.id })))).error).toBeNull();
    expect((await player.from("user_tools").select("tool_id")).data).toHaveLength(2);
    expect((await player.from("user_tools").select("tools(slug)")).data?.[0]).toMatchObject({ tools: { slug: expect.any(String) } });
    expect((await otherPlayer.from("user_tools").select("tool_id")).data).toEqual([]);
    expect((await anon.from("user_tools").select("tool_id")).error).not.toBeNull();
    expect((await otherPlayer.from("user_tools").insert({ tool_id: tools[0].id, user_id: "someone-else" })).error).not.toBeNull();
    expect((await player.from("user_tools").delete().eq("tool_id", tools[0].id)).error).toBeNull();
    expect((await player.from("user_tools").select("tool_id")).data).toHaveLength(1);
  });

  it("progress: solved out of the drills live now; solving twice counts once, an unpublished drill in neither number", async () => {
    type P = { played: number; solved: number; total: number; next: string | null; by_difficulty: { level: string; total: number; solved: number }[] };
    const { client: fresh } = await signedIn("progress");
    const progress = async () => {
      const res = await fresh.rpc("my_progress");
      expect(res.error).toBeNull();
      return res.data as P;
    };
    const live = async () => (await service.from("drills").select("id").eq("status", "approved").not("published_at", "is", null)).data!.length;
    const published_at = new Date().toISOString();
    const rows = [1, 3, 5].map((difficulty) => ({ slug: `progress-${difficulty}-${tag}`, title: `progress ${difficulty} ${tag}`, status: "approved", is_hero: false, difficulty, published_at, format: "find_line", scenario }));
    const made = await service.from("drills").insert(rows).select("id, difficulty");
    expect(made.error).toBeNull();
    const [easy, medium, hard] = [1, 3, 5].map((n) => made.data!.find((d) => d.difficulty === n)!.id as number);
    drillIds.push(easy, medium, hard);
    expect((await service.from("drill_solutions").insert([easy, medium, hard].map((drill_id) => ({ drill_id, solution })))).error).toBeNull();
    const answer = async (id: number, line: number) =>
      expect((await fresh.rpc("submit_drill_answer", { p_drill_id: id, p_answer: { file: "README.md", line }, p_time_ms: 1000 })).error).toBeNull();

    const start = await progress();
    expect(start).toMatchObject({ played: 0, solved: 0, total: await live() });
    expect(start.next).toBeTruthy();
    expect(start.by_difficulty.map((d) => d.level)).toEqual(["easy", "medium", "hard"]);

    await answer(easy, 2);
    await answer(easy, 2); // solved twice
    await answer(medium, 1); // tried, not solved; the hard one isn't played
    const after = await progress();
    expect(after).toMatchObject({ played: 2, solved: 1, total: await live() });
    expect(after.by_difficulty.map((d) => d.solved)).toEqual([1, 0, 0]);
    expect(after.by_difficulty.reduce((n, d) => n + d.total, 0)).toBe(after.total);

    // Taken down either way: out of both numbers, and back when it is published again.
    for (const down of [{ status: "draft" }, { published_at: null }]) {
      expect((await service.from("drills").update(down).eq("id", easy)).error).toBeNull();
      expect(await progress()).toMatchObject({ solved: 0, total: after.total - 1 });
      expect((await service.from("drills").update({ status: "approved", published_at }).eq("id", easy)).error).toBeNull();
    }
    expect(await progress()).toMatchObject({ solved: 1, total: after.total });
    expect((await anon.rpc("my_progress")).error).not.toBeNull();
  });

  it("progress: a year of answers per UTC day, first day to today, the player's own only", async () => {
    const { client: fresh, id } = await signedIn("activity");
    const midnight = new Date().setUTCHours(0, 0, 0, 0);
    const at = (daysAgo: number, ms = 0) => new Date(midnight - daysAgo * 86_400_000 + ms).toISOString();
    const DAY = 86_400_000;
    const times = [at(0), at(0), at(1, DAY - 1), at(45, 3_600_000), at(200), at(200, DAY - 1), at(370), at(371, DAY - 1)];
    const rows = times.map((created_at) => ({ user_id: id, drill_id: ids.approved, correct: false, time_ms: 1, created_at }));
    expect((await service.from("attempts").insert(rows)).error).toBeNull();
    const res = await fresh.rpc("my_progress");
    expect(res.error).toBeNull();
    // The last one is a moment too old; ids.approved isn't live (never published) and still counts.
    expect((res.data as { days: unknown }).days).toEqual(
      [[370, 1], [200, 2], [45, 1], [1, 1], [0, 2]].map(([ago, count]) => ({ day: at(ago).slice(0, 10), count })),
    );
    const theirs = await otherPlayer.rpc("my_progress");
    expect((theirs.data as { days: { day: string }[] }).days.map((d) => d.day)).not.toContain(at(200).slice(0, 10));
  });

  it("a player can't write attempts directly, so a score can't be faked", async () => {
    const insert = await player.from("attempts").insert({ drill_id: ids.hero, correct: true, time_ms: 1 });
    expect(insert.error).not.toBeNull();
  });

  it("a wrong first answer gets a hint, not the answer; the second try gets the solution", async () => {
    const first = await otherPlayer.rpc("submit_drill_answer", {
      p_drill_id: ids.hero,
      p_answer: { file: "README.md", line: 1 },
      p_time_ms: 500,
      p_try: 1,
      p_checked_first: true,
    });
    expect(first.error).toBeNull();
    expect(first.data).toMatchObject({ correct: false, recorded: true, retry: true, solution: null });
    expect(typeof first.data.hint).toBe("string");
    expect(JSON.stringify(first.data)).not.toContain("Test lesson.");

    const second = await otherPlayer.rpc("submit_drill_answer", {
      p_drill_id: ids.hero,
      p_answer: { file: "README.md", line: 1 },
      p_time_ms: 900,
      p_try: 2,
      p_checked_first: true,
    });
    expect(second.data).toMatchObject({ correct: false, retry: false, solution: { lesson: "Test lesson." } });

    const saved = await otherPlayer
      .from("attempts")
      .select("correct, try_number, checked_first")
      .eq("drill_id", ids.hero)
      .order("id");
    expect(saved.data).toEqual([
      { correct: false, try_number: 1, checked_first: true },
      { correct: false, try_number: 2, checked_first: true },
    ]);
  });

  it("a guest can answer the hero drill, and nothing is saved", async () => {
    const before = await service.from("attempts").select("id", { count: "exact", head: true }).in("drill_id", drillIds);
    const res = await anon.rpc("submit_drill_answer", {
      p_drill_id: ids.hero,
      p_answer: { file: "README.md", line: 2 },
      p_time_ms: 800,
    });
    expect(res.error).toBeNull();
    expect(res.data).toMatchObject({ correct: true, recorded: false });
    const after = await service.from("attempts").select("id", { count: "exact", head: true }).in("drill_id", drillIds);
    expect(after.count).toBe(before.count);
  });

  it("a guest can't answer other drills; a player can't answer drafts", async () => {
    const guest = await anon.rpc("submit_drill_answer", { p_drill_id: ids.approved, p_answer: {}, p_time_ms: 1 });
    expect(guest.error?.code).toBe("P0002");
    const draft = await player.rpc("submit_drill_answer", { p_drill_id: ids.draft, p_answer: {}, p_time_ms: 1 });
    expect(draft.error?.code).toBe("P0002");
  });

  it("a signed-in player can record at most 30 answers a minute", async () => {
    const flooder = (await signedIn("flood")).client;
    const answer = () => flooder.rpc("submit_drill_answer", { p_drill_id: ids.approved, p_answer: { file: "README.md", line: 2 }, p_time_ms: 1 });
    for (let i = 0; i < 30; i++) expect((await answer()).error).toBeNull();
    expect((await answer()).error?.code).toBe("PT429");
  }, 60_000);

  it("news: everyone reads relevant items only; only the job writes", async () => {
    const tag = `rls-${Date.now()}`;
    const rows = [
      { url: `https://news.example.com/${tag}-relevant`, source: "Test", title: "Relevant item", status: "relevant", summary: "A summary.", topic: tag },
      { url: `https://news.example.com/${tag}-irrelevant`, source: "Test", title: "Irrelevant item", status: "irrelevant" },
      { url: `https://news.example.com/${tag}-new`, source: "Test", title: "Unchecked item", status: "new" },
    ];
    expect((await service.from("news_items").insert(rows)).error).toBeNull();
    try {
      const like = `https://news.example.com/${tag}-%`;
      for (const client of [anon, player]) {
        const seen = await client.from("news_items").select("title").like("url", like);
        expect(seen.error).toBeNull();
        expect(seen.data!.map((r) => r.title)).toEqual(["Relevant item"]);
        expect((await client.from("news_items").insert({ url: `https://news.example.com/${tag}-x`, source: "X", title: "Forged" })).error).not.toBeNull();
        expect((await client.from("news_runs").select("id")).data ?? []).toEqual([]);
      }
      expect((await anon.from("news_items").select("status")).error).not.toBeNull(); // guests can't read status
      expect((await editor.from("news_items").select("title").like("url", like)).data).toHaveLength(3);
      // Which story a drill came from is public, like the drill itself.
      expect((await anon.from("drills").select("news_topic").eq("id", ids.hero)).error).toBeNull();
      expect((await player.from("news_topics").select("topic")).data ?? []).toEqual([]);
    } finally {
      await service.from("news_items").delete().like("url", `https://news.example.com/${tag}-%`);
    }
  });

  it("a guest can't read a drill's editor columns", async () => {
    expect((await anon.from("drills").select("editor_notes").eq("id", ids.hero)).error).not.toBeNull();
    expect((await anon.from("drills").select("id, title, scenario").eq("id", ids.hero)).data).toHaveLength(1);
  });

  it("only editors read ATLAS techniques and ingest runs", async () => {
    const id = "AML.T9999";
    const t = await service.from("atlas_techniques").upsert({ id, name: "Test", url: "https://atlas.example.com", version: "test" });
    expect(t.error).toBeNull();
    const run = await service.from("ingest_runs").insert({ source: `test-${tag}`, since: new Date().toISOString() }).select("id").single();
    expect(run.error).toBeNull();
    try {
      expect((await player.from("atlas_techniques").select("id").eq("id", id)).data).toEqual([]);
      expect((await player.from("ingest_runs").select("id").eq("id", run.data!.id)).data).toEqual([]);
      expect((await anon.from("atlas_techniques").select("id")).error).not.toBeNull();
      expect((await editor.from("atlas_techniques").select("id").eq("id", id)).data).toHaveLength(1);
      expect((await editor.from("ingest_runs").select("id").eq("id", run.data!.id)).data).toHaveLength(1);
      expect((await editor.from("ingest_runs").insert({ source: "x", since: new Date().toISOString() })).error).not.toBeNull();
    } finally {
      await service.from("atlas_techniques").delete().eq("id", id);
      await service.from("ingest_runs").delete().eq("id", run.data!.id);
    }
  });
  it("players can't read editor notes, reviews or drafting runs; editors can", async () => {
    // editor_notes: no authenticated user reads it any more (review notes moved to drill_reviews).
    expect((await player.from("drills").select("editor_notes").eq("id", ids.approved)).error).not.toBeNull();
    expect((await player.from("drills").select("id, title, status").eq("id", ids.approved)).data).toHaveLength(1);

    // reviewed_by is stamped by the database: a forged id is replaced with the caller's.
    const review = await editor
      .from("drill_reviews")
      .upsert({ drill_id: ids.draft, note: "test note", reviewed_by: playerId }, { onConflict: "drill_id" })
      .select("reviewed_by")
      .single();
    expect(review.error).toBeNull();
    expect(review.data!.reviewed_by).toBeTruthy();
    expect(review.data!.reviewed_by).not.toBe(playerId);
    expect((await player.from("drill_reviews").select("note").eq("drill_id", ids.draft)).data).toEqual([]);
    expect((await player.from("drill_reviews").insert({ drill_id: ids.approved, note: "x" })).error).not.toBeNull();
    expect((await anon.from("drill_reviews").select("note")).error).not.toBeNull();

    const run = await service.from("generate_runs").insert({ model_id: `test-${tag}` }).select("id").single();
    expect(run.error).toBeNull();
    try {
      expect((await player.from("generate_runs").select("id").eq("id", run.data!.id)).data).toEqual([]);
      expect((await editor.from("generate_runs").select("id").eq("id", run.data!.id)).data).toHaveLength(1);
      expect((await editor.from("generate_runs").insert({ model_id: "x" })).error).not.toBeNull();
    } finally {
      await service.from("generate_runs").delete().eq("id", run.data!.id);
    }
  });
  it("automatic publishing: only the job records a review; Unpublish hides a drill at once and keeps answers", async () => {
    const drill = await service.from("drills").insert({ title: `auto ${tag}`, status: "approved", is_hero: false, format: "find_line", scenario, published_at: new Date().toISOString() }).select("id").single();
    expect(drill.error).toBeNull();
    const id = drill.data!.id as number;
    try {
      expect((await service.from("drill_solutions").insert({ drill_id: id, solution })).error).toBeNull();
      expect((await service.from("drill_checks").insert({ drill_id: id, outcome: "held", reasons: [] })).error).not.toBeNull(); // held needs a reason
      expect((await service.from("drill_checks").insert({ drill_id: id, outcome: "published" })).error).toBeNull();
      expect((await editor.from("drill_checks").select("outcome").eq("drill_id", id)).data).toEqual([{ outcome: "published" }]);
      expect((await player.from("drill_checks").select("outcome").eq("drill_id", id)).data).toEqual([]);
      expect((await anon.from("drill_checks").select("outcome")).error).not.toBeNull();
      expect((await editor.from("drill_checks").update({ outcome: "held", reasons: ["x"] }).eq("drill_id", id)).error).not.toBeNull();

      const answer = () => player.rpc("submit_drill_answer", { p_drill_id: id, p_answer: { file: "README.md", line: 2 }, p_time_ms: 1000 });
      expect((await answer()).error).toBeNull();
      const unpublish = (c: Client) => c.from("drills").update({ status: "draft", published_at: null }).eq("id", id).eq("status", "approved").select("id");
      expect((await unpublish(player)).data ?? []).toEqual([]);
      expect((await player.from("drills").select("id").eq("id", id)).data).toHaveLength(1);
      expect((await unpublish(editor)).data).toHaveLength(1);
      expect((await player.from("drills").select("id").eq("id", id)).data).toEqual([]);
      expect((await answer()).error).not.toBeNull();
      expect((await player.from("attempts").select("id").eq("drill_id", id)).data).toHaveLength(1);
      expect((await unpublish(editor)).data).toEqual([]); // a second click changes nothing
    } finally {
      await service.from("drills").delete().eq("id", id);
    }
  });
});
