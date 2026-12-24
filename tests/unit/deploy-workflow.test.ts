import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

const NAMES = ["VERCEL_TOKEN", "VERCEL_ORG_ID", "VERCEL_PROJECT_ID"];
const EVENTS = ["schedule", "push", "workflow_dispatch"];
/** Runs the check as Actions would: bash -e, with the event name and files for the output and the summary. */
function check(event: string, set: string[]) {
  const dir = mkdtempSync(join(tmpdir(), "deploy-"));
  dirs.push(dir);
  const file = (name: string) => join(dir, name);
  for (const f of ["output", "summary"]) writeFileSync(file(f), "");
  const r = spawnSync("bash", ["-e", "-c", stepScript("Check for the Vercel secrets")], {
    encoding: "utf8",
    env: { PATH: process.env.PATH, GITHUB_EVENT_NAME: event, GITHUB_OUTPUT: file("output"), GITHUB_STEP_SUMMARY: file("summary"), ...Object.fromEntries(NAMES.map((n) => [n, set.includes(n) ? "a-secret-value" : ""])) },
  });
  return { status: r.status, stdout: r.stdout, output: readFileSync(file("output"), "utf8"), summary: readFileSync(file("summary"), "utf8") };
}

describe("deploy workflow", () => {
  const missing = [NAMES, ...NAMES.map((n) => [n]), ["VERCEL_TOKEN", "VERCEL_PROJECT_ID"]];
  it.each(EVENTS.flatMap((e) => missing.map((m) => [e, m] as const)))("skips a %s run green and names what is missing: %j", (event, names) => {
    const r = check(event, NAMES.filter((n) => !names.includes(n)));
    expect(r.status).toBe(0);
    expect(r.output).toBe("present=false\n");
    expect(r.stdout).toMatch(/^::notice /m);
    expect(r.stdout).not.toContain("::error::");
    for (const said of [r.stdout, r.summary]) {
      expect(NAMES.filter((n) => said.includes(n))).toEqual(names);
      expect(said).toContain("Not deployed");
      expect(said).not.toContain("a-secret-value");
    }
  });

  it("does nothing after the check unless all three are there", () => {
    const steps = lines.filter((l) => /^      - /.test(l)).slice(1);
    expect(steps.length).toBeGreaterThan(8);
    expect(steps.filter((l) => l.trim() !== "- if: steps.secrets.outputs.present == 'true'")).toEqual([]);
    expect(yml).toMatch(/^        id: secrets$/m);
  });

  it("goes ahead on every event when all three are set", () => {
    for (const event of EVENTS) expect(check(event, NAMES)).toEqual({ status: 0, stdout: "", output: "present=true\n", summary: "" });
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
