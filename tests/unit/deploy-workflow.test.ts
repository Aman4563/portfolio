import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const yml = readFileSync(".github/workflows/deploy.yml", "utf8");
const lines = yml.split("\n");

/** The `run: |` script of the step with this name, dedented. */
function stepScript(name: string): string {
  const at = lines.findIndex((l) => l.trim() === `- name: ${name}`);
  expect(at, `step "${name}"`).toBeGreaterThan(-1);
  const run = lines.findIndex((l, i) => i > at && /^\s+run: \|\s*$/.test(l));
  const indent = lines[run].search(/\S/);
  const body: string[] = [];
  for (const l of lines.slice(run + 1)) {
    if (l.trim() !== "" && l.search(/\S/) <= indent) break;
    body.push(l);
  }
  const pad = Math.min(...body.filter((l) => l.trim()).map((l) => l.search(/\S/)));
  return body.map((l) => l.slice(pad)).join("\n");
}

const dirs: string[] = [];
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** Runs the token check as Actions would: bash -e, with the event name and a GITHUB_OUTPUT file. */
function tokenCheck(event: string, token = "") {
  const dir = mkdtempSync(join(tmpdir(), "deploy-"));
  dirs.push(dir);
  const out = join(dir, "output");
  const r = spawnSync("bash", ["-e", "-c", stepScript("Check for VERCEL_TOKEN")], {
    encoding: "utf8",
    env: { PATH: process.env.PATH, GITHUB_EVENT_NAME: event, GITHUB_OUTPUT: out, VERCEL_TOKEN: token },
  });
  let output = "";
  try {
    output = readFileSync(out, "utf8");
  } catch {}
  return { status: r.status, stdout: r.stdout, output };
}

describe("deploy workflow", () => {
  it.each(["schedule", "push", "workflow_dispatch"])("skips a %s run green, with a notice, when the token is missing", (event) => {
    const r = tokenCheck(event);
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/^::notice::.*VERCEL_TOKEN/m);
    expect(r.stdout).not.toContain("::error::");
    expect(r.output).toContain("present=false");
  });

  it("does nothing after the check unless the token is there", () => {
    const steps = lines.filter((l) => /^      - /.test(l)).slice(1);
    expect(steps.length).toBeGreaterThan(8);
    expect(steps.filter((l) => l.trim() !== "- if: steps.token.outputs.present == 'true'")).toEqual([]);
  });

  it("goes ahead on every event when the token is set", () => {
    for (const event of ["schedule", "push", "workflow_dispatch"]) {
      const r = tokenCheck(event, "x");
      expect(r.status).toBe(0);
      expect(r.output).toContain("present=true");
    }
  });

  it("runs the unit tests (copy scan, provenance) on the built output after vercel build and before vercel deploy", () => {
    const build = lines.findIndex((l) => /vercel@[\d.]+ build --prod/.test(l));
    const test = lines.findIndex((l) => /DIST_DIR=\.vercel\/output\/static npm test/.test(l));
    const deploy = lines.findIndex((l) => /vercel@[\d.]+ deploy --prebuilt --prod/.test(l));
    expect(build).toBeGreaterThan(-1);
    expect(test).toBeGreaterThan(build);
    expect(deploy).toBeGreaterThan(test);
  });
});
