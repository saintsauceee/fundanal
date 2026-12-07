import { Activity, Building2, ExternalLink } from "lucide-react";
import { Fragment, useState, type ReactNode } from "react";
import * as f from "../lib/format";
import type { MetricDef, Overview } from "../lib/types";
import { Panel } from "./Panel";

export function Delta({ value, suffix = "%" }: { value: number | null | undefined; suffix?: string }) {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  return (
    <span className={`delta ${value > 0 ? "up" : value < 0 ? "down" : ""}`}>
      {value > 0 ? "+" : ""}
      {value.toFixed(2)}
      {suffix}
    </span>
  );
}

// ------------------------------------------------------------------ company window

export function CompanyHero({
  ticker,
  overview,
  cik,
  refreshing,
}: {
  ticker: string;
  overview: Overview | null;
  cik: string | null;
  refreshing: boolean;
}) {
  const c = overview?.company;
  const q = overview?.quote;
  const meta = [c?.exchange, c?.sector, c?.industry].filter(Boolean) as string[];
  return (
    <Panel className={refreshing && overview ? "refreshing" : undefined}>
      <div className="card-content hero">
        <div className="hero-top">
          <div style={{ minWidth: 0 }}>
            <h1>{c?.name ?? ticker}</h1>
            <div className="hero-meta">
              <span className="ticker">{ticker}</span>
              {meta.map((m) => (
                <Fragment key={m}>
                  <span className="sep" aria-hidden="true">
                    ·
                  </span>
                  <span>{m}</span>
                </Fragment>
              ))}
            </div>
          </div>
          {q && q.price !== null && (
            <div className="hero-price">
              <div className="price">
                {f.money(q.price, q.currency, false)}
                {q.currency !== "USD" && <span className="ccy">{q.currency}</span>}
              </div>
              <div className="sub">
                {q.change !== null && q.change_pct !== null ? (
                  <span className={`delta ${q.change > 0 ? "up" : q.change < 0 ? "down" : ""}`}>
                    {q.change > 0 ? "+" : ""}
                    {q.change.toFixed(2)} ({q.change_pct > 0 ? "+" : ""}
                    {q.change_pct.toFixed(2)}%)
                  </span>
                ) : (
                  <Delta value={q.change_pct} />
                )}
                {q.as_of && (
                  <span className="faint" title={q.source_url ?? undefined}>
                    {q.as_of}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
        {c?.description && <p className="hero-desc">{c.description}</p>}
        {(c?.website || c?.investor_relations_url || cik) && (
          <div className="hero-links">
            {c?.website && (
              <a href={c.website} target="_blank" rel="noreferrer noopener">
                {f.hostOf(c.website)}
              </a>
            )}
            {c?.investor_relations_url && (
              <a href={c.investor_relations_url} target="_blank" rel="noreferrer noopener">
                Investor relations
              </a>
            )}
            {cik && (
              <a
                href={`https://www.sec.gov/edgar/browse/?CIK=${Number(cik)}`}
                target="_blank"
                rel="noreferrer noopener"
              >
                SEC EDGAR
              </a>
            )}
          </div>
        )}
      </div>
    </Panel>
  );
}

// ------------------------------------------------------------------ KPI tiles

interface TileSpec {
  key: string;
  foot?: (m: Overview["metrics"], ccy: string) => ReactNode;
}

const TILES: TileSpec[] = [
  {
    key: "market_cap",
    foot: (m, c) => (m.enterprise_value?.value ? `EV ${f.money(m.enterprise_value.value, c, true)}` : null),
  },
  { key: "pe_ttm", foot: (m) => (m.ps_ttm?.value ? `P/S ${f.ratio(m.ps_ttm.value)}` : null) },
  { key: "pe_forward", foot: (m) => (m.peg?.value ? `PEG ${f.ratio(m.peg.value)}` : null) },
  { key: "eps_ttm", foot: (m) => growth(m.eps_growth?.value) },
  { key: "revenue_ttm", foot: (m) => growth(m.revenue_growth?.value) },
  {
    key: "net_margin",
    foot: (m) => (m.gross_margin?.value != null ? `Gross ${f.percent(m.gross_margin.value)}` : null),
  },
  { key: "fcf_ttm", foot: (m) => (m.p_fcf?.value ? `P/FCF ${f.ratio(m.p_fcf.value)}` : null) },
  {
    key: "dividend_yield",
    foot: (m, c) => (m.dividend_per_share?.value ? `${f.money(m.dividend_per_share.value, c, false)} / share` : null),
  },
];

function growth(v: number | null | undefined) {
  if (v === null || v === undefined) return null;
  return (
    <>
      <Delta value={v} /> <span>YoY</span>
    </>
  );
}

export function KpiTiles({
  overview,
  defs,
  refreshing,
}: {
  overview: Overview;
  defs: Record<string, MetricDef>;
  refreshing: boolean;
}) {
  const ccy = overview.quote.currency;
  return (
    <Panel className={refreshing ? "refreshing" : undefined}>
      <div className="card-content tiles">
        {TILES.map(({ key, foot }) => {
          const def = defs[key];
          const mv = overview.metrics[key];
          const footer = foot?.(overview.metrics, ccy);
          return (
            <div className="tile" key={key} title={def?.definition}>
              <div className="tile-label">{def?.label ?? key}</div>
              <div className="tile-value">{def ? f.metric(def, mv, ccy) : f.DASH}</div>
              <div className="tile-foot">{footer ?? (mv?.as_of ? `as of ${f.date(mv.as_of)}` : " ")}</div>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

// ------------------------------------------------------------------ all metrics

export function MetricsGrid({ overview, defs, groups }: { overview: Overview; defs: MetricDef[]; groups: string[] }) {
  const [tip, setTip] = useState<string | null>(null);
  const ccy = overview.quote.currency;
  return (
    <div className="card-body">
      <div className="metric-groups">
        {groups.map((g) => (
          <div className="metric-group" key={g}>
            <h3>{g}</h3>
            {defs
              .filter((d) => d.group === g)
              .map((d) => {
                const mv = overview.metrics[d.key];
                const shown = f.metric(d, mv, ccy);
                const empty = shown === f.DASH;
                return (
                  <div
                    className="metric-row"
                    key={d.key}
                    tabIndex={0}
                    onPointerEnter={() => setTip(d.key)}
                    onPointerLeave={() => setTip(null)}
                    onFocus={() => setTip(d.key)}
                    onBlur={() => setTip(null)}
                  >
                    <span className="label">{d.label}</span>
                    {mv?.derived && (
                      <span className="calc" title="Computed by fundanal from other figures">
                        calc
                      </span>
                    )}
                    <span className={`value${empty ? " empty" : ""}`}>{shown}</span>
                    {mv?.source_url ? (
                      <a
                        className="src"
                        href={mv.source_url}
                        target="_blank"
                        rel="noreferrer noopener"
                        aria-label={`Source for ${d.label}: ${f.hostOf(mv.source_url)}`}
                      >
                        <ExternalLink size={12} />
                      </a>
                    ) : (
                      <span className="src" />
                    )}
                    {tip === d.key && (
                      <div className="tip" role="tooltip">
                        <div className="tip-title">{d.label}</div>
                        <div className="tip-note" style={{ marginTop: 0 }}>
                          {d.definition}.
                        </div>
                        {!empty && (
                          <>
                            {mv?.display && (
                              <div className="tip-row">
                                <strong>{mv.display}</strong>
                                <span className="muted">as shown on the source</span>
                              </div>
                            )}
                            <div className="tip-note">
                              {mv?.source_url ? f.hostOf(mv.source_url) : "No source"}
                              {mv?.as_of ? ` · as of ${f.date(mv.as_of)}` : ""}
                            </div>
                            {mv?.note && <div className="tip-note">{mv.note}</div>}
                          </>
                        )}
                        {empty && <div className="tip-note">Not found on the sources the agent read.</div>}
                      </div>
                    )}
                  </div>
                );
              })}
          </div>
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ 52-week range

export function RangeCard({ overview }: { overview: Overview }) {
  const m = overview.metrics;
  const price = overview.quote.price;
  const lo = m.low_52w?.value;
  const hi = m.high_52w?.value;
  const ccy = overview.quote.currency;
  const target = m.analyst_target?.value;
  const ok = price != null && lo != null && hi != null && hi > lo;
  const pos = (v: number) =>
    `${Math.min(100, Math.max(0, ((v - (lo as number)) / ((hi as number) - (lo as number))) * 100))}%`;
  return (
    <Panel
      title="52-week range"
      icon={<Activity size={15} />}
      actions={
        m.change_52w?.value != null ? (
          <span className="card-sub">
            <Delta value={m.change_52w.value} /> 1y
          </span>
        ) : undefined
      }
    >
      <div className="card-body">
        {ok ? (
          <div className="range">
            <div
              className="range-track"
              role="img"
              aria-label={`Price ${price} within a 52-week range of ${lo} to ${hi}`}
            >
              <div className="range-fill" style={{ width: pos(price) }} />
              {target != null && target >= lo && target <= hi && (
                <div
                  className="range-target"
                  style={{ left: pos(target) }}
                  title={`Analyst target ${f.money(target, ccy, false)}`}
                />
              )}
              <div className="range-marker" style={{ left: pos(price) }} />
              <div className="range-marker-label num" style={{ left: pos(price) }}>
                {f.money(price, ccy, false)}
              </div>
            </div>
            <div className="range-ends">
              <span>
                Low<strong>{f.money(lo, ccy, false)}</strong>
              </span>
              <span style={{ textAlign: "center" }}>
                From high<strong>{f.percent(((price - hi) / hi) * 100, true)}</strong>
              </span>
              <span style={{ textAlign: "right" }}>
                High<strong>{f.money(hi, ccy, false)}</strong>
              </span>
            </div>
          </div>
        ) : (
          <span className="muted">The 52-week range wasn't found.</span>
        )}
        {(target != null || m.analyst_consensus?.text || m.next_earnings_date?.text) && (
          <dl className="facts" style={{ marginTop: 16 }}>
            {target != null && (
              <>
                <dt>Analyst target</dt>
                <dd className="num">
                  {f.money(target, ccy, false)}{" "}
                  {price ? <span className="muted">({f.percent(((target - price) / price) * 100, true)})</span> : null}
                </dd>
              </>
            )}
            {m.analyst_consensus?.text && (
              <>
                <dt>Consensus</dt>
                <dd>
                  {m.analyst_consensus.text}
                  {m.analyst_count?.value ? <span className="muted"> · {m.analyst_count.value} analysts</span> : null}
                </dd>
              </>
            )}
            {m.next_earnings_date?.text && (
              <>
                <dt>Next earnings</dt>
                <dd>{f.date(m.next_earnings_date.text)}</dd>
              </>
            )}
          </dl>
        )}
      </div>
    </Panel>
  );
}

// ------------------------------------------------------------------ profile facts

export function ProfileCard({ overview }: { overview: Overview }) {
  const c = overview.company;
  const rows: [string, ReactNode][] = [
    ["CEO", c.ceo],
    ["Employees", c.employees != null ? f.integer(c.employees) : null],
    ["Headquarters", c.headquarters],
    ["Founded", c.founded],
    ["IPO", c.ipo_date ? f.date(c.ipo_date) : null],
    ["Fiscal year end", c.fiscal_year_end],
    ["Country", c.country],
    ["SEC CIK", c.cik ? <span className="mono">{c.cik}</span> : null],
  ];
  const shown = rows.filter(([, v]) => v);
  if (!shown.length) return null;
  return (
    <Panel title="Profile" icon={<Building2 size={15} />}>
      <div className="card-body">
        <dl className="facts">
          {shown.map(([k, v]) => (
            <FactRow key={k} k={k} v={v} />
          ))}
        </dl>
      </div>
    </Panel>
  );
}

function FactRow({ k, v }: { k: string; v: ReactNode }) {
  return (
    <>
      <dt>{k}</dt>
      <dd title={typeof v === "string" ? v : undefined}>{v}</dd>
    </>
  );
}
