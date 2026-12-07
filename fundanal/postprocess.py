"""Deterministic clean-up of what the agents return.

The agents gather; this module doesn't trust them blindly. It normalises numbers and dates, builds every SEC link
from identifiers instead of using URLs the model wrote, labels filing types, removes duplicates and works out
derived figures. `run_checks` then cross-checks figures against each other, e.g. P/E against price / EPS.
"""

from __future__ import annotations

import datetime as dt
import math
import re
from urllib.parse import urlparse

from .catalog import METRIC_KEYS, METRIC_UNITS
from .schemas import FINANCIAL_FIELDS

# ---------------------------------------------------------------- numbers & dates

_SCALE = {
    "": 1.0,
    "k": 1e3, "thousand": 1e3,
    "m": 1e6, "mm": 1e6, "mn": 1e6, "mil": 1e6, "million": 1e6,
    "b": 1e9, "bn": 1e9, "billion": 1e9,
    "t": 1e12, "tn": 1e12, "trillion": 1e12,
}  # fmt: skip
_DISPLAY_RE = re.compile(
    r"^\(?\s*([-+])?\s*(?:us|ca|a|hk|nt)?[$€£¥₹]?\s*([-+])?\s*(\d[\d,]*(?:\.\d+)?|\.\d+)\s*([a-z]*)\s*(%)?\s*\)?$"
)


def parse_display(text) -> float | None:
    """'$4.43T' -> 4.43e12, '12.5%' -> 12.5, '(1.2B)' -> -1.2e9, '35.2x' -> 35.2. None when it isn't a plain figure."""
    if text is None:
        return None
    if isinstance(text, (int, float)) and not isinstance(text, bool):
        return float(text) if math.isfinite(text) else None
    s = str(text).strip().lower().replace("−", "-").replace("×", "x")
    if not s or s in {"-", "--", "n/a", "na", "none", "null"}:
        return None
    s = re.sub(r"(?<=[\d\s])x$", "", s)  # multiples: "35.2x"
    m = _DISPLAY_RE.match(s)
    if not m:
        return None
    sign1, sign2, digits, suffix, _pct = m.groups()
    if suffix not in _SCALE:
        return None
    value = float(digits.replace(",", "")) * _SCALE[suffix]
    negative = s.startswith("(") and s.endswith(")") or "-" in (sign1 or "", sign2 or "")
    return -value if negative else value


def as_number(value) -> float | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return float(value) if math.isfinite(value) else None
    return parse_display(value)


def norm_date(value) -> str | None:
    """Accepts 2026-12-04, 2026-12-04T10:00:00Z or 20261204; returns YYYY-MM-DD or None."""
    if not value:
        return None
    s = str(value).strip()
    m = re.match(r"^(\d{4})-?(\d{2})-?(\d{2})", s)
    if not m:
        # "Dec 4, 2026", "December 4, 2026", "4 Dec 2026", "Fri, 04 Dec 2026 14:00:00 GMT"
        words = re.match(r"^(?:[A-Za-z]{3},\s*)?(\d{1,2}\s+[A-Za-z]+\s+\d{4}|[A-Za-z]+\.?\s+\d{1,2},?\s+\d{4})", s)
        if not words:
            return None
        text = words[1].replace(".", "").replace(",", "")
        for fmt in ("%b %d %Y", "%B %d %Y", "%d %b %Y", "%d %B %Y"):
            try:
                return dt.datetime.strptime(text, fmt).date().isoformat()
            except ValueError:
                continue
        return None
    try:
        return dt.date(int(m[1]), int(m[2]), int(m[3])).isoformat()
    except ValueError:
        return None


def clean_str(value, limit: int = 2000) -> str | None:
    if value is None:
        return None
    s = " ".join(str(value).split())
    return s[:limit] if s else None


def clean_url(value) -> str | None:
    s = clean_str(value, 2000)
    if not s:
        return None
    p = urlparse(s)
    if p.scheme not in ("http", "https") or not p.netloc:
        return None
    return s


def close(a: float, b: float, rel: float) -> bool:
    if a == b:
        return True
    denom = max(abs(a), abs(b))
    return denom > 0 and abs(a - b) / denom <= rel


