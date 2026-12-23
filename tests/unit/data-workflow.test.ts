import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addDays, recentFrom } from "../../src/lib/snapshot.ts";
import { sample } from "./sample.ts";

const yml = readFileSync(".github/workflows/data.yml", "utf8").replace(/#.*$/gm, "");

describe("data workflow", () => {
  it("runs daily, on main and by hand", () => {
    expect(yml).toMatch(/schedule:\s+- cron: "\d+ \d+ \* \* \*"/);
    expect(yml).toMatch(/push:\s+branches: \[main\]/);
    expect(yml).toContain("workflow_dispatch:");
    expect(yml).not.toContain("pull_request");
  });
  const [, read, publish] = yml.split(/^ {2}(?:read|publish):$/m);
  it("installs packages only where nothing can be written, and writes only where nothing is installed", () => {
    expect(yml).toMatch(/^permissions:\s+contents: read$/m);
    expect(read).toContain("npm ci");
    expect(read).not.toContain(": write");
    expect(publish.match(/: write/g)).toHaveLength(1);
    expect(publish).toContain("contents: write");
    expect(publish).not.toMatch(/\bnp[mx]\b/);
  });
  it("uses no secret but the built-in token, and no checkout keeps it", () => {
    expect(new Set([...yml.matchAll(/secrets\.(\w+)/g)].map((m) => m[1]))).toEqual(new Set(["GITHUB_TOKEN"]));
    expect(yml.match(/persist-credentials: false/g)).toHaveLength(yml.match(/actions\/checkout@/g)!.length);
  });
  it("publishes only after the data was read, and checked again", () => {
    expect(publish).toMatch(/needs: read/);
    expect(publish.indexOf("scripts/check-data.ts")).toBeGreaterThan(publish.indexOf("download-artifact"));
    expect(publish.indexOf("scripts/publish-data.sh")).toBeGreaterThan(publish.indexOf("scripts/check-data.ts"));
    expect(publish.indexOf("--fresh"), "a part too old fails the run once the rest is out").toBeGreaterThan(publish.indexOf("scripts/publish-data.sh"));
  });
});

it("every action in every workflow is pinned to a commit", () => {
  for (const f of readdirSync(".github/workflows")) {
    const uses = [...readFileSync(join(".github/workflows", f), "utf8").matchAll(/uses: (\S+)/g)].map((m) => m[1]);
    expect(uses.length, f).toBeGreaterThan(0);
    for (const u of uses) expect(u, f).toMatch(/@[0-9a-f]{40}$/);
  }
});

describe("check-data.ts", () => {
  const check = (text: string, ...flags: string[]) => {
    const dir = mkdtempSync(join(tmpdir(), "check-"));
    writeFileSync(join(dir, "x.json"), text);
    const r = spawnSync(process.execPath, ["scripts/check-data.ts", join(dir, "x.json"), ...flags]);
    rmSync(dir, { recursive: true });
    return r.status;
  };
  it("accepts a good file and refuses anything else", () => {
    expect(check(JSON.stringify(sample()))).toBe(0);
    expect(check("{}")).toBe(1);
    expect(check("not json")).toBe(1);
  });
  it("fails with --fresh only when a part is more than a week old", () => {
    const now = new Date().toISOString();
    const s = sample(now);
    const day = now.slice(0, 10);
    s.act.recent = { ...s.act.recent, from: recentFrom(day), n: Array(1).fill(0) as number[], total: 0 };
    while (addDays(s.act.recent.from, s.act.recent.n.length - 1) < day) s.act.recent.n.push(0);
    expect(check(JSON.stringify(s), "--fresh")).toBe(0);
    s.read.release = new Date(Date.now() - 8 * 86_400_000).toISOString();
    expect(check(JSON.stringify(s))).toBe(0);
    expect(check(JSON.stringify(s), "--fresh")).toBe(1);
  });
  it("needs nothing installed", () => {
    for (const f of ["scripts/check-data.ts", "src/lib/snapshot.ts"])
      for (const m of readFileSync(f, "utf8").matchAll(/from "([^"]+)"/g)) expect(m[1]).toMatch(/^(node:|\.)/);
  });
});

describe("publish-data.sh", () => {
  let dir = "";
  const work = () => join(dir, "work");
  const git = (...a: string[]) => {
    // Nothing from this machine's git settings may take part.
    const r = spawnSync("git", a, { cwd: work(), encoding: "utf8", env: { PATH: process.env.PATH, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null" } });
    if (r.status !== 0) throw new Error(r.stderr);
    return r.stdout.trim();
  };
  const publish = () =>
    spawnSync("bash", [resolve("scripts/publish-data.sh")], { cwd: work(), encoding: "utf8", env: { PATH: process.env.PATH, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null" } });
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "publish-"));
    mkdirSync(join(work(), "data"), { recursive: true });
    git("init", "-q", "-b", "main");
    git("init", "-q", "--bare", join(dir, "remote.git"));
    git("remote", "add", "origin", join(dir, "remote.git"));
    writeFileSync(join(work(), "site.txt"), "site");
    git("add", "site.txt");
    git("-c", "user.name=x", "-c", "user.email=x@example.com", "commit", "-qm", "site");
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("fails without a data file and makes no branch", () => {
    expect(publish().status).not.toBe(0);
    expect(git("ls-remote", "origin")).toBe("");
  });
  it("publishes one file in one commit by the owner, twice in a row, and touches nothing else", () => {
    for (const text of ['{"a":1}\n', '{"a":2}\n']) {
      writeFileSync(join(work(), "data/github.json"), text);
      const r = publish();
      expect(r.stderr).toBe("");
      expect(r.status).toBe(0);
      git("fetch", "-q", "origin", "+data:refs/remotes/origin/data");
      expect(git("ls-tree", "-r", "--name-only", "origin/data")).toBe("github.json");
      expect(git("show", "origin/data:github.json")).toBe(text.trim());
      expect(git("rev-list", "--count", "origin/data")).toBe("1");
      const me = "Aman4563 <amanyadavmhow2@gmail.com>";
      expect(git("log", "-1", "--format=%an <%ae>|%cn <%ce>", "origin/data")).toBe(`${me}|${me}`);
    }
    expect(git("ls-remote", "origin").split("\n")).toHaveLength(1);
    expect(git("branch", "--show-current")).toBe("main");
    expect(git("status", "--short")).toBe("?? data/");
  });
});
