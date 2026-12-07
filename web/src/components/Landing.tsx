import { History, Info } from "lucide-react";
import * as f from "../lib/format";
import type { ReportListItem } from "../lib/types";
import { SearchBox } from "./Chrome";
import { Delta } from "./Overview";
import { Panel } from "./Panel";

const EXAMPLES = ["NVDA", "AAPL", "MSFT", "BRK.B", "COST", "KO"];

export function Landing({ recent, onPick }: { recent: ReportListItem[]; onPick: (t: string) => void }) {
  return (
    <div className="landing">
      <Panel className="landing-hero">
        <h1>Research a company</h1>
        <p className="lede">
          Enter a ticker. Claude Code agents read SEC EDGAR, financial sites and the news, then link every figure back
          to the page it came from.
        </p>
        <SearchBox onSubmit={onPick} large autoFocus />
        <div className="examples">
          <span>Try</span>
          {EXAMPLES.map((t) => (
            <button key={t} onClick={() => onPick(t)}>
              {t}
            </button>
          ))}
        </div>
      </Panel>

      {recent.length > 0 && (
        <section className="landing-section">
          <Panel title="Recent" icon={<History size={15} />}>
            <ul className="recent-list">
              {recent.map((r) => (
                <li key={r.ticker}>
                  <button className="recent-row" onClick={() => onPick(r.ticker)}>
                    <span className="tk">{r.ticker}</span>
                    <span className="nm">{r.name ?? ""}</span>
                    <span className="px">{r.price != null ? f.money(r.price, r.currency ?? "USD", false) : ""}</span>
                    <span className="chg">
                      <Delta value={r.change_pct} />
                    </span>
                    <span className="ts">{f.timeAgo(r.updated_at)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Panel>
        </section>
      )}

      <section className="landing-section">
        <Panel title="How it works" icon={<Info size={15} />}>
          <dl className="how">
            <div>
              <dt>Agents, not APIs</dt>
              <dd>
                Each section runs <code>claude -p</code> on your Claude Code login, with web search and web fetch only:
                no shell, no file access.
              </dd>
            </div>
            <div>
              <dt>Filings as EDGAR lists them</dt>
              <dd>
                Nothing is picked for you. Links are built from CIK and accession numbers, never typed by the model.
              </dd>
            </div>
            <div>
              <dt>Sourced and cross-checked</dt>
              <dd>
                Every metric shows its source and date. Figures are checked against each other, such as P/E against
                price ÷ EPS.
              </dd>
            </div>
          </dl>
        </Panel>
      </section>
    </div>
  );
}
