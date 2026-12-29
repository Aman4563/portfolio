# Portfolio

Portfolio of Aman Yadav, AI Research Engineer: seven projects you can try in the page, and GitHub numbers that keep
themselves up to date. Live at **https://aman-yadav-ai.vercel.app**.

A static site built with Astro and TypeScript, without a UI framework. All text is in the HTML and reads without
JavaScript. Scripts add the opening scene (plain WebGL), the charts and the demos. The font is self-hosted.

## Layout

| Path | What it holds |
| --- | --- |
| `content/` | Everything written by hand: resume, projects, skills, fixes, and what the page leaves out |
| `src/components/` | One Astro file per section |
| `src/styles/` | One stylesheet per section; colours and fonts are in `base.css` |
| `src/scripts/` | One script per section; `live.ts` keeps the GitHub numbers fresh |
| `src/demos/` | The seven demos. Each is its own file, with its own styles, fetched when its tab is opened |
| `src/lib/` | Code shared by the build, the browser and the tests |

Numbers in the demos and in the opening scene that are simulated say so on the page.

## How the GitHub numbers stay fresh

Each layer replaces the one before only when its answer is valid, believable and newer. If it is not, the page keeps what
it has and says nothing. Each part of the file carries the date it was read. The page
states the date of its oldest number, and the chart its own.

1. **Build.** `npm run data` reads the GitHub API into `data/github.json` (not committed). The build puts it in the HTML.
2. **Daily.** `.github/workflows/data.yml` runs the same script every morning and publishes the file on the `data` branch,
   which holds that one file in one commit. The page fetches it. No deploy and no secret is needed. A part GitHub does
   not answer for keeps its last good value and shows as a warning on the run; a run that could read nothing fails, and
   so does one with a part older than seven days, after it has published the rest.
3. **Per visit.** Once per browser session the page asks the GitHub API for stars and newly merged fixes.

`src/lib/snapshot.ts` defines the file and refuses anything that does not fit, and any number that fell to zero or dropped sharply.
If a number really fell that far, delete the `data` branch and deploy again: the deployed page also compares each new
file with the numbers it was built with. Titles from other repositories are shown as text, never as HTML.

GitHub stops scheduled workflows in a public repository after 60 days without activity. If that happens, enable them
again on the Actions tab.

## Deploy

`.github/workflows/deploy.yml` runs on every push to `main`, daily and on demand. It refreshes the data, builds with the
Vercel CLI, tests the built pages, deploys them and runs a smoke test on the live site. It needs the secrets
`VERCEL_TOKEN`, `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID`. While any of them is missing it deploys nothing, stays green,
and names the missing ones on the run's summary page.

The content security policy lives in `src/lib/csp.ts` (in every page) and `vercel.json` (as a header). A test keeps them
equal.

## Commands

Requires Node 26 (see `.nvmrc`).

```sh
npm ci
GITHUB_TOKEN=... npm run data   # write data/github.json
npm run dev         # local server
npm run build       # static build into dist/
npx playwright install chromium webkit firefox   # once, for the browser tests
npm run verify      # types, build, unit tests (some read dist/) and browser tests
npm run lhci        # Lighthouse, mobile, median of three runs
npm run linkcheck   # every link in dist/, external ones included
npm run og          # draw the share card and the home screen icon again

# Smoke test against a deployed site
SITE_URL=https://aman-yadav-ai.vercel.app npx playwright test tests/e2e/smoke.spec.ts --project=chromium
```

## License

The code is under the MIT licence. The exam answers and grades in `src/demos/ans/ans-data.js` are by Filighera et al.
(2022), [Short Answer Feedback](https://aclanthology.org/2022.acl-long.587), under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The file says what was taken and how.
The invented messages in `src/demos/sms/sms-data.js` are from [verbatim-sms](https://github.com/Aman4563/verbatim-sms),
under the same CC BY 4.0.
