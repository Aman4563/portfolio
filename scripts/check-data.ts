// Checks a data file with the same rules as the page, and nothing installed: node scripts/check-data.ts [file]
// With --fresh it also fails when GitHub has not given a part of the file for more than a week.
import { readFileSync } from "node:fs";
import { STALE_DAYS, parseSnapshot, stale, type Snapshot } from "../src/lib/snapshot.ts";

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--")) ?? "data/github.json";
let good: Snapshot | null = null;
try {
  good = parseSnapshot(JSON.parse(readFileSync(file, "utf8")), Date.now());
} catch {
  // Missing, or not JSON.
}
console.log(good ? `${file} is good` : `${file} is not a valid snapshot`);
const old = good && args.includes("--fresh") ? stale(good) : [];
// In a workflow run each of these shows on the summary page.
for (const part of old) console.log(`${process.env.GITHUB_ACTIONS ? "::error::" : ""}older than ${STALE_DAYS} days: ${part}`);
process.exit(good && !old.length ? 0 : 1);
