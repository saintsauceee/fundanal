import { AlertTriangle, Loader2 } from "lucide-react";
import { useRef, type KeyboardEvent, type ReactNode, type Ref } from "react";

export interface TabItem<T extends string> {
  id: T;
  label: string;
  /** A number shown after the label, e.g. how many filings. */
  count?: number | null;
  /** Shown as a highlighted count, e.g. checks to review. */
  warnCount?: number | null;
  /** The section's agent is working. */
  busy?: boolean;
  /** Something went wrong; the text is the icon's label. */
  problem?: string | null;
}

interface Props<T extends string> {
  items: TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  /** Prefix for the tab and panel element ids. */
  idPrefix: string;
  label: string;
  /** Shown at the end of the bar, e.g. the refresh button. */
  end?: ReactNode;
  ref?: Ref<HTMLDivElement>;
}

/**
 * A glass tab bar (WAI-ARIA tabs pattern): one tab stop, arrow keys / Home / End move between tabs and select them.
 * Each tab can show a count, a spinner while its section is gathering, or a warning when its last refresh failed.
 */
export function TabBar<T extends string>({ items, value, onChange, idPrefix, label, end, ref }: Props<T>) {
  const buttons = useRef<Partial<Record<T, HTMLButtonElement | null>>>({});

  const onKeyDown = (e: KeyboardEvent) => {
    const i = items.findIndex((t) => t.id === value);
    const next =
      e.key === "ArrowRight"
        ? (i + 1) % items.length
        : e.key === "ArrowLeft"
          ? (i - 1 + items.length) % items.length
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? items.length - 1
              : -1;
    if (next < 0) return;
    e.preventDefault();
    const id = items[next].id;
    onChange(id);
    buttons.current[id]?.focus();
  };

  return (
    <div className="tabbar" ref={ref}>
      <div className="tabs" role="tablist" aria-label={label} onKeyDown={onKeyDown}>
        {items.map((t) => {
          const selected = t.id === value;
          return (
            <button
              key={t.id}
              ref={(el) => {
                buttons.current[t.id] = el;
              }}
              className="tab"
              role="tab"
              id={`${idPrefix}-tab-${t.id}`}
              aria-selected={selected}
              aria-controls={`${idPrefix}-panel`}
              tabIndex={selected ? 0 : -1}
              onClick={() => onChange(t.id)}
            >
              {t.label}
              {t.busy ? (
                <Loader2 size={13} className="spin tab-mark" aria-label="gathering" />
              ) : t.problem ? (
                <AlertTriangle size={13} className="tab-mark problem" aria-label={t.problem}>
                  <title>{t.problem}</title>
                </AlertTriangle>
              ) : t.warnCount ? (
                <span className="tab-count warn" aria-label={`${t.warnCount} to review`}>
                  {t.warnCount}
                </span>
              ) : t.count != null ? (
                <span className="tab-count">{t.count}</span>
              ) : null}
            </button>
          );
        })}
      </div>
      {end && <div className="tabbar-end">{end}</div>}
    </div>
  );
}
