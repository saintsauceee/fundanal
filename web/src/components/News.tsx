import { useMemo, useState } from "react";
import * as f from "../lib/format";
import type { News } from "../lib/types";

const CATEGORY_LABELS: Record<string, string> = {
  earnings: "Earnings",
  guidance: "Guidance",
  product: "Product",
  deal: "Deals",
  legal_regulatory: "Legal & regulatory",
  management: "Management",
  analyst: "Analysts",
  capital_return: "Dividends & buybacks",
  market_move: "Market moves",
  other: "Other",
};

export function NewsView({ data }: { data: News }) {
  const [cat, setCat] = useState("all");
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    data.items.forEach((i) => (c[i.category] = (c[i.category] ?? 0) + 1));
    return c;
  }, [data.items]);
  const items = cat === "all" ? data.items : data.items.filter((i) => i.category === cat);
  if (!data.items.length)
    return <div className="card-body muted">No news found in the last {data.window_days} days.</div>;

  return (
    <>
      <div className="toolbar" style={{ paddingTop: 12 }}>
        <div className="chips" role="group" aria-label="Filter by topic">
          <button className="chip" aria-pressed={cat === "all"} onClick={() => setCat("all")}>
            All <span className="count">{data.items.length}</span>
          </button>
          {Object.keys(CATEGORY_LABELS)
            .filter((k) => counts[k])
            .map((k) => (
              <button key={k} className="chip" aria-pressed={cat === k} onClick={() => setCat(k)}>
                {CATEGORY_LABELS[k]} <span className="count">{counts[k]}</span>
              </button>
            ))}
        </div>
      </div>
      <div className="news-list">
        {items.map((i) => (
          <article className="news-item" key={i.url}>
            <div className="news-meta">
              <span className="src">{i.source}</span>
              <span aria-hidden="true">·</span>
              <span>{i.published ? f.date(i.published) : "Undated"}</span>
              <span aria-hidden="true">·</span>
              <span>{CATEGORY_LABELS[i.category] ?? i.category}</span>
              {i.flag === "older" && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="flag">Older than {data.window_days} days</span>
                </>
              )}
            </div>
            <h3>
              <a href={i.url} target="_blank" rel="noreferrer noopener">
                {i.title}
              </a>
            </h3>
            {i.summary && <p>{i.summary}</p>}
          </article>
        ))}
      </div>
    </>
  );
}
