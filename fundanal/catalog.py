"""The fixed list of metrics the overview agent collects.

The UI reads this list too (served at /api/config), so labels, groups and units live in one place.

Units:
  money            absolute amount in the reporting currency (4.43 trillion -> 4430000000000)
  money_per_share  amount per share
  ratio            a multiple (a P/E of 35.2 -> 35.2)
  percent          percentage points (12.5% -> 12.5)
  shares           absolute share count
  number           plain count
  date             YYYY-MM-DD, carried in `text`
  text             free text, carried in `text`
"""

from __future__ import annotations

GROUPS = [
    "Valuation",
    "Earnings & growth",
    "Margins & returns",
    "Balance sheet",
    "Dividends & buybacks",
    "Shares & trading",
    "Analysts & events",
]

# key, label, group, unit, definition given to the agent
METRICS: list[tuple[str, str, str, str, str]] = [
    ("market_cap", "Market cap", "Valuation", "money", "Equity market value: share price x shares outstanding"),
    ("enterprise_value", "Enterprise value", "Valuation", "money", "Market cap + total debt - cash and investments"),
    ("pe_ttm", "P/E (TTM)", "Valuation", "ratio", "Share price / trailing-twelve-month diluted EPS"),
    ("pe_forward", "Forward P/E", "Valuation", "ratio", "Share price / consensus EPS estimate for the next fiscal year"),
    ("peg", "PEG ratio", "Valuation", "ratio", "P/E divided by expected EPS growth, as the source defines it"),
    ("ps_ttm", "P/S (TTM)", "Valuation", "ratio", "Market cap / trailing-twelve-month revenue"),
    ("pb", "P/B", "Valuation", "ratio", "Share price / book value per share"),
    ("p_fcf", "P/FCF", "Valuation", "ratio", "Market cap / trailing-twelve-month free cash flow"),
    ("ev_ebitda", "EV/EBITDA", "Valuation", "ratio", "Enterprise value / trailing-twelve-month EBITDA"),
    ("ev_sales", "EV/Sales", "Valuation", "ratio", "Enterprise value / trailing-twelve-month revenue"),
    ("revenue_ttm", "Revenue (TTM)", "Earnings & growth", "money", "Trailing-twelve-month revenue"),
    ("revenue_growth", "Revenue growth (YoY)", "Earnings & growth", "percent", "Revenue growth vs a year earlier; say in note whether TTM or last fiscal year"),
    ("net_income_ttm", "Net income (TTM)", "Earnings & growth", "money", "Trailing-twelve-month net income"),
    ("ebitda_ttm", "EBITDA (TTM)", "Earnings & growth", "money", "Trailing-twelve-month EBITDA"),
    ("eps_ttm", "EPS (TTM, diluted)", "Earnings & growth", "money_per_share", "Trailing-twelve-month diluted earnings per share"),
    ("eps_growth", "EPS growth (YoY)", "Earnings & growth", "percent", "Diluted EPS growth vs a year earlier; say in note whether TTM or last fiscal year"),
    ("fcf_ttm", "Free cash flow (TTM)", "Earnings & growth", "money", "Operating cash flow - capital expenditure, trailing twelve months"),
    ("gross_margin", "Gross margin", "Margins & returns", "percent", "Gross profit / revenue, TTM"),
    ("operating_margin", "Operating margin", "Margins & returns", "percent", "Operating income / revenue, TTM"),
    ("net_margin", "Net margin", "Margins & returns", "percent", "Net income / revenue, TTM"),
    ("roe", "Return on equity", "Margins & returns", "percent", "Net income / shareholders' equity"),
    ("roa", "Return on assets", "Margins & returns", "percent", "Net income / total assets"),
    ("roic", "Return on invested capital", "Margins & returns", "percent", "As the source defines it"),
    ("cash", "Cash & investments", "Balance sheet", "money", "Cash, equivalents and short-term investments, latest balance sheet"),
    ("total_debt", "Total debt", "Balance sheet", "money", "Short- plus long-term debt, latest balance sheet"),
    ("net_cash", "Net cash (debt)", "Balance sheet", "money", "Cash and investments - total debt; negative means net debt"),
    ("debt_to_equity", "Debt / equity", "Balance sheet", "ratio", "Total debt / shareholders' equity"),
    ("current_ratio", "Current ratio", "Balance sheet", "ratio", "Current assets / current liabilities"),
    ("book_value_per_share", "Book value / share", "Balance sheet", "money_per_share", "Shareholders' equity / shares outstanding"),
    ("dividend_yield", "Dividend yield", "Dividends & buybacks", "percent", "Annual dividend per share / share price (0 if the company pays none)"),
    ("dividend_per_share", "Dividend / share (annual)", "Dividends & buybacks", "money_per_share", "Annual (forward or trailing) dividend per share"),
    ("payout_ratio", "Payout ratio", "Dividends & buybacks", "percent", "Dividends / net income"),
    ("buyback_yield", "Buyback yield", "Dividends & buybacks", "percent", "Net share reduction over the last year; negative means dilution"),
    ("ex_dividend_date", "Ex-dividend date", "Dividends & buybacks", "date", "Most recent or next ex-dividend date"),
    ("shares_outstanding", "Shares outstanding", "Shares & trading", "shares", "Total shares outstanding (all classes)"),
    ("float_shares", "Float", "Shares & trading", "shares", "Shares available to trade"),
    ("short_float", "Short interest (% float)", "Shares & trading", "percent", "Shares sold short / float"),
    ("avg_volume", "Avg. daily volume", "Shares & trading", "shares", "Average daily trading volume (say the window in note)"),
    ("beta", "Beta", "Shares & trading", "ratio", "Beta vs the market (say the window in note, e.g. 5Y monthly)"),
    ("high_52w", "52-week high", "Shares & trading", "money_per_share", "Highest price in the last 52 weeks"),
    ("low_52w", "52-week low", "Shares & trading", "money_per_share", "Lowest price in the last 52 weeks"),
    ("change_52w", "52-week change", "Shares & trading", "percent", "Share price change over the last 52 weeks"),
    ("analyst_target", "Analyst price target", "Analysts & events", "money_per_share", "Average analyst 12-month price target"),
    ("analyst_consensus", "Analyst consensus", "Analysts & events", "text", "Consensus rating exactly as the source states it, e.g. Buy"),
    ("analyst_count", "Analysts covering", "Analysts & events", "number", "Number of analysts behind the target or rating"),
    ("next_earnings_date", "Next earnings date", "Analysts & events", "date", "Next scheduled earnings release"),
]

METRIC_KEYS = [m[0] for m in METRICS]
METRIC_UNITS = {m[0]: m[3] for m in METRICS}


def metrics_for_ui() -> list[dict]:
    return [
        {"key": k, "label": label, "group": group, "unit": unit, "definition": definition}
        for k, label, group, unit, definition in METRICS
    ]


def metrics_for_prompt() -> str:
    return "\n".join(f"- `{k}` ({unit}): {label}. {definition}." for k, label, _g, unit, definition in METRICS)
