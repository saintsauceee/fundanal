# fundanal

Fundamental analysis for stocks: a quick dashboard for personal stock lookups, driven by Claude Code.

Type a ticker and fundanal starts four headless Claude Code agents (`claude -p`) in parallel. Each one gathers one section of the dashboard from the public web:

| Section | What you get | Where the agent looks |
|---|---|---|
| **Profile & metrics** | Price, and 46 metrics: market cap, P/E, forward P/E, EV/EBITDA, margins, ROE, debt, dividends, short interest, analyst targets, next earnings date. Each has its source link and an as-of date. | stockanalysis.com, Yahoo Finance, Finviz, Google Finance, web search |
| **Financials** | 5 fiscal years plus TTM: revenue, profits, EPS, cash flow, balance sheet, margins and growth. Shown as charts and a table. | stockanalysis.com statements, macrotrends, the 10-K |
| **SEC filings** | The latest 40 filings of every type, as EDGAR lists them, plus the last 3 annual reports, 4 quarterly reports and 2 proxies. Each has links to the document and the filing index. | SEC EDGAR |
| **News** | Up to 15 stories from the last 30 days. Each has its outlet, date, link and a neutral one-line summary. | Google News RSS queries (no WebSearch, which can stall) |

There are no API keys and no paid data feeds. The agents run on your existing Claude Code login.

## Run it

You need Python 3.10+, Node 18+ (only to build the UI once), and Claude Code installed and logged in (run `claude` once).

```bash
cd web && npm install && npm run build && cd ..   # build the React app once
python3 -m fundanal serve --open                   # http://localhost:8765
```

From the terminal, without the UI:

```bash
python3 -m fundanal run NVDA                       # all sections, live agent log on stderr
python3 -m fundanal run NVDA --sections filings,news --json > nvda.json
```

Options for both commands: `--model sonnet|opus|haiku|fable` (default `sonnet`), `--effort low…max` (default `medium`), `--timeout SECONDS`. The UI has its own model and effort picker under the gear icon.

For UI development, run `python3 -m fundanal serve` in one terminal and `cd web && npm run dev` in another. Vite hot-reloads the app on http://localhost:5173 and passes `/api` through to the Python server.

**Time and cost:** a full ticker takes about 1–3 minutes with sonnet at medium effort, all four agents in parallel. Claude Code reports roughly $0.50–0.70 of API-equivalent usage per ticker. On a subscription that comes out of your plan's usage. Re-run one section with its ↻ button instead of refreshing everything.

## How it works

```
React app (web/)  ──HTTP + server-sent events──►  Python harness (fundanal/, standard library only)
                                                      │  one thread per section
                                                      ▼
                         claude -p  --tools WebSearch,WebFetch  --permission-mode dontAsk
                                    --json-schema <section schema>  --output-format stream-json
                                                      │  structured JSON + live tool-call stream
                                                      ▼
                         postprocess.py: normalise, build links, cross-check  ──►  data/reports/<TICKER>.json
```

- **Prompts** live in `fundanal/prompts/*.md`. Edit them to change sources or behaviour; `{{ticker}}`-style placeholders are filled at run time.
- **Schemas** (`fundanal/schemas.py`) are passed to `--json-schema`, so every answer comes back as valid JSON in a fixed shape. The metric list is in `fundanal/catalog.py`, and the UI reads it from there too.
- **Locked-down agents.** Each agent can only search and fetch web pages (the news agent can only fetch). It has no shell, no file access and no MCP servers, and it runs in `--safe-mode` from an empty temporary folder. A prompt injection on a fetched page has nothing to act on.
- **The model doesn't write links.** SEC URLs are built from the CIK, accession number and document name. A filing with a malformed accession number is dropped and reported.
- **Cross-checks** (`postprocess.run_checks`) compare figures with each other:
  - market cap against price × shares
  - P/E against price ÷ EPS
  - P/S, dividend yield and net margin against their inputs
  - price against its 52-week range
  - how old the quote is
  - FCF against OCF − capex
  - TTM revenue across sections
  - whether the annual and quarterly reports are present

  Results appear under **Data checks**. When the model's number disagrees with the figure as printed on the page (for example, billions vs trillions), the page's figure wins, and the fix is reported.
- **Provenance.** Every section's footer lists the pages the agent read and the searches it ran.
- **Storage.** The latest report per ticker is in `data/reports/`, and every run is kept in `data/history/<TICKER>/`. If a refresh fails, the last good data stays on screen, marked as stale.

## Configuration

| Environment variable | Default | Meaning |
|---|---|---|
| `FUNDANAL_MODEL` | `sonnet` | Model for the agents |
| `FUNDANAL_EFFORT` | `medium` | Reasoning effort (empty = model default) |
| `FUNDANAL_TIMEOUT` | `360` | Seconds before an agent is stopped |
| `FUNDANAL_MAX_BUDGET_USD` | `2` | Per-agent spending cap passed to `--max-budget-usd` (0 = none) |
| `FUNDANAL_DATA_DIR` | `./data` | Where reports are stored |
| `FUNDANAL_CLAUDE_BIN` | `claude` on PATH | Path to the Claude Code CLI |

The server listens on 127.0.0.1 only. It answers only requests addressed to localhost, and it refuses to start runs for any other web origin.

## Tests

```bash
python3 -m unittest discover -s tests -t .
cd web && npm run typecheck
```

## Caveats

The figures are gathered by AI agents from third-party pages. They can be wrong, stale or blocked: a site can refuse automated reads on any given day. The cross-checks catch internal inconsistencies, not a source that is itself wrong. Use the source links. This is a research aid, not investment advice.
