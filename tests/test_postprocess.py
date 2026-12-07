import unittest

from fundanal import postprocess as pp
from fundanal.catalog import METRIC_KEYS
from fundanal.claude_runner import AgentProcess, _json_from_text
from fundanal.sections import SECTIONS, render_prompt

CTX = {"ticker": "TEST", "today": "2026-12-07", "news_days": 30}


class ParseDisplay(unittest.TestCase):
    def test_scales_and_signs(self):
        cases = {
            "$4.43T": 4.43e12,
            "391.04B": 391.04e9,
            "12.5%": 12.5,
            "35.2x": 35.2,
            "(1.2B)": -1.2e9,
            "-0.5%": -0.5,
            "−2.1M": -2.1e6,
            "1,234.5": 1234.5,
            "4.43 trillion": 4.43e12,
            "US$12.30": 12.3,
        }
        for text, want in cases.items():
            with self.subTest(text=text):
                self.assertAlmostEqual(pp.parse_display(text), want, delta=abs(want) * 1e-9)

    def test_not_a_number(self):
        for text in (None, "", "n/a", "-", "Buy", "35.2 (TTM)", "Jan 28, 2027"):
            self.assertIsNone(pp.parse_display(text))


class Dates(unittest.TestCase):
    def test_formats(self):
        self.assertEqual(pp.norm_date("2026-12-04"), "2026-12-04")
        self.assertEqual(pp.norm_date("2026-12-04T10:00:00Z"), "2026-12-04")
        self.assertEqual(pp.norm_date("20261204"), "2026-12-04")
        self.assertEqual(pp.norm_date("Dec 4, 2026"), "2026-12-04")
        self.assertEqual(pp.norm_date("January 28, 2027"), "2027-01-28")
        self.assertEqual(pp.norm_date("Fri, 04 Dec 2026 14:00:00 GMT"), "2026-12-04")
        self.assertIsNone(pp.norm_date("soon"))
        self.assertIsNone(pp.norm_date("2026-02-30"))


class Overview(unittest.TestCase):
    def data(self, metrics):
        return {
            "company": {"name": "Test Co", "ticker": "TEST", "cik": "320193", "website": "javascript:alert(1)"},
            "quote": {"price": 100.0, "currency": "usd", "as_of": "2026-12-07", "source_url": "https://example.com"},
            "metrics": metrics,
        }

    def test_display_wins_on_scale_slip(self):
        out = pp.process_overview(
            self.data([{"key": "market_cap", "value": 4.43e9, "display": "$4.43T", "source_url": "https://x.test"}]), CTX
        )
        self.assertEqual(out["metrics"]["market_cap"]["value"], 4.43e12)
        self.assertEqual(out["adjustments"][0]["key"], "market_cap")

    def test_percent_fraction_fixed(self):
        out = pp.process_overview(self.data([{"key": "net_margin", "value": 0.125, "display": "12.5%"}]), CTX)
        self.assertEqual(out["metrics"]["net_margin"]["value"], 12.5)

    def test_every_key_present_and_unknown_dropped(self):
        out = pp.process_overview(self.data([{"key": "made_up", "value": 1}]), CTX)
        self.assertEqual(set(out["metrics"]), set(METRIC_KEYS))

    def test_derived_values_are_marked(self):
        out = pp.process_overview(
            self.data(
                [
                    {"key": "shares_outstanding", "value": 1e9, "display": "1B"},
                    {"key": "eps_ttm", "value": 5.0, "display": "$5.00"},
                ]
            ),
            CTX,
        )
        self.assertEqual(out["metrics"]["market_cap"]["value"], 1e11)
        self.assertTrue(out["metrics"]["market_cap"]["derived"])
        self.assertAlmostEqual(out["metrics"]["pe_ttm"]["value"], 20.0)

    def test_cleans_company(self):
        out = pp.process_overview(self.data([]), CTX)
        self.assertEqual(out["company"]["cik"], "0000320193")
        self.assertIsNone(out["company"]["website"])  # not http(s)
        self.assertEqual(out["quote"]["currency"], "USD")


class Filings(unittest.TestCase):
    def test_links_built_from_identifiers(self):
        out = pp.process_filings(
            {
                "company_name": "NVIDIA CORP",
                "cik": "1045810",
                "filings": [
                    {"form": "8-K", "filing_date": "2026-11-23", "accession_number": "0001045810-26-000090",
                     "primary_document": "nvda-20261122.htm", "items": "2.02,9.01"},
                    {"form": "4", "filing_date": "2026-12-04", "accession_number": "000119764726000015",
                     "primary_document": "https://www.sec.gov/Archives/edgar/data/1045810/000119764726000015/xslF345X06/wk-form4_1.xml"},
                    {"form": "10-K", "filing_date": "2026-02-25", "accession_number": "bad", "primary_document": None},
                    {"form": "8-K", "filing_date": "2026-11-23", "accession_number": "0001045810-26-000090",
                     "primary_document": "dup.htm"},
                    {"form": "10-Q", "filing_date": "2026-08-27", "accession_number": "0001045810-26-000050",
                     "primary_document": "../../etc/passwd"},
                ],
            },
            CTX,
        )  # fmt: skip
        rows = out["filings"]
        self.assertEqual([r["form"] for r in rows], ["4", "8-K", "10-Q"])  # sorted, bad and duplicate dropped
        self.assertEqual(out["cik"], "0001045810")
        k8 = rows[1]
        self.assertEqual(
            k8["index_url"],
            "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000090/0001045810-26-000090-index.htm",
        )
        self.assertEqual(k8["document_url"], "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000090/nvda-20261122.htm")
        self.assertEqual(k8["item_labels"], ["Results of operations (earnings)", "Financial statements and exhibits"])
        self.assertTrue(rows[0]["document_url"].endswith("/000119764726000015/xslF345X06/wk-form4_1.xml"))
        self.assertIsNone(rows[2]["document_url"])  # path traversal rejected, index link kept
        self.assertIsNotNone(rows[2]["index_url"])
        self.assertEqual(len(out["dropped"]), 1)

    def test_categories(self):
        expect = {
            "10-K": "annual", "20-F": "annual", "10-K/A": "annual", "10-Q": "quarterly", "8-K": "current",
            "6-K": "current", "DEF 14A": "proxy", "DEFA14A": "proxy", "4": "insider", "144": "insider",
            "SC 13G/A": "ownership", "SCHEDULE 13D": "ownership", "424B2": "offering", "S-8": "offering",
            "NT 10-Q": "other", "25-NSE": "other",
        }  # fmt: skip
        for form, cat in expect.items():
            self.assertEqual(pp.form_category(form), cat, form)
        self.assertEqual(pp.form_label("10-K/A"), "Annual report (amendment)")


