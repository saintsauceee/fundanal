"""Reports on disk: data/reports/<TICKER>.json is the latest, data/history/<TICKER>/ keeps every run."""

from __future__ import annotations

import json
import os
import threading
from pathlib import Path


class Store:
    def __init__(self, data_dir: Path):
        self.reports = data_dir / "reports"
        self.history = data_dir / "history"
        self.reports.mkdir(parents=True, exist_ok=True)
        self.history.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()

    def _path(self, ticker: str) -> Path:
        return self.reports / f"{ticker}.json"

    def latest(self, ticker: str) -> dict | None:
        path = self._path(ticker)
        if not path.exists():
            return None
        try:
            return json.loads(path.read_text())
        except (OSError, json.JSONDecodeError):
            return None

    def save(self, report: dict) -> None:
        ticker = report["ticker"]
        text = json.dumps(report, indent=1, ensure_ascii=False)
        stamp = report["updated_at"].replace(":", "").replace("-", "").split(".")[0]
        with self._lock:
            tmp = self._path(ticker).with_suffix(".tmp")
            tmp.write_text(text)
            os.replace(tmp, self._path(ticker))
            hist = self.history / ticker
            hist.mkdir(exist_ok=True)
            (hist / f"{stamp}.json").write_text(text)

    def list(self) -> list[dict]:
        out = []
        for path in self.reports.glob("*.json"):
            try:
                report = json.loads(path.read_text())
            except (OSError, json.JSONDecodeError):
                continue
            overview = (report.get("sections", {}).get("overview") or {}).get("data") or {}
            out.append(
                {
                    "ticker": report.get("ticker", path.stem),
                    "name": (overview.get("company") or {}).get("name"),
                    "price": (overview.get("quote") or {}).get("price"),
                    "currency": (overview.get("quote") or {}).get("currency"),
                    "change_pct": (overview.get("quote") or {}).get("change_pct"),
                    "updated_at": report.get("updated_at"),
                }
            )
        out.sort(key=lambda r: r["updated_at"] or "", reverse=True)
        return out
