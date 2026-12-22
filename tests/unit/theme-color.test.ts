import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { THEME_COLOR } from "../../src/scripts/theme";

const tokens = readFileSync("src/styles/tokens.css", "utf8");
const bgOf = (selector: string) => {
  const block = tokens.slice(tokens.indexOf(selector));
  return /--bg:\s*(#[0-9a-f]{6})/i.exec(block.slice(0, block.indexOf("}")))?.[1];
};

describe("browser theme colour", () => {
  it("is each theme's --bg", () => {
    expect(THEME_COLOR.dark).toBe(bgOf(':root[data-theme="dark"]'));
    expect(THEME_COLOR.light).toBe(bgOf(':root[data-theme="light"]'));
  });
  it("the head script sets the same light colour before first paint", () => {
    expect(readFileSync("src/layouts/Base.astro", "utf8")).toContain(`setAttribute("content", "${THEME_COLOR.light}")`);
  });
});
