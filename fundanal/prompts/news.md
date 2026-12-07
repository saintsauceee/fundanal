## Your section: recent news

Collect news about {{ticker}} (the company and its stock) published in the last {{days}} days, up to {{count}} stories, newest first.

### Where to look
Use Google News RSS. It takes any search query, and every item comes with its title, outlet, publish date and link: https://news.google.com/rss/search?q=QUERY+when:{{days}}d&hl=en-US&gl=US&ceid=US:en (spaces in QUERY become +).
- Fetch two feeds in parallel: `{{ticker}}+stock`, and the company's name (for example `Rivian`, or `%22Berkshire+Hathaway%22` with quotes for a multi-word name).
- From each feed, ask WebFetch for **only the 15 most recent items**: title, source, pubDate and link, verbatim. A feed holds about 100 items, and asking for all of them makes WebFetch take minutes.
- Those two feeds are usually enough. Fetch a third, such as `<company>+earnings`, only if they hold fewer than 10 distinct stories.

### What to return
- One item per story. When several outlets cover the same event, keep one item for it. Prefer a primary source (the company's release, a regulator) or a major outlet (Reuters, Bloomberg, WSJ, FT, CNBC, AP), whichever link you have.
- Cover what's there. Don't select stories to fit a narrative.
- For each item:
  - `title`: the headline as published
  - `source`: the outlet's name
  - `published`: YYYY-MM-DD, as the source or feed shows it, or null if unknown
  - `url`: a link you actually saw in a result or feed. Never construct or guess a URL. Google News RSS links are fine.
  - `summary`: one or two neutral sentences on what the article reports, with no opinion of your own
  - `category`: one of the schema values
- Summarise from the feed or search snippet. Fetch an article only when the snippet is too thin to say what happened.