# ---------------------------------------------------------------- overview


def process_overview(data: dict, ctx: dict) -> dict:
    company = data.get("company") or {}
    quote = data.get("quote") or {}
    out_company = {k: clean_str(v) if not isinstance(v, (int, float)) else v for k, v in company.items()}
    out_company["employees"] = as_number(company.get("employees"))
    out_company["website"] = clean_url(company.get("website"))
    out_company["investor_relations_url"] = clean_url(company.get("investor_relations_url"))
    out_company["source_url"] = clean_url(company.get("source_url"))
    out_company["cik"] = norm_cik(company.get("cik"))
    out_company["ticker"] = clean_str(company.get("ticker")) or ctx["ticker"]

    out_quote = {
        "price": as_number(quote.get("price")),
        "currency": (clean_str(quote.get("currency")) or "USD").upper()[:5],
        "change": as_number(quote.get("change")),
        "change_pct": as_number(quote.get("change_pct")),
        "as_of": clean_str(quote.get("as_of"), 80),
        "source_url": clean_url(quote.get("source_url")),
    }

    metrics: dict[str, dict] = {}
    adjustments: list[dict] = []
    for raw in data.get("metrics") or []:
        key = raw.get("key")
        if key not in METRIC_UNITS:
            continue
        unit = METRIC_UNITS[key]
        entry = {
            "value": None,
            "text": clean_str(raw.get("text"), 200),
            "display": clean_str(raw.get("display"), 60),
            "as_of": norm_date(raw.get("as_of")) or clean_str(raw.get("as_of"), 40),
            "source_url": clean_url(raw.get("source_url")),
            "note": clean_str(raw.get("note"), 300),
        }
        if unit in ("date", "text"):
            if unit == "date":
                entry["text"] = norm_date(entry["text"]) or norm_date(entry["display"]) or entry["text"]
            entry["value"] = None
        else:
            value = as_number(raw.get("value"))
            shown = parse_display(entry["display"])
            # The display string is copied from the page; the value is the model's conversion of it. A mismatch is
            # usually a scale slip (billions vs trillions, 0.125 vs 12.5%), so the parsed display wins.
            if shown is not None and value is not None and not close(value, shown, 0.02):
                adjustments.append({"key": key, "model_value": value, "display": entry["display"], "used": shown})
                value = shown
            elif value is None and shown is not None:
                value = shown
            entry["value"] = value
        if key in metrics and metrics[key]["value"] is not None:
            continue  # keep the first non-empty entry
        metrics[key] = entry

    for key in METRIC_KEYS:
        metrics.setdefault(key, {"value": None, "text": None, "display": None, "as_of": None, "source_url": None, "note": None})

    _derive(metrics, out_quote["price"])
    return {
        "company": out_company,
        "quote": out_quote,
        "metrics": metrics,
        "adjustments": adjustments,
        "notes": clean_str(data.get("notes")),
    }


def _derive(metrics: dict, price: float | None) -> None:
    """Fill a few gaps from figures we do have, marked as computed by fundanal."""

    def val(key):
        return metrics[key]["value"]

    def put(key, value, how):
        if value is None or not math.isfinite(value) or metrics[key]["value"] is not None:
            return
        metrics[key].update(value=value, derived=True, note=f"Computed by fundanal: {how}")

    shares, eps, rev, cap = val("shares_outstanding"), val("eps_ttm"), val("revenue_ttm"), val("market_cap")
    if price and shares:
        put("market_cap", price * shares, "price x shares outstanding")
        cap = val("market_cap")
    if price and eps and eps > 0:
        put("pe_ttm", price / eps, "price / EPS (TTM)")
    if cap and rev:
        put("ps_ttm", cap / rev, "market cap / revenue (TTM)")
    if price and val("dividend_per_share") is not None:
        put("dividend_yield", val("dividend_per_share") / price * 100, "dividend per share / price")
    if val("cash") is not None and val("total_debt") is not None:
        put("net_cash", val("cash") - val("total_debt"), "cash - total debt")
    if rev and val("net_income_ttm") is not None:
        put("net_margin", val("net_income_ttm") / rev * 100, "net income / revenue")