class News(unittest.TestCase):
    def test_dedupe_sort_and_flags(self):
        out = pp.process_news(
            {
                "items": [
                    {"title": "Old story", "source": "A", "published": "2026-09-01", "url": "https://a.test/1", "summary": "s", "category": "other"},
                    {"title": "New story", "source": "B", "published": "2026-12-06", "url": "https://b.test/2", "summary": "s", "category": "earnings"},
                    {"title": "New story", "source": "C", "published": "2026-12-06", "url": "https://c.test/3", "summary": "s", "category": "earnings"},
                    {"title": "Future", "source": "D", "published": "2027-06-01", "url": "https://d.test/4", "summary": "s", "category": "other"},
                    {"title": "Bad link", "source": "E", "published": "2026-12-01", "url": "javascript:void(0)", "summary": "s", "category": "other"},
                ]
            },
            CTX,
        )  # fmt: skip
        titles = [i["title"] for i in out["items"]]
        self.assertEqual(titles, ["New story", "Old story", "Future"])
        self.assertEqual(out["items"][1]["flag"], "older")
        self.assertEqual(out["items"][2]["flag"], "future_date")
        self.assertIsNone(out["items"][2]["published"])


class Financials(unittest.TestCase):
    def test_derived_fields_and_ttm_dedupe(self):
        out = pp.process_financials(
            {
                "currency": "USD",
                "periods": [
                    {"label": "TTM", "kind": "ttm", "period_end": "2026-09-26", "revenue": 120, "net_income": 12},
                    {"label": "FY2026", "kind": "annual", "period_end": "2026-09-26", "revenue": 120, "net_income": 12,
                     "operating_cash_flow": 30, "capex": -10, "eps_diluted": 2.0},
                    {"label": "FY2025", "kind": "annual", "period_end": "2025-09-27", "revenue": 100, "net_income": 10,
                     "eps_diluted": 1.6},
                ],
                "source_urls": ["https://example.com", "not a url"],
            },
            CTX,
        )  # fmt: skip
        labels = [p["label"] for p in out["periods"]]
        self.assertEqual(labels, ["FY2025", "FY2026"])  # oldest first; TTM equal to FY2026 dropped
        fy26 = out["periods"][1]
        self.assertEqual(fy26["capex"], 10)
        self.assertEqual(fy26["free_cash_flow"], 20)
        self.assertAlmostEqual(fy26["revenue_growth"], 20.0)
        self.assertAlmostEqual(fy26["eps_growth"], 25.0)
        self.assertAlmostEqual(fy26["net_margin"], 10.0)
        self.assertEqual(out["source_urls"], ["https://example.com"])


class Checks(unittest.TestCase):
    def test_flags_inconsistent_pe(self):
        ov = pp.process_overview(
            {
                "company": {"name": "T", "ticker": "T"},
                "quote": {"price": 100.0, "currency": "USD", "as_of": "2026-12-07"},
                "metrics": [
                    {"key": "pe_ttm", "value": 50.0, "display": "50.0"},
                    {"key": "eps_ttm", "value": 5.0, "display": "$5.00"},
                ],
            },
            CTX,
        )
        checks = pp.run_checks({"sections": {"overview": {"data": ov}}}, "2026-12-07")
        pe = next(c for c in checks if c["id"] == "pe")
        self.assertEqual(pe["status"], "warn")
        self.assertEqual(next(c for c in checks if c["id"] == "quote_age")["status"], "pass")


class Harness(unittest.TestCase):
    def test_prompts_fill_every_placeholder(self):
        for section in SECTIONS.values():
            text = render_prompt(section, "BRK.B", "2026-12-07")
            self.assertNotIn("{{", text, section.key)
            self.assertIn("BRK.B", text)

    def test_agent_is_restricted_to_web_tools(self):
        cmd = AgentProcess(prompt="x", schema={"type": "object"}, model="sonnet").command()
        self.assertEqual(cmd[cmd.index("--tools") + 1], "WebSearch,WebFetch")
        self.assertEqual(cmd[cmd.index("--permission-mode") + 1], "dontAsk")
        self.assertIn("--json-schema", cmd)
        self.assertNotIn("--dangerously-skip-permissions", cmd)

    def test_json_fallback(self):
        self.assertEqual(_json_from_text('Here:\n```json\n{"a": 1}\n```'), {"a": 1})
        self.assertIsNone(_json_from_text("no json here"))


if __name__ == "__main__":
    unittest.main()
