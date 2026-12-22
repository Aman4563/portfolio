# Portfolio

Portfolio of Aman Yadav, AI Research Engineer: real projects, real data. Live at
**https://aman-yadav-ai.vercel.app**.

A static site built with Astro, React islands and Tailwind, with self-hosted fonts. Projects are shown as runs. Every number traces back to a source file. A daily rebuild keeps the GitHub figures
current.

## How data flows

- **Curated content** lives in `content/`:
  - `resume.json`: roles, dates, headline and metrics
  - `repos.json`: the only repos the site shows
  - `skills.json`
  - `policy.json`: repos never shown, and words the copy may not contain
- **GitHub data.** `npm run data` reads the GitHub API for the repos in `content/repos.json` and writes
  `data/github.json`, which holds commits (the activity heatmap and feed come from them), languages, releases, CI
  status, merged PRs and external PRs.
  The file is generated, so it is gitignored. The build fails without it.
- **Build.** `astro build` renders everything from those two sources into static HTML in `dist/`. The footer shows the
  snapshot's date ("Data refreshed").
- **In the browser,** the "now" line and the commit feed ask `api.github.com` for newer commits. If that call fails or
  is rate-limited, the snapshot rows from the build stay in place.
- **Deploy.** `.github/workflows/deploy.yml` runs on every push to `main`, daily at 07:00 IST and on demand. It runs
  `npm ci`, refreshes the data, builds with the Vercel CLI, runs the unit tests on the built pages, deploys the
  prebuilt output to production and then runs the smoke test against the live URL. It never commits. It needs the repo
  secrets `VERCEL_TOKEN`, `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID`. Without the token, push and manual runs write a
  notice and skip the deploy, and the daily scheduled run fails, so GitHub emails the owner.
- **Keeping the daily run alive.** GitHub disables scheduled workflows in public repos after 60 days without repo
  activity. If that happens, re-enable the Deploy workflow on the repo's Actions tab.
- **`public/galaxy.json`** is the embedding map in the Knowledge map block below Runs. It is rebuilt by hand with
  `npm run galaxy` (see below) and committed.

## Commands

Requires Node 26 (see `.nvmrc`).

```sh
npm ci
GITHUB_TOKEN=... npm run data   # refresh data/github.json (a token raises the API rate limit)
npm run dev       # local dev server
npm run build     # static build into dist/
npm run verify    # check + build + unit tests (some read dist/) + e2e
npm run lhci      # Lighthouse mobile, 3 runs, median run asserted (local gate)
npm run linkcheck # every link in dist/, external ones included
npm run og        # rebuild, then screenshot /og into public/og.png
npm run galaxy -- --lumen ../lumen-ai-notes   # rebuild public/galaxy.json

# Smoke test against the deployed site (not part of npm run e2e)
SITE_URL=https://aman-yadav-ai.vercel.app npx playwright test tests/e2e/smoke.spec.ts
```

`npm run galaxy` embeds every Lumen lecture, finresearch experiment and architecture section, and the README
sections of the other listed repos (model `Xenova/bge-small-en-v1.5`), projects them to 3D with seeded UMAP and
writes `public/galaxy.json`. Re-running it at the same commits gives the same file.

## License

MIT
