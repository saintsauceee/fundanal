"""Runs a ticker's sections as parallel Claude Code agents and merges the results into the stored report."""

from __future__ import annotations

import datetime as dt
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor

from .claude_runner import AgentProcess
from .config import Settings
from .postprocess import run_checks
from .sections import SECTIONS, render_prompt
from .store import Store

MAX_ACTIVITY = 200


def now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")


class Job:
    def __init__(self, ticker: str, sections: list[str], settings: Settings, store: Store, model: str | None, effort: str | None):
        self.id = uuid.uuid4().hex[:12]
        self.ticker = ticker
        self.sections = sections
        self.settings = settings
        self.store = store
        self.model = model or settings.model
        self.effort = effort if effort is not None else settings.effort
        self.status = "running"
        self.created_at = now_iso()
        self.section_state = {k: {"status": "queued", "error": None, "duration_s": None} for k in sections}
        self._t0 = time.monotonic()
        self._events: list[dict] = []
        self._cond = threading.Condition()
        self._merge_lock = threading.Lock()
        self._agents: dict[str, AgentProcess] = {}
        self._activity: dict[str, list[dict]] = {k: [] for k in sections}
        self._cancelled = False

    # ------------------------------------------------------------ events

    def emit(self, event: dict) -> None:
        with self._cond:
            event["seq"] = len(self._events)
            event["t"] = round(time.monotonic() - self._t0, 1)
            self._events.append(event)
            self._cond.notify_all()

    def events_since(self, seq: int, timeout: float) -> list[dict]:
        with self._cond:
            if len(self._events) <= seq and self.status == "running":
                self._cond.wait(timeout)
            return self._events[seq:]

    def summary(self) -> dict:
        return {
            "id": self.id,
            "ticker": self.ticker,
            "status": self.status,
            "model": self.model,
            "effort": self.effort,
            "created_at": self.created_at,
            "sections": self.section_state,
        }

    # ------------------------------------------------------------ running

    def start(self) -> None:
        self.emit({"type": "job", "job": self.summary()})
        threading.Thread(target=self._run, name=f"job-{self.ticker}", daemon=True).start()

    def cancel(self) -> None:
        self._cancelled = True
        for agent in list(self._agents.values()):
            agent.stop("Stopped before it finished")

    def _run(self) -> None:
        with ThreadPoolExecutor(max_workers=len(self.sections)) as pool:
            list(pool.map(self._run_section, self.sections))
        failed = [k for k, s in self.section_state.items() if s["status"] != "done"]
        self.status = "cancelled" if self._cancelled else ("done" if not failed else "partial")
        if failed and len(failed) == len(self.sections) and not self._cancelled:
            self.status = "failed"
        self.emit({"type": "job", "job": self.summary()})
        with self._cond:
            self._cond.notify_all()

    def _run_section(self, key: str) -> None:
        section = SECTIONS[key]
        today = dt.date.today().isoformat()
        state = self.section_state[key]
        if self._cancelled:
            state["status"] = "cancelled"
            self.emit({"type": "section", "section": key, "state": state})
            return

        def on_event(kind: str, text: str) -> None:
            item = {"kind": kind, "text": text, "t": round(time.monotonic() - self._t0, 1)}
            log = self._activity[key]
            if len(log) < MAX_ACTIVITY:
                log.append(item)
            self.emit({"type": "activity", "section": key, **item})

        agent = AgentProcess(
            prompt=render_prompt(section, self.ticker, today),
            schema=section.schema,
            claude_bin=self.settings.claude_bin,
            model=self.model,
            effort=self.effort,
            timeout_s=self.settings.timeout_s,
            max_budget_usd=self.settings.max_budget_usd,
            tools=section.tools,
            on_event=on_event,
        )
        self._agents[key] = agent
        state["status"] = "running"
        self.emit({"type": "section", "section": key, "state": state})

        result = agent.run()
        data, error = None, result.error
        if result.ok and result.data is not None:
            try:
                data = section.process(result.data, {"ticker": self.ticker, "today": today, "news_days": section.params.get("days", 30)})
            except Exception as exc:  # a malformed answer shouldn't take down the other sections
                error = f"Couldn't process the agent's answer: {type(exc).__name__}: {exc}"

        meta = {
            "model": result.model or self.model,
            "effort": self.effort,
            "cost_usd": result.cost_usd,
            "duration_s": result.duration_s,
            "turns": result.turns,
            "fetched": result.fetched,
            "searches": result.searches,
            "finished_at": now_iso(),
        }
        state["duration_s"] = result.duration_s
        if data is not None:
            state["status"], state["error"] = "done", None
        else:
            state["status"] = "cancelled" if self._cancelled else "error"
            state["error"] = error or "No result"
        self._merge(key, data, state["error"], meta)
        self.emit({"type": "section", "section": key, "state": state})

    def _merge(self, key: str, data: dict | None, error: str | None, meta: dict) -> None:
        with self._merge_lock:
            report = self.store.latest(self.ticker) or {"ticker": self.ticker, "sections": {}}
            prev = report["sections"].get(key)
            if data is not None:
                report["sections"][key] = {
                    "status": "ok",
                    "data": data,
                    "error": None,
                    "meta": meta,
                    "activity": self._activity[key],
                }
            elif prev and prev.get("data") is not None:
                # Keep the last good data; record that the refresh failed.
                report["sections"][key] = {**prev, "status": "stale", "error": error, "error_at": meta["finished_at"]}
            else:
                report["sections"][key] = {"status": "error", "data": None, "error": error, "meta": meta, "activity": self._activity[key]}
            report["updated_at"] = now_iso()
            report["checks"] = run_checks(report, dt.date.today().isoformat())
            self.store.save(report)
        self.emit({"type": "report", "section": key})


class JobManager:
    def __init__(self, settings: Settings, store: Store):
        self.settings = settings
        self.store = store
        self._jobs: dict[str, Job] = {}
        self._lock = threading.Lock()

    def start(self, ticker: str, sections: list[str], model: str | None = None, effort: str | None = None) -> Job:
        with self._lock:
            running = self.active(ticker)
            if running:
                return running
            job = Job(ticker, sections, self.settings, self.store, model, effort)
            self._jobs[job.id] = job
            if len(self._jobs) > 100:  # forget the oldest finished jobs
                for old in [j for j in self._jobs.values() if j.status != "running"][:20]:
                    self._jobs.pop(old.id, None)
        job.start()
        return job

    def get(self, job_id: str) -> Job | None:
        return self._jobs.get(job_id)

    def active(self, ticker: str) -> Job | None:
        return next((j for j in self._jobs.values() if j.ticker == ticker and j.status == "running"), None)
