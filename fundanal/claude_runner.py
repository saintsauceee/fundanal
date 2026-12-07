"""Runs one headless Claude Code session (`claude -p`) and returns the JSON it produced.

Each agent gets only WebSearch and WebFetch: no shell, no file access. Its final answer is forced into
a JSON Schema with `--json-schema`. Progress is read from `--output-format stream-json` and passed to a
callback as small activity events, so the dashboard can show what the agent is doing.
"""

from __future__ import annotations

import collections
import json
import os
import re
import signal
import subprocess
import tempfile
import threading
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable
from urllib.parse import urlparse

AGENT_TOOLS = ("WebSearch", "WebFetch")  # the most any agent gets: read-only web access

# Variables Claude Code sets for its own session. A child `claude -p` that inherits them behaves as if it
# were nested inside that session, so they are removed from the child's environment. This matters when
# the dashboard itself is started from a Claude Code terminal.
_SESSION_ENV = {
    "CLAUDECODE",
    "CLAUDE_PID",
    "CLAUDE_EFFORT",
    "CLAUDE_CODE_ENTRYPOINT",
    "CLAUDE_CODE_SSE_PORT",
    "CLAUDE_CODE_SESSION_ID",
    "CLAUDE_CODE_CHILD_SESSION",
    "CLAUDE_CODE_SESSION_ATTENDED",
    "CLAUDE_CODE_CHILD_NOTES_DIR",
    "CLAUDE_CODE_EXECPATH",
    "CLAUDE_CODE_STARTER_READS_FOLDER_SETTINGS",
    "CLAUDE_CODE_MESSAGING_SOCKET",
    "CLAUDE_CODE_MESSAGING_TOKEN",
}

EventFn = Callable[[str, str], None]  # (kind, text)


@dataclass
class AgentResult:
    ok: bool
    data: dict | None = None
    error: str | None = None
    cost_usd: float | None = None
    duration_s: float = 0.0
    turns: int | None = None
    model: str | None = None
    fetched: list[str] = field(default_factory=list)
    searches: list[str] = field(default_factory=list)


def _agent_cwd() -> str:
    """An empty folder outside any project, so the agent picks up no CLAUDE.md or project settings."""
    path = Path(tempfile.gettempdir()) / "fundanal-agent"
    path.mkdir(exist_ok=True)
    return str(path)


def _short_url(url: str) -> str:
    p = urlparse(url)
    tail = p.path + (f"?{p.query}" if p.query else "")
    if len(tail) > 70:
        tail = tail[:67] + "..."
    return f"{p.netloc.removeprefix('www.')}{tail}"


def _json_from_text(text: str | None) -> dict | None:
    """Fallback when no structured output came back: take the last JSON object in the text."""
    if not text:
        return None
    fenced = re.findall(r"```(?:json)?\s*(\{.*?\})\s*```", text, re.S)
    for chunk in reversed(fenced or [text[text.find("{") : text.rfind("}") + 1]]):
        try:
            value = json.loads(chunk)
        except (json.JSONDecodeError, ValueError):
            continue
        if isinstance(value, dict):
            return value
    return None


