"""The dashboard's sections. Each one is a Claude Code agent: a prompt, a schema and a post-processing step."""

from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path
from typing import Callable

from . import postprocess, schemas
from .catalog import metrics_for_prompt

PROMPT_DIR = Path(__file__).parent / "prompts"


@dataclass(frozen=True)
class Section:
    key: str
    title: str
    schema: dict
    process: Callable[[dict, dict], dict]
    budget: int  # rough number of tool calls the agent is asked to stay within
    params: dict
    tools: tuple[str, ...] = ("WebSearch", "WebFetch")


SECTIONS: dict[str, Section] = {
    s.key: s
    for s in (
        Section("overview", "Profile & metrics", schemas.OVERVIEW, postprocess.process_overview, 10, {}),
        Section("financials", "Financials", schemas.FINANCIALS, postprocess.process_financials, 8, {"years": 5}),
        Section("filings", "SEC filings", schemas.FILINGS, postprocess.process_filings, 8, {"count": 40}),
        # Google News RSS takes any query and returns dated results, so news needs no WebSearch.
        Section("news", "News", schemas.NEWS, postprocess.process_news, 3, {"days": 30, "count": 15}, ("WebFetch",)),
    )
}

_TOKEN = re.compile(r"\{\{(\w+)\}\}")


def render_prompt(section: Section, ticker: str, today: str) -> str:
    values = {
        "ticker": ticker,
        "ticker_lower": ticker.lower(),
        "today": today,
        "budget": str(section.budget),
        "metric_list": metrics_for_prompt(),
        "tools": " and ".join(section.tools) if len(section.tools) > 1 else f"one tool, {section.tools[0]}",
        **{k: str(v) for k, v in section.params.items()},
    }
    text = (PROMPT_DIR / "_common.md").read_text() + "\n" + (PROMPT_DIR / f"{section.key}.md").read_text()
    return _TOKEN.sub(lambda m: values.get(m[1], m[0]), text)