# ---------------------------------------------------------------- filings

FORM_LABELS = {
    "10-K": "Annual report",
    "10-K405": "Annual report",
    "10-KT": "Transition annual report",
    "20-F": "Annual report (foreign issuer)",
    "40-F": "Annual report (Canadian issuer)",
    "10-Q": "Quarterly report",
    "10-QT": "Transition quarterly report",
    "8-K": "Current report",
    "6-K": "Current report (foreign issuer)",
    "DEF 14A": "Proxy statement",
    "DEFA14A": "Additional proxy materials",
    "DEFM14A": "Merger proxy statement",
    "PRE 14A": "Preliminary proxy statement",
    "DEF 14C": "Information statement",
    "ARS": "Annual report to shareholders",
    "3": "Initial insider ownership",
    "4": "Insider transaction",
    "5": "Annual insider ownership",
    "144": "Notice of proposed sale of restricted stock",
    "SC 13G": "Passive 5%+ ownership",
    "SC 13D": "Active 5%+ ownership",
    "SCHEDULE 13G": "Passive 5%+ ownership",
    "SCHEDULE 13D": "Active 5%+ ownership",
    "13F-HR": "Institutional holdings report",
    "S-1": "Registration statement",
    "S-3": "Shelf registration",
    "S-3ASR": "Automatic shelf registration",
    "S-4": "Registration (merger or exchange)",
    "S-8": "Employee stock plan registration",
    "F-1": "Registration statement (foreign issuer)",
    "F-3": "Shelf registration (foreign issuer)",
    "FWP": "Free writing prospectus",
    "NT 10-K": "Notice of late annual report",
    "NT 10-Q": "Notice of late quarterly report",
    "11-K": "Employee benefit plan annual report",
    "SD": "Specialized disclosure (conflict minerals)",
    "CORRESP": "Company letter to SEC staff",
    "UPLOAD": "SEC staff letter",
    "CERT": "Exchange listing certification",
    "8-A12B": "Registration of a class of securities",
    "25-NSE": "Security removed from exchange listing (often a matured note)",
    "IRANNOTICE": "Iran-related activity notice",
}

EIGHT_K_ITEMS = {
    "1.01": "Material agreement",
    "1.02": "Termination of a material agreement",
    "1.03": "Bankruptcy or receivership",
    "1.05": "Material cybersecurity incident",
    "2.01": "Acquisition or disposal of assets",
    "2.02": "Results of operations (earnings)",
    "2.03": "New financial obligation",
    "2.04": "Acceleration of an obligation",
    "2.05": "Exit or disposal costs",
    "2.06": "Material impairment",
    "3.01": "Listing-rule notice or delisting",
    "3.02": "Unregistered sale of equity",
    "3.03": "Change to security holders' rights",
    "4.01": "Change of auditor",
    "4.02": "Prior financials no longer reliable",
    "5.01": "Change in control",
    "5.02": "Director or officer change; compensation",
    "5.03": "Charter or bylaw amendment",
    "5.05": "Code of ethics change",
    "5.07": "Shareholder vote results",
    "5.08": "Shareholder director nominations",
    "7.01": "Regulation FD disclosure",
    "8.01": "Other events",
    "9.01": "Financial statements and exhibits",
}

CATEGORIES = [
    ("annual", "Annual reports"),
    ("quarterly", "Quarterly reports"),
    ("current", "Current reports"),
    ("proxy", "Proxy"),
    ("insider", "Insider"),
    ("ownership", "Ownership"),
    ("offering", "Offerings"),
    ("other", "Other"),
]


