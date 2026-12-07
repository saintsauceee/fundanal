"""fundanal command line.

  python -m fundanal serve [--port 8765] [--open]     dashboard at http://127.0.0.1:8765
  python -m fundanal run NVDA [--sections overview,news] [--json]
"""

from __future__ import annotations

import argparse
import json
import sys
import threading
import webbrowser

from .config import EFFORTS, MODELS, Settings
from .jobs import JobManager
from .sections import SECTIONS
from .server import normalize_ticker, serve
from .store import Store

_ICON = {"fetch": "↓", "search": "?", "error": "!", "note": "·", "info": "»", "tool": "*"}


def _settings(args) -> Settings:
    s = Settings()
    if args.model:
        s.model = args.model
    if args.effort:
        s.effort = args.effort
    if args.timeout:
        s.timeout_s = args.timeout
    return s


def cmd_serve(args) -> int:
    settings = _settings(args)
    httpd = serve(settings, args.host, args.port)
    url = f"http://{'localhost' if args.host in ('127.0.0.1', '0.0.0.0') else args.host}:{args.port}"
    print(f"fundanal → {url}  (model {settings.model}, effort {settings.effort}, data in {settings.data_dir})")
    if args.open:
        threading.Timer(0.6, webbrowser.open, args=(url,)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0


def cmd_run(args) -> int:
    ticker = normalize_ticker(args.ticker)
    if not ticker:
        print(f"Not a ticker: {args.ticker}", file=sys.stderr)
        return 2
    sections = [s.strip() for s in args.sections.split(",")] if args.sections else list(SECTIONS)
    unknown = [s for s in sections if s not in SECTIONS]
    if unknown:
        print(f"Unknown section(s): {', '.join(unknown)}. Choose from {', '.join(SECTIONS)}", file=sys.stderr)
        return 2
    settings = _settings(args)
    store = Store(settings.data_dir)
    job = JobManager(settings, store).start(ticker, sections)
    err = sys.stderr
    print(f"{ticker}: running {', '.join(sections)} with {job.model} (effort {job.effort})", file=err)
    seq = 0
    try:
        while True:
            events = job.events_since(seq, timeout=1)
            for e in events:
                if e["type"] == "activity" and not args.quiet:
                    print(f"  {e['t']:6.1f}s {e['section']:<10} {_ICON.get(e['kind'], ' ')} {e['text']}", file=err)
                elif e["type"] == "section" and e["state"]["status"] in ("done", "error", "cancelled"):
                    st = e["state"]
                    tail = f": {st['error']}" if st["error"] else ""
                    print(f"  {e['t']:6.1f}s {e['section']:<10} = {st['status']} ({st['duration_s']}s){tail}", file=err)
            if events:
                seq = events[-1]["seq"] + 1
            if job.status != "running" and not job.events_since(seq, timeout=0):
                break
    except KeyboardInterrupt:
        job.cancel()
        print("cancelled", file=err)
        return 130

    report = store.latest(ticker) or {}
    if args.json:
        json.dump(report, sys.stdout, indent=1, ensure_ascii=False)
        print()
    else:
        cost = sum((s.get("meta") or {}).get("cost_usd") or 0 for s in report.get("sections", {}).values())
        print(f"\n{ticker}: {job.status}. API-equivalent cost ${cost:.2f}. Saved to {store.reports / (ticker + '.json')}")
        for c in report.get("checks", []):
            mark = {"pass": "ok  ", "warn": "WARN", "info": "info"}.get(c["status"], c["status"])
            print(f"  [{mark}] {c['title']}: {c['detail']}")
    return 0 if job.status == "done" else 1


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(prog="fundanal", description="Fundamental-analysis dashboard driven by Claude Code")
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument("--model", choices=MODELS, help="Claude model for the agents (default: sonnet)")
    common.add_argument("--effort", choices=EFFORTS, help="reasoning effort for the agents (default: medium)")
    common.add_argument("--timeout", type=int, help="seconds before an agent is stopped (default: 360)")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_serve = sub.add_parser("serve", parents=[common], help="start the dashboard")
    p_serve.add_argument("--host", default="127.0.0.1")
    p_serve.add_argument("--port", type=int, default=8765)
    p_serve.add_argument("--open", action="store_true", help="open the dashboard in a browser")
    p_serve.set_defaults(fn=cmd_serve)

    p_run = sub.add_parser("run", parents=[common], help="research one ticker in the terminal")
    p_run.add_argument("ticker")
    p_run.add_argument("--sections", help=f"comma-separated subset of: {', '.join(SECTIONS)}")
    p_run.add_argument("--json", action="store_true", help="print the report as JSON")
    p_run.add_argument("-q", "--quiet", action="store_true", help="hide agent activity")
    p_run.set_defaults(fn=cmd_run)

    args = parser.parse_args(argv)
    return args.fn(args)


if __name__ == "__main__":
    sys.exit(main())
