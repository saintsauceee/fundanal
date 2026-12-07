import { ArrowRight, BarChart3, Search, Settings2 } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Config } from "../lib/types";

export const TICKER_RE = /^[A-Z0-9][A-Z0-9.\-]{0,9}$/;

export function SearchBox({
  onSubmit,
  large = false,
  hotkey = false,
  autoFocus = false,
}: {
  onSubmit: (ticker: string) => void;
  large?: boolean;
  hotkey?: boolean;
  autoFocus?: boolean;
}) {
  const [value, setValue] = useState("");
  const [invalid, setInvalid] = useState(false);
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!hotkey) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)) {
        e.preventDefault();
        ref.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hotkey]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const t = value.trim().toUpperCase().replace(/^\$/, "");
    if (!TICKER_RE.test(t)) {
      setInvalid(true);
      return;
    }
    setValue("");
    ref.current?.blur();
    onSubmit(t);
  };

  return (
    <form className={`search${large ? " large" : ""}`} onSubmit={submit} role="search">
      <Search size={large ? 19 : 15} className="lead" />
      <input
        ref={ref}
        value={value}
        autoFocus={autoFocus}
        onChange={(e) => {
          setValue(e.target.value);
          setInvalid(false);
        }}
        placeholder={large ? "Enter a ticker, e.g. NVDA" : "Ticker, e.g. MSFT"}
        aria-label="Ticker symbol"
        aria-invalid={invalid}
        spellCheck={false}
        autoComplete="off"
        maxLength={12}
        style={invalid ? { borderColor: "var(--bad)" } : undefined}
      />
      {large ? (
        <button className="btn primary" type="submit" style={{ height: 38, padding: "0 16px" }}>
          Analyze <ArrowRight size={15} />
        </button>
      ) : (
        hotkey && <kbd>/</kbd>
      )}
    </form>
  );
}

export interface RunSettings {
  model: string;
  effort: string | null;
}

export function TopBar({
  config,
  settings,
  onSettings,
  onSearch,
  onHome,
  showSearch,
}: {
  config: Config | null;
  settings: RunSettings;
  onSettings: (s: RunSettings) => void;
  onSearch: (t: string) => void;
  onHome: () => void;
  showSearch: boolean;
}) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!anchor.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <button className="brand" onClick={onHome} aria-label="fundanal home">
          <span className="brand-mark">
            <BarChart3 size={15} strokeWidth={2.5} />
          </span>
          fundanal
        </button>
        {showSearch && (
          <div className="topbar-search">
            <SearchBox onSubmit={onSearch} hotkey />
          </div>
        )}
        <div className="topbar-actions">
          <div className="popover-anchor" ref={anchor}>
            <button
              className="btn ghost sm"
              onClick={() => setOpen((o) => !o)}
              aria-expanded={open}
              title="Agent settings"
            >
              <Settings2 size={15} />
              <span className="muted" style={{ fontWeight: 500 }}>
                {settings.model}
              </span>
            </button>
            {open && config && (
              <div className="popover" role="dialog" aria-label="Agent settings">
                <h4>Claude Code agents</h4>
                <label className="field">
                  Model
                  <select
                    className="select"
                    value={settings.model}
                    onChange={(e) => onSettings({ ...settings, model: e.target.value })}
                  >
                    {config.models.map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Effort
                  <select
                    className="select"
                    value={settings.effort ?? ""}
                    onChange={(e) => onSettings({ ...settings, effort: e.target.value || null })}
                  >
                    <option value="">model default</option>
                    {config.efforts.map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                </label>
                <p>
                  Agents run on your Claude Code login, using only web search and web fetch. Sonnet at medium effort
                  gathers a ticker in about 2–3 minutes.
                </p>
                {!config.claude_found && (
                  <p style={{ color: "var(--bad-ink)" }}>The claude command wasn't found on this machine's PATH.</p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
