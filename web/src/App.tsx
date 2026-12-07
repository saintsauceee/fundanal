import { AlertTriangle, BarChart3, Gauge, Landmark, Loader2, Newspaper, RotateCw, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChecksCard } from "./components/Checks";
import { TopBar, type RunSettings } from "./components/Chrome";
import { FilingsView } from "./components/Filings";
import { FinancialsView } from "./components/Financials";
import { Landing } from "./components/Landing";
import { NewsView } from "./components/News";
import { CompanyHero, KpiTiles, MetricsGrid, ProfileCard, RangeCard } from "./components/Overview";
import { RunPanel } from "./components/RunPanel";
import { Panel } from "./components/Panel";
import { SectionCard } from "./components/SectionCard";
import { TabBar, type TabItem } from "./components/Tabs";
import { api } from "./lib/api";
import * as f from "./lib/format";
import type { Config, MetricDef, ReportListItem, SectionKey } from "./lib/types";
import { useResearch } from "./lib/useResearch";

const readTicker = () => new URLSearchParams(window.location.search).get("t")?.toUpperCase() || null;

function useStored<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => localStorage.setItem(key, JSON.stringify(value)), [key, value]);
  return [value, setValue] as const;
}

export default function App() {
  const [config, setConfig] = useState<Config | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);
  const [recent, setRecent] = useState<ReportListItem[]>([]);
  const [ticker, setTicker] = useState<string | null>(readTicker);
  const [settings, setSettings] = useStored<RunSettings | null>("fundanal.settings", null);

  const loadRecent = useCallback(() => {
    api
      .reports()
      .then(setRecent)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    api
      .config()
      .then(setConfig)
      .catch(() => setFatal("Can't reach the fundanal server. Start it with: python -m fundanal serve"));
    loadRecent();
    const onPop = () => setTicker(readTicker());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [loadRecent]);

  useEffect(() => {
    document.title = ticker ? `${ticker} · fundanal` : "fundanal";
  }, [ticker]);

  const run: RunSettings = settings ?? {
    model: config?.defaults.model ?? "sonnet",
    effort: config?.defaults.effort ?? null,
  };

  const go = (t: string | null) => {
    window.history.pushState(null, "", t ? `?t=${encodeURIComponent(t)}` : window.location.pathname);
    setTicker(t);
    window.scrollTo({ top: 0 });
    if (!t) loadRecent();
  };

  return (
    <>
      <TopBar
        config={config}
        settings={run}
        onSettings={setSettings}
        onSearch={go}
        onHome={() => go(null)}
        showSearch={!!ticker}
      />
      <main className="shell">
        {fatal && (
          <div className="alert bad error-banner" role="alert">
            <AlertTriangle size={15} /> {fatal}
          </div>
        )}
        {!ticker ? (
          <Landing recent={recent} onPick={go} />
        ) : (
          config && <Dashboard key={ticker} ticker={ticker} config={config} run={run} onFinished={loadRecent} />
        )}
        <footer className="footer">
          Figures are gathered by AI agents from public web pages and can be wrong or out of date. Check the linked
          source before acting on them. This is not investment advice.
        </footer>
      </main>
    </>
  );
}

type Tab = "overview" | "financials" | "filings" | "news" | "checks";
const TAB_IDS: Tab[] = ["overview", "financials", "filings", "news", "checks"];
const readTab = (): Tab => {
  const t = new URLSearchParams(window.location.search).get("tab") as Tab | null;
  return t && TAB_IDS.includes(t) ? t : "overview";
};

