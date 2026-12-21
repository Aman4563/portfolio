import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadPolicy, loadRepos, loadSkills } from "../../src/lib/content";
import { heatmap } from "../../src/lib/github";
import { GithubSnapshotSchema } from "../../src/lib/schema";
import { main } from "../../scripts/fetch-github";
import { fetchSnapshot, lastPage } from "../../scripts/github-fetch";

type Entry = { url: string; status: number; link: string | null; body: any };
const fixture = JSON.parse(readFileSync("tests/fixtures/github/responses.json", "utf8")) as {
  now: string;
  responses: Entry[];
};
const now = new Date(fixture.now);
const content = { repos: loadRepos(), skills: loadSkills(), policy: loadPolicy() };

/** Serves recorded responses by URL; `patch` can rewrite or replace one. */
function fakeFetch(patch: (e: Entry) => Entry | Response | void = () => {}): typeof fetch {
  const byUrl = new Map(fixture.responses.map((e) => [e.url, structuredClone(e)]));
  return (async (input: string) => {
    const e = byUrl.get(String(input));
    if (!e) throw new Error("no fixture for " + input);
    const out = patch(e) ?? e;
    if (out instanceof Response) return out;
    return new Response(JSON.stringify(out.body), {
      status: out.status,
      headers: out.link ? { link: out.link } : {},
    });
  }) as typeof fetch;
}
const run = (fetchImpl = fakeFetch(), c = content) => fetchSnapshot({ token: "t", fetchImpl, now, content: c });
const rateLimited = () =>
  new Response(JSON.stringify({ message: "API rate limit exceeded" }), {
    status: 403,
    headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1800000000" },
  });

