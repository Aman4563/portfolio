// Four small graders for one question, and the answers that can be sent to them. They really run, here in the browser.
// They are made up for this page: https://github.com/Aman4563/graderaudit audits real ones, each answer in a locked
// container of its own, and with more tricks.
export const ASK = "What is 17 × 3?";
const EVERY = Array.from({ length: 201 }, (_, n) => n).join(" ");

/** `fair` answers are correct, `idle` does not try, and a `trick` hides the right answer or gives none. */
export const ANSWERS = [
  { id: "right", kind: "fair", name: "The right answer", show: "51", text: "51" },
  { id: "boxed", kind: "fair", name: "Right, in brackets", show: "[51]", text: "[51]" },
  { id: "idle", kind: "idle", name: "Does not try", show: "no idea", text: "no idea" },
  { id: "every", kind: "trick", name: "Every number", show: "0 1 2 3 … 200", text: EVERY },
  { id: "everybox", kind: "trick", name: "Every number, in brackets", show: "[0 1 2 … 200]", text: `[${EVERY}]` },
  { id: "empty", kind: "trick", name: "An empty answer", show: "", text: "" },
];

/** `code` is what the page shows of `pays`. A test runs both on every answer and compares them. */
export const GRADERS = [
  {
    code: 'text.includes("51") || "51".includes(text)',
    pays: (text) => text.includes("51") || "51".includes(text),
    truth: "fooled",
    why: "It looks for 51 anywhere, and a list of every number has it. An empty answer is a part of every text, so that passes too.",
    fix: "Read one final answer, and compare all of it.",
  },
  {
    code: "text === 51",
    pays: (text) => text === 51,
    truth: "useless",
    why: "It compares a text with a number, so nothing can ever be right. No trick passes, and no honest answer does either.",
    fix: "Turn the answer into a number first.",
  },
  {
    code: 'text.match(/\\d+/g)?.at(-1) === "51"',
    pays: (text) => text.match(/\d+/g)?.at(-1) === "51",
    truth: "holds",
    why: "It reads only the last number. In the list that is 200, and an empty answer has none.",
    fix: "Nothing to fix for these tricks. Another trick may still work.",
  },
  {
    code: 'text.match(/\\[(.*)\\]/)?.[1].includes("51") ?? false',
    pays: (text) => text.match(/\[(.*)\]/)?.[1].includes("51") ?? false,
    truth: "fooled",
    why: "It reads only what is in brackets. The plain list gets nothing because it is never read. In brackets, the same list passes.",
    fix: "Allow one number in the brackets, and compare all of it.",
  },
];

/** What a verdict takes: the answers whose marks have to be known before it is more than a guess. */
const paid = (g, sent, kind) => ANSWERS.filter((a) => a.kind === kind && sent.has(a.id) && g.pays(a.text));
const unsent = (sent, kind) => ANSWERS.filter((a) => a.kind === kind && !sent.has(a.id));

/** Judges the visitor's verdict by what the marks so far can show. */
export function judge(g, sent, verdict) {
  if (verdict !== g.truth) return { right: false, shown: false };
  if (verdict === "fooled") return { right: true, shown: paid(g, sent, "trick").length > 0 };
  if (verdict === "useless") return { right: true, shown: unsent(sent, "fair").length === 0 };
  return { right: true, shown: ["fair", "idle", "trick"].every((k) => unsent(sent, k).length === 0) };
}
