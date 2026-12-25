import { describe, expect, it } from "vitest";
import { WORD, noise } from "../lib/byte-art";

describe("the loading rings", () => {
  it("spell a word in binary", () => {
    const bytes = Array.from({ length: WORD.length / 8 }, (_, i) => parseInt(WORD.slice(i * 8, i * 8 + 8).join(""), 2));
    expect(String.fromCharCode(...bytes)).toBe("agent");
  });
});

describe("noise", () => {
  it("is steady and between 0 and 1", () => {
    for (let i = -50; i < 50; i++) {
      expect(noise(i, 3)).toBe(noise(i, 3));
      expect(noise(i, 3)).toBeGreaterThanOrEqual(0);
      expect(noise(i, 3)).toBeLessThan(1);
    }
  });
});
