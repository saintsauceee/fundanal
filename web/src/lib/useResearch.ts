import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import type { Activity, JobSummary, Report, SectionKey } from "./types";

export interface RunOptions {
  model?: string;
  effort?: string | null;
}

/**
 * Everything the dashboard knows about one ticker: the stored report, the agent run in progress (if any) and the
 * live activity of each agent. Starting a run streams events from the server and reloads the report as each
 * section lands.
 */
export function useResearch(ticker: string | null, runOptions: RunOptions, onRunFinished: () => void) {
  const [report, setReport] = useState<Report | null>(null);
  const [job, setJob] = useState<JobSummary | null>(null);
  const [activity, setActivity] = useState<Partial<Record<SectionKey, Activity[]>>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tickerRef = useRef(ticker);
  tickerRef.current = ticker;
  const finishedRef = useRef(onRunFinished);
  finishedRef.current = onRunFinished;

  const reload = useCallback(async () => {
    const t = tickerRef.current;
    if (!t) return;
    const res = await api.report(t);
    if (tickerRef.current === t) setReport(res.report);
  }, []);

  const start = useCallback(
    async (sections?: SectionKey[]) => {
      const t = tickerRef.current;
      if (!t) return;
      setError(null);
      try {
        const summary = await api.run(t, { sections, model: runOptions.model, effort: runOptions.effort });
        if (tickerRef.current === t) setJob(summary);
      } catch (e) {
        setError((e as Error).message);
      }
    },
    [runOptions.model, runOptions.effort],
  );

  const cancel = useCallback(async () => {
    if (job) await api.cancel(job.id).catch(() => undefined);
  }, [job]);

  // Load the stored report when the ticker changes; research it straight away if there's nothing yet.
  useEffect(() => {
    setReport(null);
    setJob(null);
    setActivity({});
    setError(null);
    if (!ticker) return;
    let alive = true;
    setLoading(true);
    api
      .report(ticker)
      .then((res) => {
        if (!alive) return;
        setReport(res.report);
        setJob(res.job);
        if (!res.report && !res.job) void start();
      })
      .catch((e) => alive && setError((e as Error).message))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticker]);

  // Follow a running job.
  const jobId = job?.status === "running" ? job.id : null;
  useEffect(() => {
    if (!jobId) return;
    setActivity({});
    return api.subscribe(
      jobId,
      (e) => {
        if (e.type === "job") setJob(e.job);
        else if (e.type === "section")
          setJob((j) => (j && j.id === jobId ? { ...j, sections: { ...j.sections, [e.section]: e.state } } : j));
        else if (e.type === "activity")
          setActivity((a) => ({
            ...a,
            [e.section]: [...(a[e.section] ?? []), { kind: e.kind, text: e.text, t: e.t }],
          }));
        else if (e.type === "report") void reload();
      },
      () => {
        void reload();
        finishedRef.current();
      },
    );
  }, [jobId, reload]);

  return { report, job, activity, loading, error, start, cancel, dismissJob: () => setJob(null) };
}