function Dashboard({
  ticker,
  config,
  run,
  onFinished,
}: {
  ticker: string;
  config: Config;
  run: RunSettings;
  onFinished: () => void;
}) {
  const r = useResearch(ticker, run, onFinished);
  const [tab, setTabState] = useState<Tab>(readTab);
  const barRef = useRef<HTMLDivElement>(null);
  const defs = useMemo(
    () => Object.fromEntries(config.metrics.map((m) => [m.key, m])) as Record<string, MetricDef>,
    [config],
  );
  const sections = r.report?.sections ?? {};
  const overview = sections.overview?.data ?? null;
  const anyRunning = r.job?.status === "running";
  const isRunning = (k: SectionKey) => {
    const st = anyRunning ? r.job!.sections[k]?.status : undefined;
    return st === "running" || st === "queued";
  };
  const latest = (k: SectionKey) => r.activity[k]?.[r.activity[k]!.length - 1];
  const cik = overview?.company.cik ?? sections.filings?.data?.cik ?? null;
  const card = (k: SectionKey) => ({ running: isRunning(k), latest: latest(k), onRerun: () => void r.start([k]) });
  const checks = r.report?.checks ?? [];

  const setTab = (t: Tab) => {
    setTabState(t);
    const url = new URL(window.location.href);
    if (t === "overview") url.searchParams.delete("tab");
    else url.searchParams.set("tab", t);
    window.history.replaceState(null, "", url);
    // If the bar is pinned (the reader had scrolled down), bring the new section's top up under it. Measure the
    // panel, not the bar: a pinned bar reports where it is stuck, not where it sits in the page.
    const bar = barRef.current;
    const panel = document.getElementById("dash-panel");
    if (bar && panel) {
      const pinnedAt = parseFloat(getComputedStyle(bar).top) || 0;
      const under = pinnedAt + bar.offsetHeight + 16;
      const panelTop = panel.getBoundingClientRect().top;
      if (panelTop < under) window.scrollTo({ top: panelTop + window.scrollY - under });
    }
  };

  if (r.loading && !r.report) {
    return (
      <div className="placeholder" style={{ alignItems: "center", paddingTop: 80 }}>
        <Loader2 className="spin" />
      </div>
    );
  }

  const problem = (k: SectionKey) => {
    const st = sections[k]?.status;
    return st === "error" ? "Couldn't gather this section" : st === "stale" ? "The last refresh failed" : null;
  };
  const tabs: TabItem<Tab>[] = [
    { id: "overview", label: "Overview", busy: isRunning("overview"), problem: problem("overview") },
    { id: "financials", label: "Financials", busy: isRunning("financials"), problem: problem("financials") },
    {
      id: "filings",
      label: "SEC filings",
      busy: isRunning("filings"),
      problem: problem("filings"),
      count: sections.filings?.data?.filings.length,
    },
    {
      id: "news",
      label: "News",
      busy: isRunning("news"),
      problem: problem("news"),
      count: sections.news?.data?.items.length,
    },
    { id: "checks", label: "Data checks", warnCount: checks.filter((c) => c.status === "warn").length },
  ];

  return (
    <div className="stack dashboard">
      {r.job && (
        <RunPanel
          job={r.job}
          activity={r.activity}
          sections={config.sections}
          onCancel={r.cancel}
          onDismiss={r.dismissJob}
        />
      )}
      {r.error && (
        <div className="alert bad error-banner" role="alert">
          <AlertTriangle size={15} /> {r.error}
        </div>
      )}

      <CompanyHero ticker={ticker} overview={overview} cik={cik} refreshing={isRunning("overview")} />

      <TabBar
        ref={barRef}
        items={tabs}
        value={tab}
        onChange={setTab}
        idPrefix="dash"
        label="Sections"
        end={
          <>
            {r.report?.updated_at && <span className="faint">Updated {f.timeAgo(r.report.updated_at)}</span>}
            <button className="btn primary sm" onClick={() => void r.start()} disabled={anyRunning}>
              {anyRunning ? <Loader2 size={14} className="spin" /> : <RotateCw size={14} />}
              {anyRunning ? "Gathering…" : r.report ? "Refresh all" : "Analyze"}
            </button>
          </>
        }
      />

      <div className="tabpanel stack" role="tabpanel" id="dash-panel" aria-labelledby={`dash-tab-${tab}`} key={tab}>
        {tab === "overview" && (
          <>
            {overview && <KpiTiles overview={overview} defs={defs} refreshing={isRunning("overview")} />}
            <div className="grid-2-1">
              <SectionCard
                id="metrics"
                title="Key metrics"
                icon={<Gauge size={15} />}
                subtitle={overview ? `${config.metrics.length} figures · hover for source and date` : undefined}
                result={sections.overview}
                notes={overview?.notes}
                {...card("overview")}
              >
                {(d) => <MetricsGrid overview={d} defs={config.metrics} groups={config.metric_groups} />}
              </SectionCard>
              {overview && (
                <div className="stack">
                  <RangeCard overview={overview} />
                  <ProfileCard overview={overview} />
                </div>
              )}
            </div>
          </>
        )}

        {tab === "financials" && (
          <SectionCard
            id="financials"
            title="Financials"
            icon={<BarChart3 size={15} />}
            subtitle={financialsSubtitle(sections.financials?.data?.periods)}
            result={sections.financials}
            notes={sections.financials?.data?.notes}
            sources={sections.financials?.data?.source_urls}
            {...card("financials")}
          >
            {(d) => <FinancialsView data={d} />}
          </SectionCard>
        )}

        {tab === "filings" && (
          <SectionCard
            id="filings"
            title="SEC filings"
            icon={<Landmark size={15} />}
            subtitle={
              sections.filings?.data?.cik ? (
                <>
                  {sections.filings.data.company_name} · CIK <span className="mono">{sections.filings.data.cik}</span>
                </>
              ) : undefined
            }
            result={sections.filings}
            notes={sections.filings?.data?.notes}
            {...card("filings")}
          >
            {(d) => <FilingsView data={d} />}
          </SectionCard>
        )}

        {tab === "news" && (
          <SectionCard
            id="news"
            title="News"
            icon={<Newspaper size={15} />}
            subtitle={sections.news?.data ? `Last ${sections.news.data.window_days} days` : undefined}
            result={sections.news}
            notes={sections.news?.data?.notes}
            {...card("news")}
          >
            {(d) => <NewsView data={d} />}
          </SectionCard>
        )}

        {tab === "checks" &&
          (checks.length ? (
            <ChecksCard checks={checks} />
          ) : (
            <Panel title="Data checks" icon={<ShieldCheck size={15} />}>
              <div className="card-body muted">Checks run once the agents have gathered data.</div>
            </Panel>
          ))}
      </div>
    </div>
  );
}

function financialsSubtitle(periods?: { kind: string }[]) {
  if (!periods?.length) return undefined;
  const years = periods.filter((p) => p.kind === "annual").length;
  const ttm = periods.some((p) => p.kind === "ttm");
  return `${years} fiscal year${years === 1 ? "" : "s"}${ttm ? " and trailing twelve months" : ""}`;
}
