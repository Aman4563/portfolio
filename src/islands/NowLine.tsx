import { useEffect, useState } from "react";
import { fetchLiveCommits, relativeTime } from "../lib/live.ts";
import { prefersReducedMotion } from "../lib/motion-pref.ts";
import type { Commit, Policy } from "../lib/schema.ts";

interface Props {
  /** Build-snapshot commit shown first (and kept if the live call fails). */
  initial: Commit;
  /** Allowlisted repo names from content/repos.json. */
  repos: string[];
  login: string;
  /** Reversed so the island props never put the banned words into the page HTML. */
  bannedWordsReversed: string[];
  /** Build time, so server and first client render agree on the relative time. */
  builtAt: number;
}

const line = (c: Commit, now: number) => `$ git log -1 → ${c.repo}: ${c.message} · ${relativeTime(c.date, now)}`;

export default function NowLine({ initial, repos, login, bannedWordsReversed, builtAt }: Props) {
  const [commit, setCommit] = useState(initial);
  const [now, setNow] = useState(builtAt);
  const [typed, setTyped] = useState<number | null>(null); // null = show everything

  const full = line(commit, now);

  useEffect(() => {
    const t = Date.now();
    setNow(t);
    if (prefersReducedMotion()) return;
    const text = line(initial, t);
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
    const bannedWords = bannedWordsReversed.map((w) => [...w].reverse().join(""));
    const policy: Policy = { source: "", login: "Aman4563", neverShow: [], excludeOwners: [], bannedWords };
    fetchLiveCommits(repos, login, policy, ctl.signal).then((live) => {
      const newest = live?.[0];
      if (newest && Date.parse(newest.date) > Date.parse(initial.date)) {
        setCommit(newest);
        setNow(Date.now());
      }
    });
    return () => ctl.abort();
  }, [initial, repos, login, bannedWordsReversed]);

  const shown = typed === null ? full : full.slice(0, typed);
  return (
    <p className="now-line" data-src="github">
      <span className="sr-only">{full}</span>
      <span aria-hidden="true">
        {shown}
        {typed !== null && <span className="now-caret" />}
      </span>
    </p>
  );
}
