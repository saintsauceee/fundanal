import { CheckCircle2, ChevronDown, ChevronUp, Circle, Loader2, MinusCircle, Square, X, XCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { duration } from "../lib/format";
import type { Activity, Config, JobSummary, SectionKey, SectionStatus } from "../lib/types";
import { describe } from "./SectionCard";
import { Panel } from "./Panel";

function useNow(active: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

function StatusIcon({ status }: { status: SectionStatus }) {
  const Icon =
    status === "running"
      ? Loader2
      : status === "done"
        ? CheckCircle2
        : status === "error"
          ? XCircle
          : status === "cancelled"
            ? MinusCircle
            : Circle;
  return (
    <span className={`agent-status ${status}`}>
      <Icon size={15} className={status === "running" ? "spin" : undefined} />
    </span>
  );
}

const KIND_MARK: Record<Activity["kind"], string> = {
  fetch: "↓",
  search: "?",
  note: "·",
  info: "»",
  error: "!",
  tool: "*",
};

interface Props {
  job: JobSummary;
  activity: Partial<Record<SectionKey, Activity[]>>;
  sections: Config["sections"];
  onCancel: () => void;
  onDismiss: () => void;
}

/** Live view of the Claude Code agents working on the current ticker. */
export function RunPanel({ job, activity, sections, onCancel, onDismiss }: Props) {
  const running = job.status === "running";
  const now = useNow(running);
  const [open, setOpen] = useState(false);
  const elapsed = (now - Date.parse(job.created_at)) / 1000;
  const keys = sections.map((s) => s.key).filter((k) => job.sections[k]);
  const log = keys.flatMap((k) => (activity[k] ?? []).map((a) => ({ ...a, section: k }))).sort((a, b) => a.t - b.t);
  const title = Object.fromEntries(sections.map((s) => [s.key, s.title])) as Record<string, string>;
  const failed = keys.filter((k) => job.sections[k]?.status === "error");
  const longest = Math.max(0, ...keys.map((k) => job.sections[k]?.duration_s ?? 0));

  let heading: string;
  if (running) heading = `Researching ${job.ticker}`;
  else if (job.status === "cancelled") heading = "Stopped";
  else if (failed.length) heading = `Finished, ${failed.length} section${failed.length > 1 ? "s" : ""} failed`;
  else heading = `Finished in ${duration(longest)}`;

  const overall: SectionStatus = running
    ? "running"
    : failed.length
      ? "error"
      : job.status === "cancelled"
        ? "cancelled"
        : "done";

  return (
    <Panel
      id="agents"
      className="runpanel"
      busy={running}
      title={heading}
      icon={<StatusIcon status={overall} />}
      subtitle={`${running ? `${duration(elapsed)} · ` : ""}Claude Code ${job.model}${job.effort ? ` · ${job.effort} effort` : ""}`}
      actions={
        <>
          <button className="btn ghost sm" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />} Activity
          </button>
          {running ? (
            <button className="btn sm danger" onClick={onCancel}>
              <Square size={11} fill="currentColor" /> Stop
            </button>
          ) : (
            <button className="btn ghost icon sm" onClick={onDismiss} title="Dismiss" aria-label="Dismiss">
              <X size={15} />
            </button>
          )}
        </>
      }
    >
      <div className="agents">
        {keys.map((k) => {
          const st = job.sections[k]!;
          const acts = activity[k] ?? [];
          const last = acts[acts.length - 1];
          const pages = new Set(
            acts.filter((a) => a.kind === "fetch").map((a) => a.text.replace(/ \(from character \d+\)$/, "")),
          ).size;
          const searches = acts.filter((a) => a.kind === "search").length;
          const secs = st.duration_s ?? (st.status === "running" ? elapsed : null);
          return (
            <div className="agent" key={k}>
              <div className="agent-head">
                <StatusIcon status={st.status} />
                {title[k]}
                <span className="time">{secs !== null ? duration(secs) : ""}</span>
              </div>
              <div className="agent-latest" title={st.error ?? (last ? describe(last) : undefined)}>
                {st.status === "error"
                  ? st.error
                  : st.status === "done"
                    ? "Done"
                    : st.status === "queued"
                      ? "Waiting"
                      : last
                        ? describe(last)
                        : "Starting…"}
              </div>
              <div className="agent-counts">
                {pages} page{pages === 1 ? "" : "s"} · {searches} search{searches === 1 ? "" : "es"}
              </div>
            </div>
          );
        })}
      </div>
      {open && (
        <div className="log" aria-live="off">
          {log.length === 0 && (
            <div className="log-row">
              <span />
              <span />
              <span />
              <span className="x muted">No activity yet.</span>
            </div>
          )}
          {log.map((a, i) => (
            <div className={`log-row ${a.kind}`} key={i}>
              <span className="t">{a.t.toFixed(1)}s</span>
              <span className="s">{title[a.section]}</span>
              <span className="k">{KIND_MARK[a.kind]}</span>
              <span className="x">{describe(a)}</span>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}
