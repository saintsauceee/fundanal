## Your section: SEC filings

List {{ticker}}'s filings on SEC EDGAR, with the identifiers the dashboard needs to link to each one. Don't filter or rank them: report what EDGAR lists.

### Steps
1. **Find the company and its CIK.** Fetch https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK={{ticker}}&type=&dateb=&owner=include&count=40 (EDGAR accepts a ticker in place of a CIK). The page header gives the company name and its 10-digit CIK. Its table lists the latest filings: form, description with "Acc-no", and filing date. If EDGAR doesn't recognise the ticker, try WebSearch for "{{ticker}} SEC CIK". Share classes such as BRK.B are filed under the parent company's CIK.
2. **Get the recent filings and their documents.** Fetch https://data.sec.gov/submissions/CIK##########.json, with the 10-digit zero-padded CIK in place of the #s.
   - Its `filings.recent` object holds parallel arrays, newest first, all in the same order: accessionNumber, filingDate, reportDate, acceptanceDateTime, act, form, fileNumber, filmNumber, items, core_type, size, isXBRL, isInlineXBRL, primaryDocument, primaryDocDescription.
   - Ask WebFetch for the first {{count}} elements of each array you need, verbatim and numbered.
   - The file is long and WebFetch reads it in chunks. The later arrays (items, primaryDocument, primaryDocDescription) usually need a second call with `offset`, at the point the WebFetch note says to continue from.
   - Pair the arrays by position, then check the pairing. A Form 4's document looks like `xslF345X0#/....xml`. A 10-K or 10-Q document name usually holds a date near its report date. An 8-K document name usually holds a date close to its filing date.
   - If the JSON can't be read, use the EDGAR table from step 1 instead. It gives form, filing date and accession number. Set primary_document to null.
3. **Make sure the periodic reports are included.** Insider filings (Forms 3, 4, 5 and 144) can crowd the company's own reports out of the latest {{count}}. If any of the following are missing, fetch the type-filtered EDGAR page (same URL as step 1, with `type=10-K`, `type=10-Q` or `type=DEF+14A`, and `count=10`) and add them:
   - the 3 most recent annual reports (10-K, or 20-F or 40-F for foreign issuers)
   - the 4 most recent quarterly reports (10-Q)
   - the 2 most recent proxy statements (DEF 14A)

   For these added filings, primary_document may be null when only the accession number is listed.

### Return
- `company_name` and `cik` (10 digits, zero-padded).
- `filings`: the {{count}} most recent filings of every form type, exactly as EDGAR lists them, plus any periodic reports added in step 3. For each filing:
  - `form`, exactly as EDGAR writes it ("10-K", "8-K", "4", "SC 13G/A", "DEF 14A")
  - `filing_date` and `report_date`, as YYYY-MM-DD (report_date is null if there is none)
  - `accession_number`, as 0000000000-YY-NNNNNN
  - `primary_document`, exactly as EDGAR gives it ("nvda-20261122.htm", "xslF345X06/wk-form4_1796419973.xml"), or null if unknown
  - `description` (the primaryDocDescription or EDGAR's description) and `items` (for an 8-K, such as "2.02,9.01"; otherwise null)
- Don't build URLs. The dashboard builds every link from the CIK, the accession number and the primary document, so copy those three exactly.
