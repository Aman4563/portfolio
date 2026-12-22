// Builds public/galaxy.json: every Lumen lecture, finresearch experiment and architecture section, and the
// README sections of the other allowlisted repos, embedded with a real model and projected to 3D with UMAP.
// Usage: npm run galaxy -- --lumen ../lumen-ai-notes [--out public/galaxy.json]
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { loadPolicy, loadRepos } from "../src/lib/content.ts";
import { isCopySafeWith } from "../src/lib/copy.ts";
import {
  LAYOUT,
  UMAP_PARAMS,
  firstHeading,
  firstParagraph,
  h2Sections,
  humaniseTopic,
  project3dWithRanges,
  stripMarkdown,
} from "../src/lib/galaxy.ts";
import { GalaxySchema, type Galaxy, type GalaxyItem, type GalaxySource } from "../src/lib/schema.ts";

export const MODEL = "Xenova/bge-small-en-v1.5";
export const SEED = 4563;
const DTYPE = "fp32";
const BATCH = 16;
const TEXT_CHARS = 1500;
const API = "https://api.github.com";

interface Draft extends Omit<GalaxyItem, "p"> {
  text: string;
}
type Source = Galaxy["provenance"]["sources"][number];

function resolveToken(): string | undefined {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
  const r = spawnSync("gh", ["auth", "token", "--user", "Aman4563"], { encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() || undefined : undefined;
}

function git(cwd: string, ...args: string[]): string {
  const r = spawnSync("git", ["-C", cwd, ...args], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")} failed in ${cwd}: ${r.stderr.trim()}`);
  return r.stdout.trim();
}

/** Embedding text: the body as plain prose (headings, tables and quotes unmarked), capped. */
function plain(md: string): string {
  return stripMarkdown(md.replace(/^\s{0,3}#{1,6}\s+/gm, "").replace(/^\s*>\s?/gm, "").replace(/\|/g, " "));
}
const embedText = (title: string, body: string) => `${title}\n${plain(body).slice(0, TEXT_CHARS)}`;
const withoutFirstH1 = (md: string) => md.replace(/^#\s+.+$/m, "");

function makeGithub(token: string | undefined) {
  const headers: Record<string, string> = { "X-GitHub-Api-Version": "2022-11-28" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const get = async (path: string, accept = "application/vnd.github+json") => {
    const res = await fetch(`${API}${path}`, { headers: { ...headers, Accept: accept } });
    if (!res.ok) throw new Error(`GET ${path}: ${res.status} ${res.statusText}`);
    return res;
  };
  return {
    json: async <T>(path: string): Promise<T> => (await get(path)).json() as Promise<T>,
    raw: async (repo: string, path: string, sha: string) =>
      (await get(`/repos/${repo}/contents/${path}?ref=${sha}`, "application/vnd.github.raw")).text(),
    headSha: async (repo: string) => {
      const { default_branch } = await (await get(`/repos/${repo}`)).json();
      return ((await (await get(`/repos/${repo}/commits/${default_branch}`)).json()) as { sha: string }).sha;
    },
  };
}
type Github = ReturnType<typeof makeGithub>;

const blob = (repo: string, sha: string, path: string, anchor?: string) =>
  `https://github.com/${repo}/blob/${sha}/${path}${anchor ? `#${anchor}` : ""}`;

function listMarkdown(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? listMarkdown(p) : e.name.endsWith(".md") ? [p] : [];
  });
}

/** Every Markdown file under notes/: the 23 parts' lectures and indexes plus the roadmap, navigator and audits. */
async function lumenItems(dir: string, gh: Github, repo: string): Promise<{ source: Source; drafts: Draft[] }> {
  const sha = git(dir, "rev-parse", "HEAD");
  if (git(dir, "status", "--porcelain", "--", "notes") !== "")
    throw new Error(`${dir}/notes has uncommitted changes; the blob URLs would not match`);
  await gh.json(`/repos/${repo}/commits/${sha}`); // the pinned commit must exist on GitHub
  const files = listMarkdown(join(dir, "notes"))
    .map((f) => relative(dir, f).split(sep).join("/"))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const drafts = files.map((path) => {
    const md = readFileSync(join(dir, path), "utf8");
    const title = firstHeading(md);
    if (!title) throw new Error(`${path} has no # heading`);
    const part = path.match(/^notes\/(part-[^/]+)\//)?.[1];
    return {
      id: `lumen/${path.replace(/^notes\//, "").replace(/\.md$/, "")}`,
      title,
      source: "lumen" as const,
      topic: part ? humaniseTopic(part) : "Guides",
      url: blob(repo, sha, path),
      text: embedText(title, withoutFirstH1(md)),
    };
  });
  return { source: { name: "lumen", repo, sha }, drafts };
}

/** finresearch at main: each experiment's PREREG.md and each H2 section of docs/ARCHITECTURE.md. */
async function finresearchItems(gh: Github, repo: string): Promise<{ source: Source; drafts: Draft[] }> {
  const sha = await gh.headSha(repo);
  const tree = await gh.json<{ tree: { path: string }[]; truncated: boolean }>(
    `/repos/${repo}/git/trees/${sha}?recursive=1`,
  );
  if (tree.truncated) throw new Error(`${repo} tree is truncated`);
  const preregs = tree.tree
    .map((t) => t.path)
    .filter((p) => /^evals\/experiments\/[^/]+\/PREREG\.md$/.test(p))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const drafts: Draft[] = [];
  for (const path of preregs) {
    const md = await gh.raw(repo, path, sha);
    const title = firstHeading(md);
    if (!title) throw new Error(`${repo}/${path} has no # heading`);
    drafts.push({
      id: `finresearch/experiments/${path.split("/")[2]}`,
      title,
      source: "finresearch",
      topic: "Pre-registered experiments",
      url: blob(repo, sha, path),
      text: `${title}\n${firstParagraph(md)}`,
    });
  }
  const arch = "docs/ARCHITECTURE.md";
  for (const s of h2Sections(await gh.raw(repo, arch, sha)))
    drafts.push({
      id: `finresearch/architecture#${s.slug}`,
      title: s.heading,
      source: "finresearch",
      topic: "Architecture",
      url: blob(repo, sha, arch, s.slug),
      text: embedText(s.heading, s.body),
    });
  return { source: { name: "finresearch", repo, sha }, drafts };
}

/** Each H2 section of a repo's README at its default branch. */
async function readmeItems(gh: Github, repo: string, title: string): Promise<{ source: Source; drafts: Draft[] }> {
  const sha = await gh.headSha(repo);
  const { path } = await gh.json<{ path: string }>(`/repos/${repo}/readme?ref=${sha}`);
  const name = repo.split("/")[1];
  const drafts = h2Sections(await gh.raw(repo, path, sha)).map((s) => ({
    id: `${name}/readme#${s.slug}`,
    title: `${title}: ${s.heading}`,
    source: "project" as const,
    topic: title,
    url: blob(repo, sha, path, s.slug),
    text: embedText(s.heading, s.body), // the repo name stays out of the text so sections embed by content
  }));
  return { source: { name: "project", repo, sha }, drafts };
}

export async function embed(texts: string[]): Promise<{ vectors: number[][]; version: string }> {
  const tf = await import("@huggingface/transformers");
  const extractor = await tf.pipeline("feature-extraction", MODEL, { dtype: DTYPE });
  const vectors: number[][] = [];
  for (let i = 0; i < texts.length; i += BATCH) {
    const out = await extractor(texts.slice(i, i + BATCH), { pooling: "mean", normalize: true });
    vectors.push(...(out.tolist() as number[][]));
  }
  return { vectors, version: tf.env.version };
}

/** One item per line: compact, and diffs stay readable. */
function serialise(g: Galaxy): string {
  const items = g.items.map((i) => JSON.stringify(i)).join(",\n");
  return `{"provenance":${JSON.stringify(g.provenance)},\n"items":[\n${items}\n]}\n`;
}

/** Keeps the previous generatedAt when nothing else changed, so a re-run at the same SHAs is byte-identical. */
function keepTimestamp(next: Galaxy, out: string): Galaxy {
  if (!existsSync(out)) return next;
  const prev = GalaxySchema.safeParse(JSON.parse(readFileSync(out, "utf8")));
  if (!prev.success) return next;
  const strip = (g: Galaxy) => serialise({ ...g, provenance: { ...g.provenance, generatedAt: "" } });
  return strip(prev.data) === strip(next)
    ? { ...next, provenance: { ...next.provenance, generatedAt: prev.data.provenance.generatedAt } }
    : next;
}

/** Reads every source at its pinned SHA and applies the copy rule. */
export async function collect(lumenDir: string) {
  const policy = loadPolicy();
  const repos = loadRepos();
  const full = (name: string) => `${policy.login}/${name}`;
  const gh = makeGithub(resolveToken());

  const parts = [
    await lumenItems(resolve(lumenDir), gh, full("lumen-ai-notes")),
    await finresearchItems(gh, full("finresearch")),
  ];
  for (const r of repos.filter((r) => r.name !== "lumen-ai-notes" && r.name !== "finresearch"))
    parts.push(await readmeItems(gh, full(r.name), r.title));

  // Copy rule: an item whose title, topic or url names a banned brand never reaches the page.
  const counts = { lumen: 0, finresearch: 0, project: 0 } satisfies Record<GalaxySource, number>;
  const excluded = { ...counts };
  const kept: Draft[] = [];
  for (const d of parts.flatMap((p) => p.drafts)) {
    if ([d.title, d.topic, d.url].every((t) => isCopySafeWith(t, policy.bannedWords))) {
      kept.push(d);
      counts[d.source] += 1;
    } else excluded[d.source] += 1;
  }
  return { sources: parts.map((x) => x.source), kept, counts, excluded };
}

export async function main(argv: string[]): Promise<number> {
  const arg = (flag: string) => {
    const i = argv.indexOf(flag);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const lumenDir = arg("--lumen");
  const out = resolve(arg("--out") ?? "public/galaxy.json");
  const tmp = `${out}.${process.pid}.tmp`;
  try {
    if (!lumenDir) throw new Error("missing --lumen <path to the lumen-ai-notes clone>");
    const { sources, kept, counts, excluded } = await collect(lumenDir);
    const { vectors, version } = await embed(kept.map((d) => d.text));
    const { points: p, ranges } = project3dWithRanges(vectors, SEED);
    const galaxy: Galaxy = GalaxySchema.parse({
      provenance: {
        model: MODEL,
        library: `@huggingface/transformers@${version}`,
        embedding: { dtype: DTYPE, pooling: "mean", normalize: true },
        umap: { ...UMAP_PARAMS, seed: SEED },
        layout: { method: LAYOUT, preScaleRanges: ranges },
        sources,
        counts,
        excluded,
        generatedAt: new Date().toISOString(),
      },
      items: kept.map(({ text: _text, ...d }, i) => ({ ...d, p: p[i] })),
    });
    writeFileSync(tmp, serialise(keepTimestamp(galaxy, out)));
    renameSync(tmp, out);
    console.log(
      `wrote ${out}: ${galaxy.items.length} items (lumen ${counts.lumen}, finresearch ${counts.finresearch}, project ${counts.project}); ` +
        `excluded by the copy rule: lumen ${excluded.lumen}, finresearch ${excluded.finresearch}, project ${excluded.project}`,
    );
    return 0;
  } catch (e) {
    rmSync(tmp, { force: true });
    console.error(`build-galaxy failed: ${e instanceof Error ? e.message : String(e)}`);
    return 1;
  }
}

if (import.meta.main) process.exit(await main(process.argv.slice(2)));
