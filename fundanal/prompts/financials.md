## Your section: financial statements summary

Collect {{ticker}}'s key financial-statement figures for the last {{years}} fiscal years and for the trailing twelve months (TTM).

### Where to look
Use WebFetch and ask for the table rows verbatim.
- https://stockanalysis.com/stocks/{{ticker_lower}}/financials/ for the income statement (annual by default).
- https://stockanalysis.com/stocks/{{ticker_lower}}/financials/balance-sheet/ for the balance sheet.
- https://stockanalysis.com/stocks/{{ticker_lower}}/financials/cash-flow-statement/ for cash flow.
- If those are blocked, try macrotrends.net (WebSearch "{{ticker}} macrotrends revenue") or the financial statements in the company's latest 10-K or 20-F on sec.gov.
- These pages often show amounts in millions. Convert them to absolute amounts.

### What to return
- `periods`: one entry per fiscal year, newest first, then one `ttm` entry if a TTM column exists. For each period:
  - `label`: such as "FY2026" or "TTM"
  - `kind`: "annual" or "ttm"
  - `period_end`: YYYY-MM-DD
  - the line items below, each as an absolute amount in the reporting currency, or null when the source doesn't show it:
    - revenue, gross_profit, operating_income, net_income
    - eps_diluted (per share)
    - operating_cash_flow
    - capex: the amount spent, as a positive number
    - free_cash_flow
    - cash_and_investments: cash, equivalents and short-term investments
    - total_debt, shareholders_equity
    - shares_diluted: the weighted-average diluted share count, absolute
- `currency`: the reporting currency, such as USD.
- `fiscal_year_end`: such as "January" or "September 27".
- `source_urls`: the pages the figures came from.
