// Writes the GitHub snapshot. Usage: node scripts/fetch-github.ts [--out <path>]   (default data/github.json)
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { loadPolicy } from "../src/lib/content.ts";
import { DATA_URL, parseSnapshot, type Snapshot } from "../src/lib/snapshot.ts";
import { fetchSnapshot, type FetchOptions } from "./github-fetch.ts";

function resolveToken(): string | undefined {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
  const r = spawnSync("gh", ["auth", "token", "--user", "Aman4563"], { encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() || undefined : undefined;
}

/** The newest good snapshot there is: the file about to be replaced, or the one on the data branch. */
async function lastGood(file: string, now: Date, fetchImpl: typeof fetch): Promise<Snapshot | null> {
  const found: (Snapshot | null)[] = [];
  try {
    if (existsSync(file)) found.push(parseSnapshot(JSON.parse(readFileSync(file, "utf8")), now.getTime()));
  } catch {
    // Not a snapshot.
  }
  try {
    const r = await fetchImpl(DATA_URL, { signal: AbortSignal.timeout(10_000) });
    if (r.ok) found.push(parseSnapshot(await r.json(), now.getTime()));
  } catch {
    // No data branch yet, or no network.
  }
  return found.filter((s) => s !== null).sort((a, b) => b.at.localeCompare(a.at))[0] ?? null;
}

export async function main(argv: string[], deps: Partial<FetchOptions> = {}): Promise<number> {
  const i = argv.indexOf("--out");
  const out = resolve(i >= 0 && argv[i + 1] ? argv[i + 1] : "data/github.json");
  const tmp = `${out}.${process.pid}.tmp`;
  try {
    const token = deps.token ?? resolveToken();
    if (!token) throw new Error("no GitHub token: set GITHUB_TOKEN, or log in with `gh auth login` as Aman4563");
    const now = deps.now ?? new Date();
    const previous = await lastGood(out, now, deps.fetchImpl ?? fetch);
    const answer = await fetchSnapshot({ policy: loadPolicy(), previous, ...deps, now, token });
    // In a workflow run each of these shows on the summary page.
    for (const p of answer.problems) console.warn(`${process.env.GITHUB_ACTIONS ? "::warning::" : ""}kept the previous value, ${p}`);
    // The same check the browser runs, so a file the page would refuse is never written.
    const snapshot = parseSnapshot(answer.snapshot, now.getTime());
    if (!snapshot) throw new Error("the answers from GitHub do not make a valid snapshot");
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(tmp, JSON.stringify(snapshot) + "\n");
    renameSync(tmp, out);
    const totals = Object.entries(snapshot.act).map(([k, p]) => `${k} ${p.total}`);
    console.log(`wrote ${out}: ${totals.join(", ")}; ${snapshot.merged.length} merged fixes; finresearch ${snapshot.fin.tag}`);
    return 0;
  } catch (e) {
    rmSync(tmp, { force: true });
    console.error(`fetch-github failed: ${e instanceof Error ? e.message : String(e)}`);
    return 1;
  }
}

if (import.meta.main) process.exit(await main(process.argv.slice(2)));
