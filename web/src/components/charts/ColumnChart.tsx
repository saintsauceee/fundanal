import { useState } from "react";
import { niceTicks } from "../../lib/format";
import { isNum, useWidth, type Series } from "./useWidth";

const M = { top: 22, right: 8, bottom: 26, left: 54 };
const GAP = 2; // surface gap between adjacent bars
const MAX_BAR = 24;

/** Column with a 4px rounded data end and a square baseline end (positive values grow up, negative down). */
function barPath(x: number, w: number, base: number, end: number): string {
  const h = Math.abs(base - end);
  if (h < 0.5) return "";
  const r = Math.min(4, w / 2, h);
  const dir = end < base ? 1 : -1; // 1 = bar grows upward
  return [
    `M${x},${base}`,
    `V${end + dir * r}`,
    `Q${x},${end} ${x + r},${end}`,
    `H${x + w - r}`,
    `Q${x + w},${end} ${x + w},${end + dir * r}`,
    `V${base}Z`,
  ].join(" ");
}

interface Props {
  title: string;
  categories: string[];
  series: Series[];
  format: (v: number | null) => string;
  axisFormat: (v: number) => string;
  height?: number;
}

/** Grouped columns on one value axis, with a legend, a label on the latest column and a per-group hover readout. */
export function ColumnChart({ title, categories, series, format, axisFormat, height = 230 }: Props) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const values = series.flatMap((s) => s.values).filter(isNum);
  const innerW = Math.max(0, width - M.left - M.right);
  const innerH = height - M.top - M.bottom;
  const ticks = niceTicks(Math.min(0, ...values), Math.max(0, ...values), 4);
  const lo = ticks[0];
  const hi = ticks[ticks.length - 1];
  const y = (v: number) => M.top + innerH - ((v - lo) / (hi - lo || 1)) * innerH;
  const band = categories.length ? innerW / categories.length : 0;
  const n = series.length;
  const barW = Math.max(4, Math.min(MAX_BAR, (band * 0.7 - GAP * (n - 1)) / n));
  const groupW = barW * n + GAP * (n - 1);
  const base = y(0);
  const last = categories.length - 1;

  return (
    <figure className="chart" style={{ margin: 0 }}>
      <div className="chart-title">{title}</div>
      <div className="legend" aria-hidden="true">
        {series.map((s) => (
          <span key={s.key}>
            <i className="sw" style={{ background: s.color }} />
            {s.label}
          </span>
        ))}
      </div>
      <div ref={ref} style={{ position: "relative" }}>
        {width > 0 && (
          <svg width={width} height={height} role="img" aria-label={`${title}, by period`}>
            <g className="grid">
              {ticks.map((t) => (
                <g key={t} className="tick">
                  {t !== 0 && <line x1={M.left} x2={width - M.right} y1={y(t)} y2={y(t)} />}
                  <text x={M.left - 8} y={y(t)} dy="0.32em" textAnchor="end">
                    {axisFormat(t)}
                  </text>
                </g>
              ))}
            </g>
            {hover !== null && (
              <rect className="band-hover" x={M.left + band * hover} y={M.top} width={band} height={innerH} rx={6} />
            )}
            {categories.map((cat, i) => {
              const gx = M.left + band * i + (band - groupW) / 2;
              return (
                <g key={cat}>
                  {series.map((s, si) => {
                    const v = s.values[i];
                    if (!isNum(v)) return null;
                    const x = gx + si * (barW + GAP);
                    return (
                      <path
                        key={s.key}
                        d={barPath(x, barW, base, y(v))}
                        fill={s.color}
                        opacity={hover === null || hover === i ? 1 : 0.45}
                      />
                    );
                  })}
                  {i === last && isNum(series[0]?.values[i]) && (
                    <text
                      className="label-strong"
                      x={gx + barW / 2}
                      y={y(Math.max(0, series[0].values[i] as number)) - 6}
                      textAnchor="middle"
                    >
                      {axisFormat(series[0].values[i] as number)}
                    </text>
                  )}
                  <text x={M.left + band * (i + 0.5)} y={height - 6} textAnchor="middle">
                    {cat}
                  </text>
                  <rect
                    className="hit"
                    x={M.left + band * i}
                    y={M.top}
                    width={band}
                    height={innerH}
                    tabIndex={0}
                    aria-label={`${cat}: ${series.map((s) => `${s.label} ${format(s.values[i])}`).join(", ")}`}
                    onPointerEnter={() => setHover(i)}
                    onPointerLeave={() => setHover(null)}
                    onFocus={() => setHover(i)}
                    onBlur={() => setHover(null)}
                  />
                </g>
              );
            })}
            <line className="baseline" x1={M.left} x2={width - M.right} y1={base} y2={base} />
          </svg>
        )}
        {hover !== null && width > 0 && (
          <div
            className="tip"
            style={(() => {
              // Beside the hovered group, not over it: right of it when there's room, else left.
              const right = M.left + band * hover + (band + groupW) / 2 + 10;
              const left = M.left + band * hover + (band - groupW) / 2 - 10 - 180;
              return { left: right + 180 <= width ? right : Math.max(0, left), top: M.top };
            })()}
          >
            <div className="tip-title">{categories[hover]}</div>
            {series.map((s) => (
              <div className="tip-row" key={s.key}>
                <i className="key" style={{ background: s.color }} />
                <strong>{format(s.values[hover])}</strong>
                <span className="muted">{s.label}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </figure>
  );
}
