import type { Config, JobEvent, JobSummary, Report, ReportListItem, SectionKey } from "./types";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `${res.status} ${res.statusText}`);
  return body as T;
}

const post = <T>(path: string, body: unknown) =>
  request<T>(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export const api = {
  config: () => request<Config>("/api/config"),
  reports: () => request<{ reports: ReportListItem[] }>("/api/reports").then((r) => r.reports),
  report: (ticker: string) =>
    request<{ report: Report | null; job: JobSummary | null }>(`/api/report/${encodeURIComponent(ticker)}`),
  run: (ticker: string, opts: { sections?: SectionKey[]; model?: string; effort?: string | null }) =>
    post<JobSummary>("/api/run", { ticker, ...opts }),
  cancel: (jobId: string) => post<JobSummary>(`/api/jobs/${jobId}/cancel`, {}),

  /** Streams a job's events (replayed from the start, then live). Returns a function that stops listening. */
  subscribe(jobId: string, onEvent: (e: JobEvent) => void, onEnd: () => void): () => void {
    const source = new EventSource(`/api/jobs/${jobId}/events`);
    source.onmessage = (msg) => onEvent(JSON.parse(msg.data) as JobEvent);
    source.addEventListener("end", () => {
      source.close();
      onEnd();
    });
    source.onerror = () => {
      // The browser reconnects by itself and resumes from the last event id; give up only if the server is gone.
      if (source.readyState === EventSource.CLOSED) onEnd();
    };
    return () => source.close();
  },
};
