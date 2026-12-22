import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const yml = readFileSync(".github/workflows/data.yml", "utf8").replace(/#.*$/gm, "");

describe("data workflow", () => {
  it("runs daily, on main and by hand", () => {
    expect(yml).toMatch(/schedule:\s+- cron: "\d+ \d+ \* \* \*"/);
    expect(yml).toMatch(/push:\s+branches: \[main\]/);
    expect(yml).toContain("workflow_dispatch:");
    expect(yml).not.toContain("pull_request");
  });
  it("may write only in its one job, and uses no secret but the built-in token", () => {
    expect(yml).toMatch(/^permissions:\s+contents: read$/m);
    expect(yml.match(/contents: write/g)).toHaveLength(1);
    expect(yml.match(/: write/g)).toHaveLength(1);
    expect([...yml.matchAll(/secrets\.(\w+)/g)].map((m) => m[1])).toEqual(["GITHUB_TOKEN"]);
  });
  it("publishes only after the data was read", () => {
    expect(yml.indexOf("npm run data")).toBeGreaterThan(yml.indexOf("npm ci"));
    expect(yml.indexOf("scripts/publish-data.sh")).toBeGreaterThan(yml.indexOf("npm run data"));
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
