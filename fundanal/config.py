from __future__ import annotations

import os
import shutil
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

MODELS = ["sonnet", "opus", "haiku", "fable"]
EFFORTS = ["low", "medium", "high", "xhigh", "max"]


def _float(name: str, default: float | None) -> float | None:
    raw = os.environ.get(name)
    if raw in (None, ""):
        return default
    return float(raw) if float(raw) > 0 else None


@dataclass
class Settings:
    """Defaults, each overridable with an environment variable (and, for the CLI, with flags)."""

    claude_bin: str = field(default_factory=lambda: os.environ.get("FUNDANAL_CLAUDE_BIN") or shutil.which("claude") or "claude")
    model: str = field(default_factory=lambda: os.environ.get("FUNDANAL_MODEL", "sonnet"))
    effort: str | None = field(default_factory=lambda: os.environ.get("FUNDANAL_EFFORT", "medium") or None)
    timeout_s: int = field(default_factory=lambda: int(os.environ.get("FUNDANAL_TIMEOUT", "360")))
    max_budget_usd: float | None = field(default_factory=lambda: _float("FUNDANAL_MAX_BUDGET_USD", 2.0))
    data_dir: Path = field(default_factory=lambda: Path(os.environ.get("FUNDANAL_DATA_DIR") or ROOT / "data"))
