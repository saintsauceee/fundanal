import { useState } from "react";
import * as f from "../lib/format";
import type { Financials, Period } from "../lib/types";
import { ColumnChart } from "./charts/ColumnChart";
import { LineChart } from "./charts/LineChart";

type Row =
  | { kind: "money"; key: keyof Period; label: string; sub?: false }
  | { kind: "pct"; key: keyof Period; label: string; sub: true }
  | { kind: "eps"; key: keyof Period; label: string; sub?: false }
  | { kind: "shares"; key: keyof Period; label: string; sub?: false };

const ROWS: Row[] = [
  { kind: "money", key: "revenue", label: "Revenue" },
  { kind: "pct", key: "revenue_growth", label: "Growth", sub: true },
  { kind: "money", key: "gross_profit", label: "Gross profit" },
  { kind: "pct", key: "gross_margin", label: "Gross margin", sub: true },
  { kind: "money", key: "operating_income", label: "Operating income" },
  { kind: "pct", key: "operating_margin", label: "Operating margin", sub: true },
  { kind: "money", key: "net_income", label: "Net income" },
  { kind: "pct", key: "net_margin", label: "Net margin", sub: true },
  { kind: "eps", key: "eps_diluted", label: "EPS (diluted)" },
  { kind: "pct", key: "eps_growth", label: "Growth", sub: true },
  { kind: "money", key: "operating_cash_flow", label: "Operating cash flow" },
  { kind: "money", key: "capex", label: "Capital expenditure" },
  { kind: "money", key: "free_cash_flow", label: "Free cash flow" },
  { kind: "pct", key: "fcf_margin", label: "FCF margin", sub: true },
  { kind: "money", key: "cash_and_investments", label: "Cash & investments" },
  { kind: "money", key: "total_debt", label: "Total debt" },
  { kind: "money", key: "shareholders_equity", label: "Shareholders' equity" },
  { kind: "shares", key: "shares_diluted", label: "Diluted shares" },
];

export function FinancialsView({ data }: { data: Financials }) {
  const [view, setView] = useState<"charts" | "table">("charts");
  const ccy = data.currency;
  const periods = data.periods;
  if (!periods.length) return <div className="card-body muted">No financial statements were found.</div>;
  const cats = periods.map((p) => (p.kind === "ttm" ? "TTM" : p.label.replace(/^FY\s?/, "FY")));
  const moneyAxis = (v: number) => f.money(v, ccy, true).replace(/\.0+(?=[A-Z])/, "");
  const fmtMoney = (v: number | null) => f.money(v, ccy, true);
  const fmtPct = (v: number | null) => f.percent(v);
  // Margins on near-zero revenue (e.g. -8,000%) would flatten every other year, so they stay in the table only.
  const LIMIT = 150;
  const clip = (v: number | null) => (v !== null && Math.abs(v) > LIMIT ? null : v);
  const offChart = periods
    .filter((p) => [p.gross_margin, p.operating_margin, p.net_margin].some((v) => v !== null && Math.abs(v) > LIMIT))
    .map((p) => cats[periods.indexOf(p)]);

  return (
    <>
      <div className="toolbar" style={{ paddingTop: 12 }}>
        <span className="card-sub">
          {ccy}
          {data.fiscal_year_end ? ` · fiscal year ends ${data.fiscal_year_end}` : ""}
        </span>
        <div className="seg" role="group" aria-label="View">
          <button aria-pressed={view === "charts"} onClick={() => setView("charts")}>
            Charts
          </button>
          <button aria-pressed={view === "table"} onClick={() => setView("table")}>
            Table
          </button>
        </div>
      </div>
      {view === "charts" && (
        <div className="card-body" style={{ paddingTop: 4 }}>
          <div className="charts">
            <ColumnChart
              title="Revenue and net income"
              categories={cats}
              series={[
                { key: "rev", label: "Revenue", color: "var(--series-1)", values: periods.map((p) => p.revenue) },
                { key: "ni", label: "Net income", color: "var(--series-2)", values: periods.map((p) => p.net_income) },
              ]}
              format={fmtMoney}
              axisFormat={moneyAxis}
            />
            <LineChart
              title="Margins"
              categories={cats}
              series={[
                {
                  key: "gm",
                  label: "Gross margin",
                  short: "gross",
                  color: "var(--series-1)",
                  values: periods.map((p) => clip(p.gross_margin)),
                },
                {
                  key: "om",
                  label: "Operating margin",
                  short: "operating",
                  color: "var(--series-3)",
                  values: periods.map((p) => clip(p.operating_margin)),
                },
                {
                  key: "nm",
                  label: "Net margin",
                  short: "net",
                  color: "var(--series-2)",
                  values: periods.map((p) => clip(p.net_margin)),
                },
              ]}
              format={fmtPct}
              axisFormat={(v) => `${v}%`}
            />
          </div>
          {offChart.length > 0 && (
            <p className="faint" style={{ margin: "10px 0 0", fontSize: 12 }}>
              Margins beyond ±{LIMIT}% ({offChart.join(", ")}) are left off the chart. Revenue was too small for them to
              mean much. They're in the table.
            </p>
          )}
        </div>
      )}
      {view === "table" && (
        <div className="table-wrap" style={{ paddingBottom: 6 }}>
          <table className="data">
            <thead>
              <tr>
                <th />
                {periods.map((p, i) => (
                  <th key={i} className="r" title={p.period_end ? `Period ending ${f.date(p.period_end)}` : undefined}>
                    {cats[i]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROWS.map((row) => {
                const vals = periods.map((p) => p[row.key] as number | null);
                if (vals.every((v) => v === null)) return null;
                return (
                  <tr key={`${row.key}`} className={row.sub ? "sub" : undefined}>
                    <td className="rowhead">{row.label}</td>
                    {vals.map((v, i) => (
                      <td key={i} className="r">
                        {row.kind === "money"
                          ? f.money(v, ccy, true)
                          : row.kind === "pct"
                            ? f.percent(v, row.key.endsWith("growth"))
                            : row.kind === "eps"
                              ? f.money(v, ccy, false)
                              : f.compactNumber(v)}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
