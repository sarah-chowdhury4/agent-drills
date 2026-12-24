import { readFileSync } from "node:fs";
import Ajv from "ajv";
import { describe, expect, it } from "vitest";
import { compileSchema } from "../scripts/lib/compile-schema.mjs";
import generated from "../scripts/lib/drill-schema.generated.mjs";
import { loadDrillFiles } from "../scripts/lib/drill-files.mjs";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const schema = JSON.parse(read("../schemas/drill.schema.json"));
const code = read("../scripts/lib/drill-schema.generated.mjs");

describe("drill-schema.generated.mjs", () => {
  it("is up to date (if not: npm run build-schema)", () => {
    expect(code).toBe(compileSchema(schema));
  });
  it("runs under the site's Content-Security-Policy: no code built from strings, no require", () => {
    expect(code).not.toMatch(/new Function|\beval\(|require\(/);
  });
  it("finds exactly what Ajv finds, on good drills and on broken copies", () => {
    const ajv = new Ajv({ allErrors: true }).compile(schema);
    const check = generated as unknown as typeof ajv;
    const paths = (v: typeof ajv, d: unknown) => (v(d) ? [] : v.errors!.map((e) => `${e.instancePath} ${e.message}`));
    let broken = 0;
    for (const { drill } of loadDrillFiles() as { drill: Record<string, unknown> }[]) {
      const copies: unknown[] = [drill, { ...drill, extra: 1 }];
      for (const key of Object.keys(drill)) {
        const without = { ...drill };
        delete without[key];
        copies.push(without, { ...drill, [key]: 7 }, { ...drill, [key]: "" }, { ...drill, [key]: [] }, { ...drill, [key]: ["a", "a"] }, { ...drill, [key]: "🙂".repeat(5000) });
      }
      for (const copy of copies) {
        const expected = paths(ajv, copy);
        broken += expected.length ? 1 : 0;
        expect(paths(check, copy)).toEqual(expected);
      }
    }
    expect(broken).toBeGreaterThan(50);
  });
});