class AgentProcess:
    def __init__(
        self,
        *,
        prompt: str,
        schema: dict,
        claude_bin: str = "claude",
        model: str | None = None,
        effort: str | None = None,
        timeout_s: int = 600,
        max_budget_usd: float | None = None,
        tools: tuple[str, ...] = AGENT_TOOLS,
        on_event: EventFn | None = None,
    ):
        self.prompt = prompt
        self.schema = schema
        self.claude_bin = claude_bin
        self.model = model
        self.effort = effort
        self.timeout_s = timeout_s
        self.max_budget_usd = max_budget_usd
        self.tools = tuple(t for t in tools if t in AGENT_TOOLS) or AGENT_TOOLS
        self.on_event = on_event or (lambda kind, text: None)
        self._proc: subprocess.Popen | None = None
        self._stop_reason: str | None = None
        self._lock = threading.Lock()
        self._tool_names: dict[str, str] = {}

    def command(self) -> list[str]:
        cmd = [
            self.claude_bin,
            "-p",
            "--output-format", "stream-json",
            "--verbose",
            "--json-schema", json.dumps(self.schema, separators=(",", ":")),
            "--tools", ",".join(self.tools),
            "--allowedTools", ",".join(self.tools),
            "--permission-mode", "dontAsk",
            "--no-session-persistence",
            "--strict-mcp-config",
            "--safe-mode",
        ]  # fmt: skip
        if self.model:
            cmd += ["--model", self.model]
        if self.effort:
            cmd += ["--effort", self.effort]
        if self.max_budget_usd:
            cmd += ["--max-budget-usd", f"{self.max_budget_usd:g}"]
        return cmd

    def stop(self, reason: str) -> None:
        with self._lock:
            if self._stop_reason is None:
                self._stop_reason = reason
            proc = self._proc
        if proc and proc.poll() is None:
            try:
                os.killpg(proc.pid, signal.SIGTERM)
            except (ProcessLookupError, PermissionError):
                pass

    def run(self) -> AgentResult:
        started = time.monotonic()
        env = {k: v for k, v in os.environ.items() if k not in _SESSION_ENV}
        try:
            proc = subprocess.Popen(
                self.command(),
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                cwd=_agent_cwd(),
                env=env,
                text=True,
                encoding="utf-8",
                errors="replace",
                bufsize=1,
                start_new_session=True,
            )
        except FileNotFoundError:
            return AgentResult(
                ok=False,
                error=f"Claude Code CLI not found ({self.claude_bin}). Install it and run `claude` once to log in.",
            )
        with self._lock:
            self._proc = proc
            already_stopped = self._stop_reason is not None
        if already_stopped:
            self.stop(self._stop_reason or "stopped")

        stderr_tail: collections.deque[str] = collections.deque(maxlen=30)
        err_thread = threading.Thread(target=lambda: stderr_tail.extend(proc.stderr), daemon=True)
        err_thread.start()
        timer = threading.Timer(self.timeout_s, self.stop, args=(f"Timed out after {self.timeout_s}s",))
        timer.daemon = True
        timer.start()

        try:
            proc.stdin.write(self.prompt)
            proc.stdin.close()
        except (BrokenPipeError, OSError):
            pass

        result_msg: dict | None = None
        fetched: list[str] = []
        searches: list[str] = []
        model: str | None = None
        try:
            for line in proc.stdout:
                line = line.strip()
                if not line.startswith("{"):
                    continue
                try:
                    msg = json.loads(line)
                except json.JSONDecodeError:
                    continue
                kind = msg.get("type")
                if kind == "result":
                    result_msg = msg
                elif kind == "system" and msg.get("subtype") == "init":
                    model = msg.get("model")
                    self.on_event("info", f"Claude Code session started ({model})")
                elif kind == "assistant":
                    self._on_assistant(msg, fetched, searches)
                elif kind == "user":
                    self._on_tool_results(msg)
        finally:
            proc.wait()
            timer.cancel()
            err_thread.join(timeout=2)

        base = dict(
            duration_s=round(time.monotonic() - started, 1),
            model=model,
            fetched=fetched,
            searches=searches,
        )
        if self._stop_reason:
            return AgentResult(ok=False, error=self._stop_reason, **base)
        if result_msg is None:
            tail = "".join(stderr_tail).strip()[-600:]
            return AgentResult(
                ok=False,
                error=f"Claude Code exited (code {proc.returncode}) without a result. {tail}".strip(),
                **base,
            )

        base.update(cost_usd=result_msg.get("total_cost_usd"), turns=result_msg.get("num_turns"))
        data = result_msg.get("structured_output")
        if not isinstance(data, dict):
            data = _json_from_text(result_msg.get("result"))
        if result_msg.get("is_error") or not isinstance(data, dict):
            detail = result_msg.get("result") or result_msg.get("subtype") or "unknown error"
            if result_msg.get("api_error_status"):
                detail = f"API error {result_msg['api_error_status']}: {detail}"
            return AgentResult(ok=False, error=str(detail)[:600], **base)
        return AgentResult(ok=True, data=data, **base)

    def _on_assistant(self, msg: dict, fetched: list[str], searches: list[str]) -> None:
        for block in msg.get("message", {}).get("content", []) or []:
            btype = block.get("type")
            if btype == "tool_use":
                name = block.get("name", "")
                self._tool_names[block.get("id", "")] = name
                args = block.get("input") or {}
                if name == "WebFetch":
                    url = str(args.get("url", ""))
                    if url and url not in fetched:
                        fetched.append(url)
                    offset = f" (from character {args['offset']})" if args.get("offset") else ""
                    self.on_event("fetch", f"{_short_url(url)}{offset}")
                elif name == "WebSearch":
                    query = str(args.get("query", ""))
                    searches.append(query)
                    self.on_event("search", query)
                elif name == "StructuredOutput":
                    self.on_event("info", "Returning structured result")
                else:
                    self.on_event("tool", name)
            elif btype == "text":
                text = (block.get("text") or "").strip()
                if text:
                    self.on_event("note", text if len(text) <= 280 else text[:277] + "...")

    def _on_tool_results(self, msg: dict) -> None:
        content = msg.get("message", {}).get("content")
        if not isinstance(content, list):
            return
        for block in content:
            if block.get("type") != "tool_result" or not block.get("is_error"):
                continue
            body = block.get("content")
            if isinstance(body, list):
                body = " ".join(str(part.get("text", "")) for part in body if isinstance(part, dict))
            name = self._tool_names.get(block.get("tool_use_id", ""), "tool")
            text = " ".join(str(body or "").split())
            self.on_event("error", f"{name}: {text[:240]}")
