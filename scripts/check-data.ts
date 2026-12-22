// Checks a data file with the same rules as the page, and nothing installed: node scripts/check-data.ts [file]
import { readFileSync } from "node:fs";
import { parseSnapshot } from "../src/lib/snapshot.ts";

const file = process.argv[2] ?? "data/github.json";
let ok = false;
try {
  ok = parseSnapshot(JSON.parse(readFileSync(file, "utf8")), Date.now()) !== null;
} catch {
  // Missing, or not JSON.
}
console.log(ok ? `${file} is good` : `${file} is not a valid snapshot`);
process.exit(ok ? 0 : 1);
