import { AlertTriangle, Bot, Loader2, Play, RotateCw } from "lucide-react";
import type { ReactNode } from "react";
import { date, duration, hostOf, timeAgo } from "../lib/format";
import type { Activity, SectionResult } from "../lib/types";
import { Panel } from "./Panel";

interface Props<T> {
  id: string;
  title: string;
  icon?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  result?: SectionResult<T>;
  running: boolean;
  latest?: Activity;
  onRerun: () => void;
  notes?: string | null;
  sources?: string[];
  children: (data: T) => ReactNode;
}

/**
 * A dashboard window filled by one Claude Code agent. Handles every state: gathering for the first time,
 * refreshing (old data stays visible, dimmed), failed, failed-but-showing-older-data, and done. The footer says
 * how the data was gathered and lists the pages the agent read.
 */
export function SectionCard<T>(props: Props<T>) {
  const { id, title, icon, subtitle, actions, result, running, latest, onRerun, notes, sources, children } = props;
  const data = result?.data ?? null;
  return (
    <Panel
      id={id}
      title={title}
      icon={icon}
      subtitle={subtitle}
      busy={running}
      className={running && data ? "refreshing" : undefined}
      actions={
        <>
          {actions}
          <button
            className="btn ghost icon sm"
            onClick={onRerun}
            disabled={running}
            title={running ? "Claude Code is gathering this section" : `Refresh ${title.toLowerCase()} only`}
            aria-label={`Refresh ${title}`}
          >
            {running ? <Loader2 size={15} className="spin" /> : <RotateCw size={15} />}
          </button>
        </>
      }
    >
      {result?.status === "stale" && !running && (
        <div className="alert" role="status">
          <AlertTriangle size={15} />
          <div>
            The last refresh failed ({result.error}). Showing data gathered {date(result.meta.finished_at.slice(0, 10))}
            .
          </div>
        </div>
      )}

      {data ? (
        <div className="card-content">{children(data)}</div>
      ) : running ? (
        <Gathering latest={latest} />
      ) : result?.status === "error" ? (
        <div className="alert bad" role="alert" style={{ marginBottom: 16 }}>
          <AlertTriangle size={15} />
          <div style={{ flex: 1 }}>
            <strong>Couldn't gather this section.</strong> <span className="muted">{result.error}</span>
          </div>
          <button className="btn sm" onClick={onRerun}>
            Retry
          </button>
        </div>
      ) : (
        <div className="placeholder">
          <span className="muted">Not gathered yet.</span>
          <div>
            <button className="btn sm" onClick={onRerun}>
              <Play size={13} /> Gather {title.toLowerCase()}
            </button>
          </div>
        </div>
      )}

      {result?.meta && data && <Provenance result={result} notes={notes} sources={sources} />}
    </Panel>
  );
}

function Gathering({ latest }: { latest?: Activity }) {
  return (
    <div className="placeholder" aria-live="polite">
      <div className="line" style={{ width: "62%" }} />
      <div className="line" style={{ width: "88%" }} />
      <div className="line" style={{ width: "74%" }} />
      <div className="status">
        <Loader2 size={14} className="spin" style={{ flex: "none" }} />
        <span>{latest ? describe(latest) : "Starting a Claude Code agent…"}</span>
      </div>
    </div>
  );
}

export function describe(a: Activity): string {
  switch (a.kind) {
    case "fetch":
      return `Reading ${a.text}`;
    case "search":
      return `Searching “${a.text}”`;
    case "error":
      return `Problem: ${a.text}`;
    default:
      return a.text;
  }
}

function Provenance<T>({
  result,
  notes,
  sources,
}: {
  result: SectionResult<T>;
  notes?: string | null;
  sources?: string[];
}) {
  const m = result.meta;
  const fetched = [...new Set([...(m.fetched ?? []), ...(sources ?? [])])];
  return (
    <details className="provenance">
      <summary>
        <Bot size={13} />
        <span>Gathered by Claude Code{m.model ? ` (${m.model.replace(/^claude-/, "")})` : ""}</span>
        <span className="dot">·</span>
        <span>{timeAgo(m.finished_at)}</span>
        <span className="dot">·</span>
        <span>{duration(m.duration_s)}</span>
        <span className="dot">·</span>
        <span>
          {fetched.length} page{fetched.length === 1 ? "" : "s"} read
          {m.searches?.length ? `, ${m.searches.length} search${m.searches.length === 1 ? "" : "es"}` : ""}
        </span>
        {notes && (
          <>
            <span className="dot">·</span>
            <span>agent notes</span>
          </>
        )}
      </summary>
      {notes && <p style={{ margin: "10px 0 0", lineHeight: 1.5 }}>{notes}</p>}
      <ul>
        {fetched.map((u) => (
          <li key={u}>
            <span className="faint">page</span>
            <a href={u} target="_blank" rel="noreferrer noopener" title={u}>
              {hostOf(u)}
              {safePath(u)}
            </a>
          </li>
        ))}
        {(m.searches ?? []).map((q, i) => (
          <li key={`q${i}`}>
            <span className="faint">search</span>
            <span className="q">{q}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

function safePath(u: string): string {
  try {
    const url = new URL(u);
    return url.pathname === "/" ? "" : url.pathname + url.search;
  } catch {
    return "";
  }
}