describe("fetchSnapshot", () => {
  it("parses commitsTotal from Link header", async () => {
    const s = await run();
    expect(s.repos.finresearch.commitsTotal).toBe(lastPage(fixture.responses.find((e) => /finresearch\/commits.*per_page=1$/.test(e.url))!.link));
    expect(s.repos.finresearch.commitsTotal).toBeGreaterThan(1000);
    // no Link header: one commit in the response means 1
    expect(s.repos.portfolio.commitsTotal).toBe(1);
    expect(lastPage(null)).toBeUndefined();
    expect(lastPage('<https://api.github.com/x?per_page=1&page=2>; rel="next", <https://api.github.com/x?per_page=1&page=57>; rel="last"')).toBe(57);
  });

  it("validates against the snapshot schema", async () => {
    GithubSnapshotSchema.parse(await run());
  });

  it("fails on 403 with an exhausted rate limit", async () => {
    await expect(run(fakeFetch((e) => (/\/search\/issues/.test(e.url) ? rateLimited() : undefined)))).rejects.toThrow(/rate limit/i);
  });

  it("404 names the repo", async () => {
    const f = fakeFetch((e) => (e.url.endsWith("/repos/Aman4563/chatbot") ? { ...e, status: 404, body: { message: "Not Found" } } : undefined));
    await expect(run(f)).rejects.toThrow("allowlisted repo not found: chatbot");
  });

  it("repo without releases or CI omits those fields", async () => {
    const s = await run();
    expect(s.repos.portfolio.releases).toEqual({ count: 0 });
    expect("ci" in s.repos.portfolio).toBe(false);
    expect(s.repos.finresearch.releases.latest?.tag).toMatch(/^v/);
    expect(s.repos.finresearch.ci?.conclusion).toBeTruthy();
  });

  it("unsafe commit message becomes null but still counts", async () => {
    const base = await run();
    const f = fakeFetch((e) => {
      if (/finresearch\/commits\?.*since=/.test(e.url)) e.body[0].commit.message = "Switch the judge to Claude";
    });
    const s = await run(f);
    expect(s.repos.finresearch.commitsLastYear).toBe(base.repos.finresearch.commitsLastYear);
    expect(s.commits.filter((c) => c.repo === "finresearch").length).toBe(base.repos.finresearch.commitsLastYear);
    expect(s.commits.filter((c) => c.message === null)).toHaveLength(1);
    expect(s.commits.every((c) => c.message === null || c.message.length <= 120)).toBe(true);
  });

  it("follows Link rel=next when paginating", async () => {
    const since = fixture.responses.find((e) => /finresearch\/commits\?.*since=/.test(e.url))!;
    const half = Math.floor(since.body.length / 2);
    const page2 = since.url + "&page=2";
    const f = (async (input: string) => {
      const u = String(input);
      if (u === since.url)
        return new Response(JSON.stringify(since.body.slice(0, half)), { headers: { link: `<${page2}>; rel="next"` } });
      if (u === page2) return new Response(JSON.stringify(since.body.slice(half)));
      return fakeFetch()(input);
    }) as typeof fetch;
    const s = await run(f);
    expect(s.repos.finresearch.commitsLastYear).toBe((await run()).repos.finresearch.commitsLastYear);
  });

  it("heatmap sum equals the sum of commitsLastYear", async () => {
    const s = await run();
    const sum = Object.values(s.repos).reduce((a, r) => a + r.commitsLastYear, 0);
    expect(heatmap(s.commits, now, "Asia/Kolkata").reduce((a, d) => a + d.count, 0)).toBe(sum);
    expect(sum).toBe(s.commits.length);
  });

  it("uses a since at 00:00 IST of the first window day", async () => {
    const urls: string[] = [];
    const inner = fakeFetch();
    await run(((u: string, i: any) => (urls.push(String(u)), inner(u, i))) as typeof fetch);
    const since = urls.find((u) => /since=/.test(u))!.match(/since=([^&]+)/)![1];
    expect(since.endsWith("T18:30:00Z")).toBe(true);
  });

  it("drops forks and never-show repos", async () => {
    const forked = await run(fakeFetch((e) => { if (e.url.endsWith("/repos/Aman4563/chatbot")) e.body.fork = true; }));
    expect(Object.keys(forked.repos)).not.toContain("chatbot");
    const hidden = await run(fakeFetch(), { ...content, policy: { ...content.policy, neverShow: ["chatbot"] } });
    expect(Object.keys(hidden.repos)).not.toContain("chatbot");
  });

  it("collects external PRs with sizes and skips private or excluded ones", async () => {
    const s = await run();
    expect(s.externalPrs.map((p) => `${p.repo}#${p.number}`)).toContain("chunkhound/chunkhound#707");
    expect(s.externalPrs.map((p) => p.repo)).toContain("msoedov/agentic_security");
    expect(s.externalPrs.every((p) => p.additions >= 0 && p.mergedAt)).toBe(true);
    expect(s.openExternalPrs.length).toBeGreaterThan(0);
    const excluded = await run(fakeFetch(), { ...content, policy: { ...content.policy, excludeOwners: ["chunkhound"] } });
    expect(excluded.externalPrs.map((p) => p.repo)).not.toContain("chunkhound/chunkhound");
    const priv = await run(fakeFetch((e) => { if (e.url.endsWith("/pulls/707")) e.body.base.repo.private = true; }));
    expect(priv.externalPrs.map((p) => p.repo)).not.toContain("chunkhound/chunkhound");
  });

  it("verifies skill evidence by needle, case-insensitively", async () => {
    const s = await run();
    expect(s.skillEvidence.length).toBe(6);
    expect(s.skillEvidence.every((e) => e.verified)).toBe(true);
    const skills = structuredClone(content.skills);
    skills.groups[0].items[0].evidence![0].needle = "no-such-needle-xyz";
    const bad = await run(fakeFetch(), { ...content, skills });
    expect(bad.skillEvidence.find((e) => e.skill === "Python")!.verified).toBe(false);
  });
});

describe("fetch-github CLI", () => {
  const dirs: string[] = [];
  afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));
  const tmp = () => (dirs.push(mkdtempSync(join(tmpdir(), "gh-"))), dirs[dirs.length - 1]);

  it("writes a valid snapshot atomically to --out", async () => {
    const d = tmp();
    const code = await main(["--out", join(d, "github.json")], { token: "t", fetchImpl: fakeFetch(), now, content });
    expect(code).toBe(0);
    expect(readdirSync(d)).toEqual(["github.json"]);
    GithubSnapshotSchema.parse(JSON.parse(readFileSync(join(d, "github.json"), "utf8")));
  });

  it("writes no file on a 403", async () => {
    const d = tmp();
    const f = fakeFetch((e) => (/\/search\/issues/.test(e.url) ? rateLimited() : undefined));
    const code = await main(["--out", join(d, "github.json")], { token: "t", fetchImpl: f, now, content });
    expect(code).toBe(1);
    expect(readdirSync(d)).toEqual([]);
  });
});
