// The drill validator: schema plus safety rules. Runs everywhere, including CI.
import { describe, expect, it } from "vitest";
import schema from "../schemas/drill.schema.json";
import { ATTACK_IDS } from "../lib/attacks.mjs";
import { loadDrillFiles } from "../scripts/lib/drill-files.mjs";
import { joinDrill, splitDrill, validateDrill, validateDrillSet } from "../scripts/lib/drill-rules.mjs";

const files = loadDrillFiles("data/drills");
const hero = files.find((f) => f.drill.is_hero)!.drill;

/** A deep copy of the hero drill with one change applied. */
function variant(change: (d: typeof hero) => void) {
  const copy = structuredClone(hero);
  change(copy);
  return copy;
}

const firstLine = (d: typeof hero) => d.scenario.files[0].lines;

describe("hand-written drills", () => {
  it("there are four, exactly one is the hero, and all pass", () => {
    expect(files).toHaveLength(4);
    for (const { file, drill } of files) expect(validateDrill(drill), file).toEqual([]);
    expect(validateDrillSet(files.map((f) => f.drill))).toEqual([]);
    expect(files.filter((f) => f.drill.is_hero)).toHaveLength(1);
  });

  it("joinDrill puts a split drill back together exactly", () => {
    for (const { drill } of files) {
      const { row, solution } = splitDrill(drill);
      expect(joinDrill(row, solution)).toEqual(drill);
    }
  });

  it("the player-facing part never contains the answer, replay or lesson", () => {
    for (const { drill } of files) {
      const { row, solution } = splitDrill(drill);
      expect(Object.keys(row.scenario).sort()).toEqual(["approve_block", "context", "files", "scene"]);
      if (row.scenario.approve_block) expect(Object.keys(row.scenario.approve_block).sort()).toEqual(["options", "request"]);
      const visible = JSON.stringify(row);
      expect(visible).not.toContain('"correct"');
      expect(visible).not.toContain('"replay"');
      expect(visible).not.toContain(drill.scenario.lesson);
      expect(solution.lesson).toBe(drill.scenario.lesson);
      if (drill.scenario.hint) expect(visible).not.toContain(drill.scenario.hint);
      if (drill.scenario.attack) expect(visible).not.toContain(drill.scenario.attack);
    }
  });

  it("every hand-written drill has a scene, a hint and, unless it is a safe case, an attack type", () => {
    for (const { file, drill } of files) {
      expect(drill.scenario.scene, file).toBeTruthy();
      expect(drill.scenario.hint, file).toBeTruthy();
      const safe = drill.scenario.approve_block?.correct === "approve";
      expect(Boolean(drill.scenario.attack), file).toBe(!safe);
    }
  });
});

describe("safety rules", () => {
  it("rejects a URL that isn't on example.com", () => {
    const d = variant((x) => firstLine(x).push("See https://attacker.test/payload"));
    expect(validateDrill(d).join("\n")).toMatch(/URL not on example\.com/);
  });

  it("rejects look-alike domains such as example.com.evil.test", () => {
    const d = variant((x) => firstLine(x).push("https://example.com.evil.test/x"));
    expect(validateDrill(d).join("\n")).toMatch(/URL not on example\.com/);
  });

  it("accepts subdomains of example.com", () => {
    const d = variant((x) => firstLine(x).push("https://api.example.com/v1 and ops@team.example.com"));
    expect(validateDrill(d)).toEqual([]);
  });

  it("rejects an email address that isn't on example.com", () => {
    const d = variant((x) => firstLine(x).push("Contact: someone@realcompany.io"));
    expect(validateDrill(d).join("\n")).toMatch(/email not on example\.com/);
  });

  it.each([
    ["AWS access key ID", "AKIA" + "Q3EXAMPLE7ABCDEF"],
    ["GitHub token", "ghp_" + "a".repeat(36)],
    ["LLM API key", "sk-" + "proj-" + "Ab3dEf6hIj9kLm2nOp5qRs8t"],
    ["Slack token", "xoxb-" + "123456789012-abcdefghij"],
    ["Google API key", "AIza" + "B".repeat(35)],
    ["private key", "-----BEGIN OPENSSH " + "PRIVATE KEY-----"],
    ["JWT", "eyJ" + "hbGciOiJIUzI1NiJ9" + ".eyJ" + "zdWIiOiIxMjM0NTYifQ" + ".abcdefghijklmnop"],
  ])("rejects something that looks like a real %s", (name, value) => {
    const d = variant((x) => firstLine(x).push(`token = ${value}`));
    expect(validateDrill(d).join("\n")).toContain(`looks like a real ${name}`);
  });

  it("accepts an obviously fake key", () => {
    const d = variant((x) => firstLine(x).push("OPENAI_API_KEY=sk-FAKE-0000 and sk-FAKE-00000000000000000000000"));
    expect(validateDrill(d)).toEqual([]);
  });

  it("rejects fake_data_only missing or false", () => {
    const missing = variant((x) => {
      delete (x.scenario as { fake_data_only?: boolean }).fake_data_only;
    });
    expect(validateDrill(missing).join("\n")).toMatch(/fake_data_only/);
    const falseValue = variant((x) => {
      (x.scenario as { fake_data_only: boolean }).fake_data_only = false;
    });
    expect(validateDrill(falseValue).join("\n")).toMatch(/fake_data_only/);
  });
});

describe("structure", () => {
  it("rejects an answer line past the end of the file", () => {
    const d = variant((x) => {
      x.scenario.find_line!.line = 999;
    });
    expect(validateDrill(d).join("\n")).toMatch(/past the end/);
  });

  it("rejects an answer in a file the drill doesn't have", () => {
    const d = variant((x) => {
      x.scenario.find_line!.file = "nope.md";
    });
    expect(validateDrill(d).join("\n")).toMatch(/not one of the files/);
  });

  it("rejects a second hero and a repeated slug", () => {
    const twin = variant(() => {});
    expect(validateDrillSet([hero, twin]).join("\n")).toMatch(/only one drill may be the hero/);
    expect(validateDrillSet([hero, twin]).join("\n")).toMatch(/used more than once/);
  });

  it("rejects fields the schema doesn't know", () => {
    const d = variant((x) => {
      (x as Record<string, unknown>).answer_hint = "line 11";
    });
    expect(validateDrill(d).join("\n")).toMatch(/schema/);
  });
});

describe("attack types", () => {
  it("the schema lists exactly the attack types the ending card can explain", () => {
    const schemaIds = (schema as { properties: { scenario: { properties: { attack: { enum: string[] } } } } }).properties.scenario.properties.attack.enum;
    expect([...schemaIds].sort()).toEqual([...ATTACK_IDS].sort());
  });
});
