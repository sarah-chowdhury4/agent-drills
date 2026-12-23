import { describe, expect, it } from "vitest";
import { nextPathFrom } from "../lib/next-path";

describe("?next= after signing in or resetting a password", () => {
  it("keeps paths on this site", () => {
    expect(nextPathFrom("?next=/study")).toBe("/study");
    expect(nextPathFrom("?token=abc&next=%2Fdrills%2Frepo-setup-script")).toBe("/drills/repo-setup-script");
  });

  it("refuses anything that could leave it", () => {
    for (const bad of ["", "?next=", "?next=//evil.example.com", "?next=https://evil.example.com", "?next=/\\evil.example.com", "?next=javascript:alert(1)", "?next=/a?b=c"])
      expect(nextPathFrom(bad)).toBeNull();
  });
});
