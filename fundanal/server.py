"""Local HTTP server: the JSON API, a server-sent-events stream of agent activity, and the built React app."""

from __future__ import annotations

import json
import mimetypes
import re
import shutil
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

from .catalog import GROUPS, metrics_for_ui
from .config import EFFORTS, MODELS, ROOT, Settings
from .jobs import JobManager
from .sections import SECTIONS
from .store import Store

WEB_DIST = ROOT / "web" / "dist"
TICKER_RE = re.compile(r"^[A-Z0-9][A-Z0-9.\-]{0,9}$")
LOCAL_HOSTS = {"localhost", "127.0.0.1", "[::1]"}


def normalize_ticker(raw) -> str | None:
    t = str(raw or "").strip().upper().lstrip("$")
    return t if TICKER_RE.match(t) else None


class App:
    def __init__(self, settings: Settings):
        self.settings = settings
        self.store = Store(settings.data_dir)
        self.jobs = JobManager(settings, self.store)

    def config(self) -> dict:
        return {
            "sections": [{"key": s.key, "title": s.title} for s in SECTIONS.values()],
            "metrics": metrics_for_ui(),
            "metric_groups": GROUPS,
            "models": MODELS,
            "efforts": EFFORTS,
            "defaults": {"model": self.settings.model, "effort": self.settings.effort},
            "claude_found": bool(shutil.which(self.settings.claude_bin)),
        }


def make_handler(app: App):
    class Handler(BaseHTTPRequestHandler):
        server_version = "fundanal"

        def log_message(self, fmt, *args):  # quieter than the default access log
            if not self.path.startswith("/api/jobs/"):
                super().log_message(fmt, *args)

        # ------------------------------------------------------------ helpers

        def _host_ok(self) -> bool:
            # Only answer requests addressed to this machine (guards against DNS rebinding).
            host = (self.headers.get("Host") or "").rsplit(":", 1)[0]
            return host in LOCAL_HOSTS

        def _origin_ok(self) -> bool:
            # Another website open in the browser must not be able to start (paid) agent runs.
            origin = self.headers.get("Origin")
            if not origin:
                return True
            return (urlparse(origin).hostname or "") in {"localhost", "127.0.0.1", "::1"}

        def _json(self, status: int, body) -> None:
            data = json.dumps(body, ensure_ascii=False).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)

        def _body(self) -> dict:
            length = int(self.headers.get("Content-Length") or 0)
            if not length or length > 100_000:
                return {}
            try:
                body = json.loads(self.rfile.read(length))
            except (json.JSONDecodeError, UnicodeDecodeError):
                return {}
            return body if isinstance(body, dict) else {}

        # ------------------------------------------------------------ routes

        def do_GET(self):
            if not self._host_ok():
                return self._json(403, {"error": "forbidden host"})
            url = urlparse(self.path)
            parts = [p for p in url.path.split("/") if p]
            if parts[:1] != ["api"]:
                return self._static(url.path)
            if parts == ["api", "config"]:
                return self._json(200, app.config())
            if parts == ["api", "reports"]:
                return self._json(200, {"reports": app.store.list()})
            if len(parts) == 3 and parts[1] == "report":
                ticker = normalize_ticker(parts[2])
                if not ticker:
                    return self._json(400, {"error": "invalid ticker"})
                job = app.jobs.active(ticker)
                return self._json(200, {"report": app.store.latest(ticker), "job": job.summary() if job else None})
            if len(parts) >= 3 and parts[1] == "jobs":
                job = app.jobs.get(parts[2])
                if not job:
                    return self._json(404, {"error": "no such job"})
                if len(parts) == 3:
                    return self._json(200, job.summary())
                if parts[3] == "events":
                    # EventSource sends Last-Event-ID when it reconnects, so a dropped stream resumes without repeats.
                    last_id = self.headers.get("Last-Event-ID")
                    since_q = (parse_qs(url.query).get("since") or ["0"])[0]
                    try:
                        since = int(last_id) + 1 if last_id else int(since_q or 0)
                    except ValueError:
                        since = 0
                    return self._events(job, since)
            return self._json(404, {"error": "not found"})

        def do_POST(self):
            if not self._host_ok() or not self._origin_ok():
                return self._json(403, {"error": "forbidden origin"})
            if "application/json" not in (self.headers.get("Content-Type") or ""):
                return self._json(415, {"error": "send JSON"})
            parts = [p for p in urlparse(self.path).path.split("/") if p]
            body = self._body()
            if parts == ["api", "run"]:
                ticker = normalize_ticker(body.get("ticker"))
                if not ticker:
                    return self._json(400, {"error": "Enter a ticker symbol such as AAPL or BRK.B"})
                sections = [s for s in body.get("sections") or SECTIONS if s in SECTIONS] or list(SECTIONS)
                model = body.get("model") if body.get("model") in MODELS else None
                effort = body.get("effort") if body.get("effort") in EFFORTS else None
                job = app.jobs.start(ticker, sections, model, effort)
                return self._json(200, job.summary())
            if len(parts) == 4 and parts[1] == "jobs" and parts[3] == "cancel":
                job = app.jobs.get(parts[2])
                if not job:
                    return self._json(404, {"error": "no such job"})
                job.cancel()
                return self._json(200, job.summary())
            return self._json(404, {"error": "not found"})

        def _events(self, job, since: int) -> None:
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.send_header("Cache-Control", "no-cache")
            self.send_header("X-Accel-Buffering", "no")
            self.end_headers()
            seq = max(0, since)
            try:
                while True:
                    events = job.events_since(seq, timeout=15)
                    if events:
                        for event in events:
                            payload = json.dumps(event, ensure_ascii=False)
                            self.wfile.write(f"id: {event['seq']}\ndata: {payload}\n\n".encode())
                        seq = events[-1]["seq"] + 1
                    else:
                        self.wfile.write(b": keep-alive\n\n")
                    self.wfile.flush()
                    if job.status != "running" and not job.events_since(seq, timeout=0):
                        self.wfile.write(b"event: end\ndata: {}\n\n")
                        self.wfile.flush()
                        return
            except (BrokenPipeError, ConnectionResetError):
                return

        def _static(self, path: str) -> None:
            if not WEB_DIST.exists():
                msg = (
                    "<h1>fundanal</h1><p>The web app isn't built yet. Run:</p>"
                    "<pre>cd web &amp;&amp; npm install &amp;&amp; npm run build</pre>"
                    "<p>then reload. (For development, run <code>npm run dev</code> in web/ and open the Vite URL.)</p>"
                )
                data = msg.encode()
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
                return
            target = (WEB_DIST / path.lstrip("/")).resolve()
            if not target.is_relative_to(WEB_DIST.resolve()) or not target.is_file():
                target = WEB_DIST / "index.html"  # single-page app: unknown paths load the app
            data = target.read_bytes()
            ctype = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
            self.send_response(200)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(data)))
            cache = "no-cache" if target.name == "index.html" else "public, max-age=31536000, immutable"
            self.send_header("Cache-Control", cache)
            self.end_headers()
            self.wfile.write(data)

    return Handler


def serve(settings: Settings, host: str = "127.0.0.1", port: int = 8765) -> ThreadingHTTPServer:
    app = App(settings)
    httpd = ThreadingHTTPServer((host, port), make_handler(app))
    httpd.daemon_threads = True
    return httpd
