import { describe, expect, it } from "vitest";
import { isCopySafe, truncate } from "../../src/lib/copy";
import type { Policy } from "../../src/lib/schema";

const policy: Policy = {
  source: "test",
  login: "Aman4563",
  neverShow: [],
  excludeOwners: [],
  bannedWords: ["GPT", "ChatGPT", "Gemini", "Claude", "OpenAI", "Anthropic", "Grok", "xAI", "Llama", "Mistral", "Qwen", "DeepSeek"],
};

describe("isCopySafe", () => {
  it("rejects banned brand names, case-insensitive, whole word", () => {
    expect(isCopySafe("Add Claude agent", policy)).toBe(false);
    expect(isCopySafe("gpt-4o eval", policy)).toBe(false);
    expect(isCopySafe("OPENAI key", policy)).toBe(false);
  });
  it("rejects glued and plural forms", () => {
    for (const t of ["gpt4o", "GPT4", "GPTs"]) expect(isCopySafe(t, policy), t).toBe(false);
  });
  it("accepts words that merely start with a banned word", () => {
    for (const t of ["grokking", "Ollama", "Mistralia"]) expect(isCopySafe(t, policy), t).toBe(true);
  });
  it("accepts allowed text", () => {
    expect(isCopySafe("Ollama runtime", policy)).toBe(true);
    expect(isCopySafe("Merge pull request #12", policy)).toBe(true);
  });
});

describe("truncate", () => {
  it("cuts with an ellipsis within max", () => {
    expect(truncate("abcdef", 4)).toBe("abc…");
  });
  it("leaves short text alone", () => {
    expect(truncate("abc", 4)).toBe("abc");
  });
});
