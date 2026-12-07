import type { MetricDef, MetricValue } from "./types";

export const DASH = "—";

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

const formatters = new Map<string, Intl.NumberFormat>();
function nf(key: string, make: () => Intl.NumberFormat) {
  let f = formatters.get(key);
  if (!f) formatters.set(key, (f = make()));
  return f;
}

/** $4.43T, $391.04B, $181.23. Compact from 100,000 up. */
export function money(v: number | null | undefined, currency = "USD", compact?: boolean): string {
  if (!isNum(v)) return DASH;
  const c = compact ?? Math.abs(v) >= 1e5;
  try {
    return nf(
      `m${currency}${c}`,
      () =>
        new Intl.NumberFormat("en-US", {
          style: "currency",
          currency,
          notation: c ? "compact" : "standard",
          minimumFractionDigits: c ? 0 : 2,
          maximumFractionDigits: 2,
        }),
    ).format(v);
  } catch {
    return `${compactNumber(v)} ${currency}`;
  }
}

export function compactNumber(v: number | null | undefined, digits = 2): string {
  if (!isNum(v)) return DASH;
  return nf(
    `c${digits}`,
    () => new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: digits }),
  ).format(v);
}

export function integer(v: number | null | undefined): string {
  if (!isNum(v)) return DASH;
  return nf("i", () => new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 })).format(v);
}

export function ratio(v: number | null | undefined): string {
  if (!isNum(v)) return DASH;
  const digits = Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2;
  return `${v.toFixed(digits)}×`;
}

export function percent(v: number | null | undefined, signed = false): string {
  if (!isNum(v)) return DASH;
  const digits = Math.abs(v) < 1 ? 2 : 1;
  const s = v.toFixed(digits);
  return `${signed && v > 0 ? "+" : ""}${s}%`;
}

/** "2026-12-04" -> "Dec 4, 2026" (dates are calendar days, so read them as UTC). */
export function date(iso: string | null | undefined, withYear = true): string {
  if (!iso) return DASH;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(withYear ? { year: "numeric" } : {}),
    timeZone: "UTC",
  });
}

export function timeAgo(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso;
  const s = Math.max(0, (now - t) / 1000);
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  const days = Math.round(s / 86400);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

export function duration(seconds: number | null | undefined): string {
  if (!isNum(seconds)) return DASH;
  if (seconds < 60) return `${Math.round(seconds)}s`;
  return `${Math.floor(seconds / 60)}m ${String(Math.round(seconds % 60)).padStart(2, "0")}s`;
}

export function metric(def: MetricDef, mv: MetricValue | undefined, currency: string): string {
  if (!mv) return DASH;
  switch (def.unit) {
    case "money":
      return money(mv.value, currency, true);
    case "money_per_share":
      return money(mv.value, currency, false);
    case "ratio":
      return ratio(mv.value);
    case "percent":
      return percent(mv.value);
    case "shares":
      return compactNumber(mv.value);
    case "number":
      return integer(mv.value);
    case "date":
      return mv.text ? date(mv.text) : DASH;
    case "text":
      return mv.text || DASH;
  }
}

export function hostOf(url: string | null | undefined): string {
  if (!url) return "";
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** Round axis ticks: 4–6 clean steps spanning [min, max]. */
export function niceTicks(min: number, max: number, count = 4): number[] {
  if (min === max) {
    max = min === 0 ? 1 : min + Math.abs(min) * 0.5;
  }
  const span = max - min;
  const raw = span / count;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => span / s <= count + 1) ?? 10 * pow;
  const start = Math.floor(min / step) * step;
  const end = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= end + step / 2; v += step) ticks.push(Math.abs(v) < step / 1e6 ? 0 : v);
  return ticks;
}
