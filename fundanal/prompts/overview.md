## Your section: company profile, share price and key metrics

### Where to look
Use WebFetch. If a site is blocked or empty, move on to the next one.
- https://stockanalysis.com/stocks/{{ticker_lower}}/statistics/ lists most of the metrics below on one page: valuation, margins, balance sheet, dividends, share statistics and analyst data.
- https://stockanalysis.com/stocks/{{ticker_lower}}/company/ has the profile: sector, industry, CEO, employees, headquarters, website, fiscal year end, CIK and description.
- https://stockanalysis.com/stocks/{{ticker_lower}}/ has the latest price and the day's change.
- Alternatives and cross-checks: https://finance.yahoo.com/quote/{{ticker}}/key-statistics/, https://finviz.com/quote.ashx?t={{ticker}} and Google Finance (https://www.google.com/finance/quote/{{ticker}}:EXCHANGE, where EXCHANGE is NASDAQ, NYSE and so on).
- Use WebSearch for anything still missing, such as "{{ticker}} next earnings date".

### Metrics
Return one entry per key below, in this order. Use `value: null` when you can't find a figure.
{{metric_list}}

### Units and fields
- `value` uses the unit in brackets:
  - money: the absolute amount ("$4.43T" becomes 4430000000000)
  - money_per_share: the amount per share
  - ratio: the multiple
  - percent: percentage points ("12.5%" becomes 12.5)
  - shares: the absolute count
  - number: a plain count
- For a `date` metric put YYYY-MM-DD in `text`. For a `text` metric put the words in `text`. In both cases `value` is null.
- `display` is the figure exactly as the source prints it, such as "4.43T", "35.21", "0.03%" or "Jan 28, 2027".
- `source_url` is the exact page the figure came from.
- `as_of` is the date the source gives for the figure (YYYY-MM-DD). For a live quote page that gives no date, use today's date.
- `note` is for qualifiers, such as "fiscal year 2026, not TTM", "5Y monthly" or "forward dividend".
- `quote` holds the latest share price, the day's change and change %, the currency, and the timestamp the source shows (`as_of`).
- `company.description` is two or three factual sentences on what the company does, taken from its profile.
- `company.cik` is the 10-digit SEC CIK if the profile shows it.
- Amounts stay in the currency the source reports. Name that currency in `quote.currency` (for example USD).