def form_category(form: str) -> str:
    f = form.upper().strip()
    base = f[:-2] if f.endswith("/A") else f
    if base in {"10-K", "10-K405", "10-KT", "20-F", "40-F"}:
        return "annual"
    if base in {"10-Q", "10-QT"}:
        return "quarterly"
    if base in {"8-K", "6-K", "8-K12B", "8-K12G3"}:
        return "current"
    if base.startswith(("DEF", "PRE 14", "PREM14", "PRER14", "DFAN14", "PX14A6")) or base == "ARS":
        return "proxy"
    if base in {"3", "4", "5", "144"}:
        return "insider"
    if base.startswith(("SC 13", "SCHEDULE 13", "13F", "SC TO", "13G", "13D")):
        return "ownership"
    if base.startswith(("S-", "F-1", "F-3", "F-4", "424", "FWP", "POS AM", "POSASR", "RW")):
        return "offering"
    return "other"


def form_label(form: str) -> str:
    f = form.upper().strip()
    if f.endswith("/A"):
        base = FORM_LABELS.get(f[:-2])
        return f"{base} (amendment)" if base else "Amendment"
    if f.startswith("424B"):
        return "Prospectus"
    return FORM_LABELS.get(f, "")


def norm_cik(value) -> str | None:
    digits = re.sub(r"\D", "", str(value or ""))
    if not digits or len(digits) > 10 or int(digits) == 0:
        return None
    return digits.zfill(10)


def norm_accession(value) -> str | None:
    digits = re.sub(r"\D", "", str(value or ""))
    if len(digits) != 18:
        return None
    return f"{digits[:10]}-{digits[10:12]}-{digits[12:]}"


_DOC_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._\-/]*$")


def norm_document(value, accession_digits: str) -> str | None:
    s = clean_str(value, 300)
    if not s:
        return None
    if "/Archives/edgar/data/" in s:  # the model passed a full URL; keep only the part after the filing folder
        _, _, rest = s.partition(f"/{accession_digits}/")
        s = rest
    s = s.lstrip("/")
    if not s or ".." in s or not _DOC_RE.match(s) or s.endswith("-index.htm"):
        return None
    return s


def edgar_links(cik10: str) -> dict:
    cik_int = int(cik10)
    return {
        "company_filings": f"https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK={cik10}&type=&dateb=&owner=include&count=40",
        "edgar_browse": f"https://www.sec.gov/edgar/browse/?CIK={cik_int}",
        "full_text_search": f"https://www.sec.gov/edgar/search/#/ciks={cik10}",
        "insider_transactions": f"https://www.sec.gov/cgi-bin/own-disp?action=getissuer&CIK={cik10}",
    }


def process_filings(data: dict, ctx: dict) -> dict:
    cik10 = norm_cik(data.get("cik"))
    rows: list[dict] = []
    dropped: list[str] = []
    seen: set[str] = set()
    for raw in data.get("filings") or []:
        form = clean_str(raw.get("form"), 30)
        acc = norm_accession(raw.get("accession_number"))
        filed = norm_date(raw.get("filing_date"))
        if not form or not acc or not filed:
            dropped.append(f"{raw.get('form')} {raw.get('filing_date')} {raw.get('accession_number')}")
            continue
        if acc in seen:
            continue
        seen.add(acc)
        acc_digits = acc.replace("-", "")
        row = {
            "form": form,
            "category": form_category(form),
            "label": form_label(form),
            "filing_date": filed,
            "report_date": norm_date(raw.get("report_date")),
            "accession_number": acc,
            "description": clean_str(raw.get("description"), 300),
            "items": None,
            "item_labels": [],
            "index_url": None,
            "document_url": None,
        }
        items = re.findall(r"\d+\.\d{2}", str(raw.get("items") or ""))
        if items:
            row["items"] = ",".join(items)
            row["item_labels"] = [EIGHT_K_ITEMS.get(i, f"Item {i}") for i in items]
        if cik10:
            folder = f"https://www.sec.gov/Archives/edgar/data/{int(cik10)}/{acc_digits}/"
            row["index_url"] = f"{folder}{acc}-index.htm"
            doc = norm_document(raw.get("primary_document"), acc_digits)
            if doc:
                row["document_url"] = folder + doc
        rows.append(row)
    rows.sort(key=lambda r: (r["filing_date"], r["accession_number"]), reverse=True)
    return {
        "company_name": clean_str(data.get("company_name")),
        "cik": cik10,
        "links": edgar_links(cik10) if cik10 else {},
        "filings": rows,
        "categories": [{"key": k, "label": label} for k, label in CATEGORIES],
        "dropped": dropped,
        "notes": clean_str(data.get("notes")),
    }


