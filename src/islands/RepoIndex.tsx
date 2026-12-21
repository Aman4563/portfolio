import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { fmt, STATUS_LABEL, type RepoRow } from "../lib/runs.ts";

interface Tab {
  id: string;
  label: string;
  test: (r: RepoRow) => boolean;
}

export default function RepoIndex({ rows }: { rows: RepoRow[] }) {
  const topics = [...new Map(rows.map((r) => [r.topic, r.topicLabel]))];
  const tabs: Tab[] = [
    { id: "all", label: "All", test: () => true },
    ...topics.map(([topic, label]) => ({ id: `topic-${topic}`, label, test: (r: RepoRow) => r.topic === topic })),
    { id: "live", label: "Live", test: (r) => r.live },
    { id: "github", label: "GitHub only", test: (r) => !r.live },
  ];
  const [active, setActive] = useState(0);
  // The server HTML lists every row; the tabs only do something once hydrated, so until then they stay hidden
  // (global.css) and the table is a plain table rather than a tab panel.
  const [wired, setWired] = useState(false);
  useEffect(() => setWired(true), []);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const shown = rows.filter(tabs[active].test);

  const go = (i: number) => {
    const n = (i + tabs.length) % tabs.length;
    setActive(n);
    refs.current[n]?.focus();
  };
  const onKey = (e: KeyboardEvent, i: number) => {
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    go(next);
  };

  return (
    <div className="repo-index" data-wired={wired ? "" : undefined}>
      <div className="repo-bar">
        <div className="repo-tabs" role="tablist" aria-label="Filter repositories">
          {tabs.map((t, i) => (
            <button
              key={t.id}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`repo-tab-${t.id}`}
              aria-selected={i === active}
              aria-controls="repo-panel"
              tabIndex={i === active ? 0 : -1}
              onClick={() => setActive(i)}
              onKeyDown={(e) => onKey(e, i)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <p className="repo-count" data-repo-count aria-live="polite" data-src="repos">
          {shown.length} of {rows.length} repositories
        </p>
      </div>
      <div
        className="repo-scroll"
        id="repo-panel"
        role={wired ? "tabpanel" : undefined}
        aria-labelledby={wired ? `repo-tab-${tabs[active].id}` : undefined}
      >
        <table className="repo-table">
          <thead>
            <tr>
              <th scope="col">Repository</th>
              <th scope="col">Topic</th>
              <th scope="col">Status</th>
              <th scope="col" className="num">Commits</th>
              <th scope="col" className="num">Merged PRs</th>
              <th scope="col">Release</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name} hidden={!tabs[active].test(r)} data-src="repos">
                <th scope="row">
                  <a href={r.codeUrl} target="_blank" rel="noopener noreferrer">
                    {r.title}
                  </a>
                </th>
                <td>{r.topicLabel}</td>
                <td>{STATUS_LABEL[r.status]}</td>
                <td className="num" data-src="github">{r.commits === undefined ? "" : fmt(r.commits)}</td>
                <td className="num" data-src="github">{r.prs === undefined ? "" : fmt(r.prs)}</td>
                <td data-src="github">{r.release ?? ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
