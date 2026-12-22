import { useEffect, useState } from "react";
import { truncate } from "../lib/copy.ts";
import { feedCommits } from "../lib/github.ts";
import { fetchLiveCommits } from "../lib/live.ts";
import { applyRelativeTimes } from "../lib/relative-times.ts";
import { formatDate } from "../lib/time.ts";
import policy from "../../content/policy.json";
import type { Commit } from "../lib/schema.ts";

const ROWS = 8;

interface Props {
  /** Build-snapshot commits, already copy-filtered, newest first. */
  initial: Commit[];
  repos: string[];
  login: string;
}

// The filter list is bundled into the island's JS (as in NowLine), not passed as a prop: props are serialized into the
// page HTML, and the HTML must not carry the banned words themselves.
const { bannedWords } = policy;

/** Snapshot plus live commits, de-duplicated, filtered, newest first. */
function merge(a: Commit[], b: Commit[]): Commit[] {
  const seen = new Map<string, Commit>();
  for (const c of [...a, ...b]) seen.set(c.sha, c);
  return feedCommits([...seen.values()], bannedWords, ROWS);
}

export default function PushFeed({ initial, repos, login }: Props) {
  const [commits, setCommits] = useState(initial);

  useEffect(() => {
    const ctl = new AbortController();
    fetchLiveCommits(repos, login, bannedWords, ctl.signal).then((live) => {
      if (!live) return;
      setCommits(merge(initial, live));
    });
    return () => ctl.abort();
  }, [initial, repos, login]);

  // Rows render absolute dates (same as the server HTML); switch to relative once mounted and after each change.
  useEffect(() => {
    applyRelativeTimes(document);
  }, [commits]);

  return (
    <>
      <ul className="feed" aria-live="off">
        {commits.map((c) => (
          <li key={c.sha} className="feed-row">
            <a href={c.url} target="_blank" rel="noopener noreferrer">
              <span className="feed-repo">{c.repo}</span>
              <span className="feed-msg">{truncate(c.message ?? "", 72)}</span>
              <time className="feed-time" dateTime={c.date} data-relative suppressHydrationWarning>
                {formatDate(c.date)}
              </time>
            </a>
          </li>
        ))}
      </ul>
      <style>{css}</style>
    </>
  );
}

const css = `
.feed { list-style: none; margin: 0; padding: 0; border: 1px solid var(--line); border-radius: 12px; background: var(--panel); overflow: hidden; }
.feed-row { border-top: 1px solid var(--line); }
.feed-row:first-child { border-top: 0; }
.feed-row a { display: grid; grid-template-columns: 9.5rem minmax(0, 1fr) auto; align-items: center; gap: 12px; height: 44px; padding: 0 14px; color: var(--text); text-decoration: none; }
.feed-row a:hover, .feed-row a:focus-visible { background: var(--panel2); }
.feed-repo { font: 400 12px var(--mono); color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.feed-msg { font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.feed-time { font: 400 12px var(--mono); color: var(--muted); white-space: nowrap; }
@media (max-width: 600px) {
  .feed-row a { grid-template-columns: minmax(0, 1fr) auto; grid-template-rows: 1fr 1fr; gap: 0 12px; height: 56px; padding: 6px 14px; }
  .feed-repo { grid-column: 1; grid-row: 2; }
  .feed-msg { grid-column: 1 / -1; grid-row: 1; align-self: end; }
  .feed-time { grid-column: 2; grid-row: 2; }
}
`;
