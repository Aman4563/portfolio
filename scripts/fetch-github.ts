// Writes the GitHub snapshot. Usage: node scripts/fetch-github.ts [--out <path>]   (default data/github.json)
import { spawnSync } from "node:child_process";
import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { loadPolicy } from "../src/lib/content.ts";
import { parseSnapshot } from "../src/lib/snapshot.ts";
import { fetchSnapshot, type FetchOptions } from "./github-fetch.ts";

function resolveToken(): string | undefined {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
  const r = spawnSync("gh", ["auth", "token", "--user", "Aman4563"], { encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() || undefined : undefined;
}

export async function main(argv: string[], deps: Partial<FetchOptions> = {}): Promise<number> {
  const i = argv.indexOf("--out");
  const out = resolve(i >= 0 && argv[i + 1] ? argv[i + 1] : "data/github.json");
  const tmp = `${out}.${process.pid}.tmp`;
  try {
    const token = deps.token ?? resolveToken();
    if (!token) throw new Error("no GitHub token: set GITHUB_TOKEN, or log in with `gh auth login` as Aman4563");
    const now = deps.now ?? new Date();
    // The same check the browser runs, so a file the page would refuse is never written.
    const snapshot = parseSnapshot(await fetchSnapshot({ policy: loadPolicy(), ...deps, now, token }), now.getTime());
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
