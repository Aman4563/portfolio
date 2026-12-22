// Writes data/github.json from the live GitHub API. Usage: node scripts/fetch-github.ts [--out <path>]
import { spawnSync } from "node:child_process";
import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { GithubSnapshotSchema } from "../src/lib/schema.ts";
import { fetchSnapshot, type FetchOptions } from "./github-fetch.ts";

function resolveToken(): string | undefined {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
  const r = spawnSync("gh", ["auth", "token", "--user", "Aman4563"], { encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() || undefined : undefined;
}

export async function main(
  argv: string[],
  deps: Pick<FetchOptions, "fetchImpl" | "now" | "content" | "token"> = {},
): Promise<number> {
  const i = argv.indexOf("--out");
  const out = resolve(i >= 0 && argv[i + 1] ? argv[i + 1] : "data/github.json");
  const tmp = `${out}.${process.pid}.tmp`;
  try {
    const token = deps.token ?? resolveToken();
    if (!token) throw new Error("no GitHub token: set GITHUB_TOKEN or log in with `gh auth login` as Aman4563");
    const snapshot = GithubSnapshotSchema.parse(await fetchSnapshot({ ...deps, token }));
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(tmp, JSON.stringify(snapshot, null, 2) + "\n");
    renameSync(tmp, out);
    const n = Object.keys(snapshot.repos).length;
    console.log(`wrote ${out}: ${n} repos, ${snapshot.commits.length} commits, ${snapshot.externalPrs.length} external PRs`);
    return 0;
  } catch (e) {
    rmSync(tmp, { force: true });
    console.error(`fetch-github failed: ${e instanceof Error ? e.message : String(e)}`);
    return 1;
  }
}

if (import.meta.main) process.exit(await main(process.argv.slice(2)));
