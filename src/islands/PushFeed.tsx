import { useEffect, useState } from "react";
import { truncate, isCopySafeWith } from "../lib/copy.ts";
import { fetchLiveCommits, relativeTime } from "../lib/live.ts";
import type { Commit } from "../lib/schema.ts";

const ROWS = 8;

interface Props {
  /** Build-snapshot commits, already copy-filtered, newest first. */
  initial: Commit[];
  repos: string[];
  login: string;
  builtAt: number;
  bannedWords: string[];
}

/** Snapshot plus live commits, de-duplicated, copy-safe, newest first. */
function merge(a: Commit[], b: Commit[], bannedWords: string[]): Commit[] {
  const seen = new Map<string, Commit>();
  for (const c of [...a, ...b]) if (c.message && isCopySafeWith(c.message, bannedWords)) seen.set(c.sha, c);
  return [...seen.values()].sort((x, y) => Date.parse(y.date) - Date.parse(x.date)).slice(0, ROWS);
}

export default function PushFeed({ initial, repos, login, builtAt, bannedWords }: Props) {
  const [commits, setCommits] = useState(initial);
  const [now, setNow] = useState(builtAt);

  useEffect(() => {
    setNow(Date.now());
    const ctl = new AbortController();
    fetchLiveCommits(repos, login, bannedWords, ctl.signal).then((live) => {
      if (!live) return;
      setCommits(merge(initial, live, bannedWords));
      setNow(Date.now());
    });
    return () => ctl.abort();
  }, [initial, repos, login, bannedWords]);

  return (
    <>
      <ul className="feed" aria-live="off">
        {commits.map((c) => (
          <li key={c.sha} className="feed-row">
            <a href={c.url} target="_blank" rel="noopener noreferrer">
              <span className="feed-repo">{c.repo}</span>
              <span className="feed-msg">{truncate(c.message ?? "", 72)}</span>
              <time className="feed-time" dateTime={c.date}>
                {relativeTime(c.date, now)}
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
