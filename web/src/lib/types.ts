// Shapes of the JSON the Python harness serves (see fundanal/postprocess.py).

export type Unit = "money" | "money_per_share" | "ratio" | "percent" | "shares" | "number" | "date" | "text";

export interface MetricDef {
  key: string;
  label: string;
  group: string;
  unit: Unit;
  definition: string;
}

export interface Config {
  sections: { key: SectionKey; title: string }[];
  metrics: MetricDef[];
  metric_groups: string[];
  models: string[];
  efforts: string[];
  defaults: { model: string; effort: string | null };
  claude_found: boolean;
}

export type SectionKey = "overview" | "financials" | "filings" | "news";

export interface MetricValue {
  value: number | null;
  text: string | null;
  display: string | null;
  as_of: string | null;
  source_url: string | null;
  note: string | null;
  derived?: boolean;
}

export interface Company {
  name: string | null;
  ticker: string;
  exchange: string | null;
  cik: string | null;
  sector: string | null;
  industry: string | null;
  country: string | null;
  headquarters: string | null;
  ceo: string | null;
  employees: number | null;
  founded: string | null;
  ipo_date: string | null;
  fiscal_year_end: string | null;
  website: string | null;
  investor_relations_url: string | null;
  description: string | null;
  source_url: string | null;
}

export interface Quote {
  price: number | null;
  currency: string;
  change: number | null;
  change_pct: number | null;
  as_of: string | null;
  source_url: string | null;
}

export interface Overview {
  company: Company;
  quote: Quote;
  metrics: Record<string, MetricValue>;
  notes: string | null;
}

export interface Filing {
  form: string;
  category: string;
  label: string;
  filing_date: string;
  report_date: string | null;
  accession_number: string;
  description: string | null;
  items: string | null;
  item_labels: string[];
  index_url: string | null;
  document_url: string | null;
}

export interface Filings {
  company_name: string | null;
  cik: string | null;
  links: Partial<Record<"company_filings" | "edgar_browse" | "full_text_search" | "insider_transactions", string>>;
  filings: Filing[];
  categories: { key: string; label: string }[];
  notes: string | null;
}

export interface NewsItem {
  title: string;
  source: string;
  published: string | null;
  url: string;
  host: string;
  summary: string | null;
  category: string;
  flag: "older" | "future_date" | null;
}

export interface News {
  items: NewsItem[];
  window_days: number;
  notes: string | null;
}

export interface Period {
  label: string;
  kind: "annual" | "ttm";
  period_end: string | null;
  revenue: number | null;
  gross_profit: number | null;
  operating_income: number | null;
  net_income: number | null;
  eps_diluted: number | null;
  operating_cash_flow: number | null;
  capex: number | null;
  free_cash_flow: number | null;
  cash_and_investments: number | null;
  total_debt: number | null;
  shareholders_equity: number | null;
  shares_diluted: number | null;
  gross_margin: number | null;
  operating_margin: number | null;
  net_margin: number | null;
  fcf_margin: number | null;
  revenue_growth: number | null;
  eps_growth: number | null;
  net_income_growth: number | null;
}

export interface Financials {
  currency: string;
  fiscal_year_end: string | null;
  periods: Period[];
  source_urls: string[];
  notes: string | null;
}

export interface Activity {
  kind: "fetch" | "search" | "note" | "info" | "error" | "tool";
  text: string;
  t: number;
}

export interface SectionMeta {
  model: string | null;
  effort: string | null;
  cost_usd: number | null;
  duration_s: number;
  turns: number | null;
  fetched: string[];
  searches: string[];
  finished_at: string;
}

export interface SectionResult<T> {
  status: "ok" | "stale" | "error";
  data: T | null;
  error: string | null;
  error_at?: string;
  meta: SectionMeta;
  activity: Activity[];
}

export interface Check {
  id: string;
  status: "pass" | "warn" | "info";
  section: SectionKey;
  title: string;
  detail: string;
}

export interface Report {
  ticker: string;
  updated_at: string;
  sections: {
    overview?: SectionResult<Overview>;
    financials?: SectionResult<Financials>;
    filings?: SectionResult<Filings>;
    news?: SectionResult<News>;
  };
  checks: Check[];
}

export type SectionStatus = "queued" | "running" | "done" | "error" | "cancelled";

export interface JobSummary {
  id: string;
  ticker: string;
  status: "running" | "done" | "partial" | "failed" | "cancelled";
  model: string;
  effort: string | null;
  created_at: string;
  sections: Partial<Record<SectionKey, { status: SectionStatus; error: string | null; duration_s: number | null }>>;
}

export interface ReportListItem {
  ticker: string;
  name: string | null;
  price: number | null;
  currency: string | null;
  change_pct: number | null;
  updated_at: string | null;
}

export type JobEvent =
  | { type: "job"; seq: number; t: number; job: JobSummary }
  | { type: "section"; seq: number; t: number; section: SectionKey; state: JobSummary["sections"][SectionKey] }
  | ({ type: "activity"; seq: number; section: SectionKey } & Activity)
  | { type: "report"; seq: number; t: number; section: SectionKey };
