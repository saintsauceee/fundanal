import { ExternalLink } from "lucide-react";
import { useMemo, useState } from "react";
import * as f from "../lib/format";
import type { Filings } from "../lib/types";

const PAGE = 15;

/** Every filing EDGAR lists, newest first, with links built from the CIK and accession number. */
export function FilingsView({ data }: { data: Filings }) {
  const [cat, setCat] = useState<string>("all");
  const [showAll, setShowAll] = useState(false);
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    data.filings.forEach((x) => (c[x.category] = (c[x.category] ?? 0) + 1));
    return c;
  }, [data.filings]);
  const rows = cat === "all" ? data.filings : data.filings.filter((x) => x.category === cat);
  const visible = showAll ? rows : rows.slice(0, PAGE);
  const links = data.links;

  return (
    <>
      <div className="toolbar" style={{ paddingTop: 12 }}>
        <div className="chips" role="group" aria-label="Filter by type">
          <button className="chip" aria-pressed={cat === "all"} onClick={() => setCat("all")}>
            All <span className="count">{data.filings.length}</span>
          </button>
          {data.categories
            .filter((c) => counts[c.key])
            .map((c) => (
              <button key={c.key} className="chip" aria-pressed={cat === c.key} onClick={() => setCat(c.key)}>
                {c.label} <span className="count">{counts[c.key]}</span>
              </button>
            ))}
        </div>
        <div className="quicklinks">
          {links.company_filings && (
            <a href={links.company_filings} target="_blank" rel="noreferrer noopener">
              All filings on EDGAR <ExternalLink size={12} />
            </a>
          )}
          {links.full_text_search && (
            <a href={links.full_text_search} target="_blank" rel="noreferrer noopener">
              Full-text search <ExternalLink size={12} />
            </a>
          )}
          {links.insider_transactions && (
            <a href={links.insider_transactions} target="_blank" rel="noreferrer noopener">
              Insider transactions <ExternalLink size={12} />
            </a>
          )}
        </div>
      </div>
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Filed</th>
              <th>Form</th>
              <th>What it is</th>
              <th>Period</th>
              <th className="r">Open</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((x) => (
              <tr key={x.accession_number}>
                <td className="num" style={{ whiteSpace: "nowrap" }}>
                  {f.date(x.filing_date)}
                </td>
                <td>
                  <span className={`form-badge ${x.category}`}>{x.form}</span>
                </td>
                <td className="filing-desc">
                  <div>{x.label || x.description || <span className="muted">{x.form}</span>}</div>
                  {x.item_labels.length > 0 && <div className="items">{x.item_labels.join(" · ")}</div>}
                  {x.label && x.description && !sameText(x.description, x.form, x.label) && (
                    <div className="items">{x.description}</div>
                  )}
                </td>
                <td className="num muted" style={{ whiteSpace: "nowrap" }}>
                  {x.report_date ? f.date(x.report_date) : ""}
                </td>
                <td>
                  <div className="links">
                    {x.document_url && (
                      <a
                        className="link-btn primary"
                        href={x.document_url}
                        target="_blank"
                        rel="noreferrer noopener"
                        title="Open the filing document"
                      >
                        Document
                      </a>
                    )}
                    {x.index_url && (
                      <a
                        className="link-btn"
                        href={x.index_url}
                        target="_blank"
                        rel="noreferrer noopener"
                        title={`Filing index · ${x.accession_number}`}
                      >
                        Index
                      </a>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > PAGE && (
        <div className="show-more">
          <button className="btn sm" onClick={() => setShowAll((s) => !s)}>
            {showAll ? "Show fewer" : `Show all ${rows.length}`}
          </button>
        </div>
      )}
    </>
  );
}

function sameText(desc: string, form: string, label: string) {
  const d = desc.toLowerCase().replace(/[^a-z0-9]/g, "");
  return [form, label, `form ${form}`].some((t) => t.toLowerCase().replace(/[^a-z0-9]/g, "") === d);
}