# ---------------------------------------------------------------- news


def _url_key(url: str) -> str:
    p = urlparse(url)
    return f"{p.netloc.removeprefix('www.').lower()}{p.path.rstrip('/')}"


def process_news(data: dict, ctx: dict) -> dict:
    today = dt.date.fromisoformat(ctx["today"])
    window_start = today - dt.timedelta(days=ctx.get("news_days", 30))
    items: list[dict] = []
    seen_urls: set[str] = set()
    seen_titles: set[str] = set()
    for raw in data.get("items") or []:
        url = clean_url(raw.get("url"))
        title = clean_str(raw.get("title"), 400)
        if not url or not title:
            continue
        title_key = re.sub(r"\W+", " ", title.lower()).strip()
        if _url_key(url) in seen_urls or title_key in seen_titles:
            continue
        seen_urls.add(_url_key(url))
        seen_titles.add(title_key)
        published = norm_date(raw.get("published"))
        flag = None
        if published:
            day = dt.date.fromisoformat(published)
            if day > today + dt.timedelta(days=1):
                flag, published = "future_date", None
            elif day < window_start:
                flag = "older"
        items.append(
            {
                "title": title,
                "source": clean_str(raw.get("source"), 120) or urlparse(url).netloc.removeprefix("www."),
                "published": published,
                "url": url,
                "host": urlparse(url).netloc.removeprefix("www."),
                "summary": clean_str(raw.get("summary"), 800),
                "category": raw.get("category") or "other",
                "flag": flag,
            }
        )
    items.sort(key=lambda i: i["published"] or "", reverse=True)
    return {"items": items, "window_days": ctx.get("news_days", 30), "notes": clean_str(data.get("notes"))}


# ---------------------------------------------------------------- financials


def process_financials(data: dict, ctx: dict) -> dict:
    periods: list[dict] = []
    seen: set[tuple] = set()
    for raw in data.get("periods") or []:
        kind = raw.get("kind") if raw.get("kind") in ("annual", "ttm") else "annual"
        label = clean_str(raw.get("label"), 20) or ("TTM" if kind == "ttm" else "")
        end = norm_date(raw.get("period_end"))
        key = (kind, end or label)
        if key in seen:
            continue
        seen.add(key)
        p = {"label": label, "kind": kind, "period_end": end}
        for f in FINANCIAL_FIELDS:
            p[f] = as_number(raw.get(f))
        if p["capex"] is not None:
            p["capex"] = abs(p["capex"])
        if p["free_cash_flow"] is None and p["operating_cash_flow"] is not None and p["capex"] is not None:
            p["free_cash_flow"] = p["operating_cash_flow"] - p["capex"]
            p["fcf_derived"] = True
        periods.append(p)

    annual = sorted((p for p in periods if p["kind"] == "annual"), key=lambda p: p["period_end"] or p["label"])
    ttm = [p for p in periods if p["kind"] == "ttm"][:1]
    if ttm and annual and ttm[0]["period_end"] and ttm[0]["period_end"] == annual[-1]["period_end"]:
        ttm = []  # the latest fiscal year *is* the trailing twelve months; don't show it twice
    ordered = annual + ttm
    prev = None
    for p in ordered:
        rev = p["revenue"]
        for name, num in (("gross_margin", "gross_profit"), ("operating_margin", "operating_income"),
                          ("net_margin", "net_income"), ("fcf_margin", "free_cash_flow")):  # fmt: skip
            p[name] = p[num] / rev * 100 if rev and p[num] is not None else None
        if p["kind"] == "annual" and prev is not None:
            p["revenue_growth"] = _growth(p["revenue"], prev["revenue"])
            p["eps_growth"] = _growth(p["eps_diluted"], prev["eps_diluted"])
            p["net_income_growth"] = _growth(p["net_income"], prev["net_income"])
        else:
            p["revenue_growth"] = p["eps_growth"] = p["net_income_growth"] = None
        if p["kind"] == "annual":
            prev = p
    return {
        "currency": (clean_str(data.get("currency")) or "USD").upper()[:5],
        "fiscal_year_end": clean_str(data.get("fiscal_year_end"), 60),
        "periods": ordered,
        "source_urls": [u for u in (clean_url(x) for x in data.get("source_urls") or []) if u],
        "notes": clean_str(data.get("notes")),
    }


