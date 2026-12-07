"""JSON Schemas passed to `claude -p --json-schema`. Claude Code makes the agent's final answer match them."""

from __future__ import annotations

from .catalog import METRIC_KEYS

STR = {"type": "string"}
NSTR = {"type": ["string", "null"]}
NNUM = {"type": ["number", "null"]}


def _obj(props: dict, required: list[str]) -> dict:
    return {"type": "object", "properties": props, "required": required}


OVERVIEW = _obj(
    {
        "company": _obj(
            {
                "name": STR,
                "ticker": STR,
                "exchange": NSTR,
                "cik": NSTR,
                "sector": NSTR,
                "industry": NSTR,
                "country": NSTR,
                "headquarters": NSTR,
                "ceo": NSTR,
                "employees": NNUM,
                "founded": NSTR,
                "ipo_date": NSTR,
                "fiscal_year_end": NSTR,
                "website": NSTR,
                "investor_relations_url": NSTR,
                "description": NSTR,
                "source_url": NSTR,
            },
            ["name", "ticker", "exchange", "sector", "industry", "description", "source_url"],
        ),
        "quote": _obj(
            {
                "price": NNUM,
                "currency": STR,
                "change": NNUM,
                "change_pct": NNUM,
                "as_of": NSTR,
                "source_url": NSTR,
            },
            ["price", "currency", "change_pct", "as_of", "source_url"],
        ),
        "metrics": {
            "type": "array",
            "items": _obj(
                {
                    "key": {"type": "string", "enum": METRIC_KEYS},
                    "value": NNUM,
                    "text": NSTR,
                    "display": NSTR,
                    "as_of": NSTR,
                    "source_url": NSTR,
                    "note": NSTR,
                },
                ["key", "value", "display", "source_url"],
            ),
        },
        "notes": NSTR,
    },
    ["company", "quote", "metrics"],
)

FILINGS = _obj(
    {
        "company_name": STR,
        "cik": STR,
        "filings": {
            "type": "array",
            "items": _obj(
                {
                    "form": STR,
                    "filing_date": STR,
                    "report_date": NSTR,
                    "accession_number": STR,
                    "primary_document": NSTR,
                    "description": NSTR,
                    "items": NSTR,
                },
                ["form", "filing_date", "accession_number", "primary_document"],
            ),
        },
        "notes": NSTR,
    },
    ["company_name", "cik", "filings"],
)

NEWS_CATEGORIES = [
    "earnings",
    "guidance",
    "product",
    "deal",
    "legal_regulatory",
    "management",
    "analyst",
    "capital_return",
    "market_move",
    "other",
]

NEWS = _obj(
    {
        "items": {
            "type": "array",
            "items": _obj(
                {
                    "title": STR,
                    "source": STR,
                    "published": NSTR,
                    "url": STR,
                    "summary": STR,
                    "category": {"type": "string", "enum": NEWS_CATEGORIES},
                },
                ["title", "source", "published", "url", "summary", "category"],
            ),
        },
        "notes": NSTR,
    },
    ["items"],
)

FINANCIAL_FIELDS = [
    "revenue",
    "gross_profit",
    "operating_income",
    "net_income",
    "eps_diluted",
    "operating_cash_flow",
    "capex",
    "free_cash_flow",
    "cash_and_investments",
    "total_debt",
    "shareholders_equity",
    "shares_diluted",
]

FINANCIALS = _obj(
    {
        "currency": STR,
        "fiscal_year_end": NSTR,
        "periods": {
            "type": "array",
            "items": _obj(
                {
                    "label": STR,
                    "kind": {"type": "string", "enum": ["annual", "ttm"]},
                    "period_end": NSTR,
                    **{f: NNUM for f in FINANCIAL_FIELDS},
                },
                ["label", "kind", "period_end", "revenue", "net_income"],
            ),
        },
        "source_urls": {"type": "array", "items": STR},
        "notes": NSTR,
    },
    ["currency", "periods", "source_urls"],
)
