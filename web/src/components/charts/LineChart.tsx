import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { niceTicks } from "../../lib/format";
import { isNum, useWidth, type Series } from "./useWidth";

const M = { top: 14, right: 84, bottom: 26, left: 44 };
const INSET = 12;

interface Props {
  title: string;
  categories: string[];
  series: Series[];
  format: (v: number | null) => string;
  axisFormat: (v: number) => string;
  height?: number;
}

/** Lines on one axis with a legend, end labels that step aside when they'd collide, and a crosshair readout. */
export function LineChart({ title, categories, series, format, axisFormat, height = 230 }: Props) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const values = series.flatMap((s) => s.values).filter(isNum);
  const innerW = Math.max(0, width - M.left - M.right);
  const innerH = height - M.top - M.bottom;
  const ticks = niceTicks(Math.min(0, ...values), Math.max(0, ...values), 4);
  const lo = ticks[0];
  const hi = ticks[ticks.length - 1];
  const y = (v: number) => M.top + innerH - ((v - lo) / (hi - lo || 1)) * innerH;
  const count = categories.length;
  const x = (i: number) =>
    count <= 1 ? M.left + innerW / 2 : M.left + INSET + (i * (innerW - 2 * INSET)) / (count - 1);

  const paths = series.map((s) => {
    let d = "";
    let pen = false;
    s.values.forEach((v, i) => {
      if (!isNum(v)) {
        pen = false;
        return;
      }
      d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    });
    return d;
  });

  // End labels: one per series at its last point; drop a label that would sit within 13px of one already placed.
  const ends = series
    .map((s, si) => {
      const i = s.values.map((v, k) => (isNum(v) ? k : -1)).reduce((a, b) => Math.max(a, b), -1);
      return i < 0 ? null : { si, i, v: s.values[i] as number, py: y(s.values[i] as number) };
    })
    .filter((e): e is NonNullable<typeof e> => e !== null)
    .sort((a, b) => a.py - b.py);
  const placed: typeof ends = [];
  for (const e of ends) if (placed.every((p) => Math.abs(p.py - e.py) >= 13)) placed.push(e);

  const nearest = (clientX: number, el: Element) => {
    const left = el.getBoundingClientRect().left;
    const px = clientX - left;
    let best = 0;
    for (let i = 1; i < count; i++) if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i;
    return best;
  };
  const onMove = (e: PointerEvent<SVGRectElement>) => setHover(nearest(e.clientX, e.currentTarget.ownerSVGElement!));
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight") setHover((h) => Math.min(count - 1, (h ?? -1) + 1));
    if (e.key === "ArrowLeft") setHover((h) => Math.max(0, (h ?? count) - 1));
  };

  return (
    <figure className="chart" style={{ margin: 0 }}>
      <div className="chart-title">{title}</div>
      <div className="legend" aria-hidden="true">
        {series.map((s) => (
          <span key={s.key}>
            <i className="ln" style={{ background: s.color }} />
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
                  {t !== 0 && <line x1={M.left} x2={width - M.right + 8} y1={y(t)} y2={y(t)} />}
                  <text x={M.left - 8} y={y(t)} dy="0.32em" textAnchor="end">
                    {axisFormat(t)}
                  </text>
                </g>
              ))}
            </g>
            <line className="baseline" x1={M.left} x2={width - M.right + 8} y1={y(0)} y2={y(0)} />
            {categories.map((c, i) => (
              <text key={c} x={x(i)} y={height - 6} textAnchor="middle">
                {c}
              </text>
            ))}
            {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={M.top} y2={M.top + innerH} stroke="var(--axis)" />}
            {series.map((s, si) => (
              <path
                key={s.key}
                d={paths[si]}
                fill="none"
                stroke={s.color}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ))}
            {series.map((s) => {
              const i = hover ?? null;
              const pts = i === null ? [] : [i];
              return pts
                .filter((k) => isNum(s.values[k]))
                .map((k) => (
                  <circle
                    key={`${s.key}-${k}`}
                    cx={x(k)}
                    cy={y(s.values[k] as number)}
                    r={4}
                    fill={s.color}
                    stroke="var(--surface)"
                    strokeWidth={2}
                  />
                ));
            })}
            {placed.map((e) => (
              <g key={series[e.si].key}>
                {hover === null && (
                  <circle
                    cx={x(e.i)}
                    cy={e.py}
                    r={4}
                    fill={series[e.si].color}
                    stroke="var(--surface)"
                    strokeWidth={2}
                  />
                )}
                <text x={x(e.i) + 10} y={e.py} dy="0.32em">
                  <tspan className="label-strong">{format(e.v)}</tspan>
                  <tspan dx={4}>{series[e.si].short ?? ""}</tspan>
                </text>
              </g>
            ))}
            <rect
              className="hit"
              x={M.left}
              y={M.top}
              width={innerW}
              height={innerH}
              tabIndex={0}
              aria-label={`${title}. Use the arrow keys to read each period.`}
              onPointerMove={onMove}
              onPointerLeave={() => setHover(null)}
              onBlur={() => setHover(null)}
              onKeyDown={onKey}
            />
          </svg>
        )}
        {hover !== null && width > 0 && (
          <div className="tip" style={{ left: Math.min(Math.max(x(hover) + 12, 0), width - 190), top: M.top }}>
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