def _growth(cur, prev):
    if cur is None or prev is None or prev <= 0:
        return None
    return (cur - prev) / prev * 100


# ---------------------------------------------------------------- cross-checks


def _check(checks, cid, status, section, title, detail):
    checks.append({"id": cid, "status": status, "section": section, "title": title, "detail": detail})


def _fmt(x: float) -> str:
    for scale, suffix in ((1e12, "T"), (1e9, "B"), (1e6, "M")):
        if abs(x) >= scale:
            return f"{x / scale:.2f}{suffix}"
    return f"{x:,.2f}"


def run_checks(report: dict, today: str) -> list[dict]:
    """Cross-checks between figures. Each one passes, warns, or is skipped when inputs are missing."""
    checks: list[dict] = []
    sections = report.get("sections", {})
    ov = (sections.get("overview") or {}).get("data")
    fi = (sections.get("filings") or {}).get("data")
    nw = (sections.get("news") or {}).get("data")
    fn = (sections.get("financials") or {}).get("data")

    if ov:
        m = {k: v["value"] for k, v in ov["metrics"].items()}
        price = ov["quote"]["price"]

        def ratio_check(cid, title, actual, expected, tol, how):
            if actual is None or expected is None or expected == 0:
                return
            ok = close(actual, expected, tol)
            _check(checks, cid, "pass" if ok else "warn", "overview", title,
                   f"Reported {_fmt(actual)}; {how} = {_fmt(expected)} ({(actual / expected - 1) * 100:+.1f}%)")  # fmt: skip

        if price and m["shares_outstanding"]:
            ratio_check("mcap", "Market cap ≈ price × shares", m["market_cap"], price * m["shares_outstanding"], 0.15,
                        "price × shares")  # fmt: skip
        if price and m["eps_ttm"] and m["eps_ttm"] > 0:
            ratio_check("pe", "P/E ≈ price ÷ EPS (TTM)", m["pe_ttm"], price / m["eps_ttm"], 0.12, "price ÷ EPS")
        if m["market_cap"] and m["revenue_ttm"]:
            ratio_check("ps", "P/S ≈ market cap ÷ revenue", m["ps_ttm"], m["market_cap"] / m["revenue_ttm"], 0.15,
                        "market cap ÷ revenue")  # fmt: skip
        if price and m["dividend_per_share"]:
            ratio_check("dy", "Dividend yield ≈ dividend ÷ price", m["dividend_yield"],
                        m["dividend_per_share"] / price * 100, 0.2, "dividend ÷ price")  # fmt: skip
        if m["revenue_ttm"] and m["net_income_ttm"] is not None and m["net_margin"] is not None:
            expected = m["net_income_ttm"] / m["revenue_ttm"] * 100
            ok = abs(m["net_margin"] - expected) <= max(1.0, abs(expected) * 0.1)
            _check(checks, "nm", "pass" if ok else "warn", "overview", "Net margin ≈ net income ÷ revenue",
                   f"Reported {m['net_margin']:.1f}%; computed {expected:.1f}%")  # fmt: skip
        if price and m["high_52w"] and m["low_52w"]:
            ok = m["low_52w"] * 0.97 <= price <= m["high_52w"] * 1.03
            _check(checks, "range", "pass" if ok else "warn", "overview", "Price inside the 52-week range",
                   f"Price {price:,.2f}; range {m['low_52w']:,.2f} to {m['high_52w']:,.2f}")  # fmt: skip
        as_of = norm_date(ov["quote"]["as_of"])
        if as_of:
            age = (dt.date.fromisoformat(today) - dt.date.fromisoformat(as_of)).days
            _check(checks, "quote_age", "pass" if age <= 4 else "warn", "overview", "Share price is recent",
                   f"Quote dated {as_of} ({age} day{'s' if age != 1 else ''} old)")  # fmt: skip
        elif price is None:
            _check(checks, "quote_age", "warn", "overview", "Share price found", "No share price was found")
        for adj in ov.get("adjustments", []):
            _check(checks, f"adj_{adj['key']}", "info", "overview", f"Unit fix: {adj['key']}",
                   f"Model's value {adj['model_value']:g} disagreed with the page's \"{adj['display']}\"; "
                   f"using {adj['used']:g}")  # fmt: skip

    if fi:
        rows = fi["filings"]
        if not fi["cik"]:
            _check(checks, "cik", "warn", "filings", "CIK found", "No valid CIK, so filing links couldn't be built")
        annual = [r for r in rows if r["category"] == "annual"]
        quarterly = [r for r in rows if r["category"] == "quarterly"]
        _check(checks, "annual", "pass" if annual else "warn", "filings", "Annual report listed",
               f"Latest: {annual[0]['form']} filed {annual[0]['filing_date']}" if annual else "No 10-K / 20-F / 40-F in the list")  # fmt: skip
        if annual and annual[0]["form"].startswith("10-K"):
            _check(checks, "quarterly", "pass" if quarterly else "warn", "filings", "Quarterly report listed",
                   f"Latest: 10-Q filed {quarterly[0]['filing_date']}" if quarterly else "No 10-Q in the list")  # fmt: skip
        future = [r for r in rows if r["filing_date"] > today]
        if future:
            _check(checks, "filing_dates", "warn", "filings", "No filing dates in the future",
                   f"{len(future)} filing(s) dated after today")  # fmt: skip
        if fi.get("dropped"):
            _check(checks, "dropped", "warn", "filings", "All filings had valid identifiers",
                   f"{len(fi['dropped'])} row(s) dropped for a bad accession number or date")  # fmt: skip
        no_doc = sum(1 for r in rows if not r["document_url"])
        if rows and no_doc:
            _check(checks, "docs", "info", "filings", "Document links",
                   f"{no_doc} of {len(rows)} filings link to the EDGAR index page only")  # fmt: skip
        if ov and ov["company"].get("cik") and fi["cik"] and ov["company"]["cik"] != fi["cik"]:
            _check(checks, "cik_match", "warn", "filings", "Profile and EDGAR agree on the CIK",
                   f"Profile says {ov['company']['cik']}, EDGAR says {fi['cik']}")  # fmt: skip

    if nw:
        n = len(nw["items"])
        undated = sum(1 for i in nw["items"] if not i["published"])
        flagged = sum(1 for i in nw["items"] if i["flag"] == "future_date")
        _check(checks, "news_count", "pass" if n else "warn", "news", "News found", f"{n} stories, {undated} undated")
        if flagged:
            _check(checks, "news_dates", "warn", "news", "News dates plausible", f"{flagged} future-dated item(s)")

    if fn:
        for p in fn["periods"]:
            ocf, capex, fcf = p["operating_cash_flow"], p["capex"], p["free_cash_flow"]
            if None not in (ocf, capex, fcf) and not p.get("fcf_derived") and not close(fcf, ocf - capex, 0.05):
                _check(checks, f"fcf_{p['label']}", "warn", "financials", f"{p['label']}: FCF ≈ OCF − capex",
                       f"FCF {_fmt(fcf)} vs {_fmt(ocf)} − {_fmt(capex)} = {_fmt(ocf - capex)}")  # fmt: skip
        ttm = next((p for p in fn["periods"] if p["kind"] == "ttm"), None)
        if ov and ttm and ttm["revenue"] and ov["metrics"]["revenue_ttm"]["value"]:
            a, b = ov["metrics"]["revenue_ttm"]["value"], ttm["revenue"]
            _check(checks, "rev_xcheck", "pass" if close(a, b, 0.05) else "warn", "financials",
                   "TTM revenue agrees across sections", f"Metrics {_fmt(a)} vs statements {_fmt(b)}")  # fmt: skip
    return checks
