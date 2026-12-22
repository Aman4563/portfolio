import { useEffect, useState } from "react";
import { feedCommits } from "../lib/github.ts";
import { fetchLiveCommits, relativeTime } from "../lib/live.ts";
import { prefersReducedMotion } from "../lib/motion-pref.ts";
import { formatDate } from "../lib/time.ts";
import policy from "../../content/policy.json";
import type { Commit } from "../lib/schema.ts";

interface Props {
  /** Build-snapshot commit shown first (and kept if the live call fails), picked with feedCommits. */
  initial: Commit;
  /** Allowlisted repo names from content/repos.json. */
  repos: string[];
  login: string;
}

// The filter list is bundled into the island's JS, not passed as a prop (props are serialized into the page HTML).
const { bannedWords } = policy;

const head = (c: Commit) => `$ git log -1 → ${c.repo}: ${c.message} · `;

export default function NowLine({ initial, repos, login }: Props) {
  const [commit, setCommit] = useState(initial);
  // Null until mounted: the server HTML (and the first client render) carry the absolute date, which never goes stale.
  const [now, setNow] = useState<number | null>(null);
  const [typed, setTyped] = useState<number | null>(null); // null = show everything

  const when = now === null ? formatDate(commit.date) : relativeTime(commit.date, now);
  const full = head(commit) + when;

  useEffect(() => {
    const t = Date.now();
    setNow(t);
    if (prefersReducedMotion()) return;
    const text = head(initial) + relativeTime(initial.date, t);
    let n = 0;
    setTyped(0);
    const id = setInterval(() => {
      n += 1;
      if (n >= text.length) {
        clearInterval(id);
        setTyped(null);
      } else setTyped(n);
    }, 22);
    return () => clearInterval(id);
  }, [initial]);

  useEffect(() => {
    const ctl = new AbortController();
    fetchLiveCommits(repos, login, bannedWords, ctl.signal).then((live) => {
      // The same rule as the activity feed: no merge commits, nothing that fails the copy filter.
      const newest = feedCommits(live ?? [], bannedWords, 1)[0];
      if (newest && Date.parse(newest.date) > Date.parse(initial.date)) {
        setCommit(newest);
        setNow(Date.now());
      }
    });
    return () => ctl.abort();
  }, [initial, repos, login]);

  const shown = typed === null ? full : full.slice(0, typed);
  return (
    <p className="now-line" data-src="github">
      <span className="sr-only">
        {head(commit)}
        <time dateTime={commit.date}>{when}</time>
      </span>
      <span className="now-full" aria-hidden="true">
        {full}
      </span>
      <span aria-hidden="true">
        {shown}
        {typed !== null && <span className="now-caret" />}
      </span>
    </p>
  );
}
