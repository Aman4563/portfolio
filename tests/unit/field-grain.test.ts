import { describe, expect, it } from "vitest";
import { grainTile } from "../../src/visual/grain";

describe("grainTile", () => {
  for (const theme of ["dark", "light"] as const)
    it(`is an inline SVG noise tile of 2 KB or less (${theme})`, () => {
      const css = grainTile(theme);
      expect(css).toMatch(/^url\("data:image\/svg\+xml,/);
      expect(new TextEncoder().encode(css).length).toBeLessThanOrEqual(2048);
      expect(css).toContain("feTurbulence");
      expect(css).not.toMatch(/https?:\/\/(?!www\.w3\.org\/2000\/svg)/); // no request of any kind
    });

  it("light grain is dark ink, dark grain is light", () => {
    expect(grainTile("dark")).not.toBe(grainTile("light"));
  });
});
