export type MarketOverview = {
  stats: {
    deposit: string | null;
    lending: string | null;
    mainOperation: string | null;
    coreInflation: string | null;
    headlineInflation: string | null;
    conia: string | null;
  };
  news: Array<{ title: string; url: string; date: string }>;
  fetchedAt: string;
};

export type MarketLocale = "en" | "ar";

const CBE_BASE = "https://www.cbe.org.eg";

const LABELS: Record<MarketLocale, Record<keyof MarketOverview["stats"], string>> = {
  en: {
    deposit: "Overnight Deposit Rate",
    lending: "Overnight Lending Rate",
    mainOperation: "MAIN OPERATION",
    coreInflation: "CORE INFLATION RATE",
    headlineInflation: "HEADLINE INFLATION RATE",
    conia: "Conia",
  },
  ar: {
    deposit: "سعر العائد على الإيداع لليلة واحدة",
    lending: "سعر العائد على الإقراض لليلة واحدة",
    mainOperation: "سعر العملية الرئيسية للبنك المركزي",
    coreInflation: "معدل التضخم الاساسى",
    headlineInflation: "معدل التضخم العام",
    conia: "CONIA",
  },
};

function stat(html: string, label: string, contains = false) {
  const caption = contains ? `[^<]*${label}[^<]*` : label;
  const match = new RegExp(
    `<div class="caption">\\s*${caption}\\s*</div>\\s*<div class="value">\\s*([^<]+?)\\s*</div>`,
    "i",
  ).exec(html);
  return match?.[1]?.trim() ?? null;
}

function news(html: string) {
  const items: MarketOverview["news"] = [];
  const seen = new Set<string>();
  const re =
    /<span class="post-date">\s*([^<]+?)\s*<\/span>[\s\S]*?<h3 class="post-title">\s*<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;

  for (const match of html.matchAll(re)) {
    const url = match[2];
    if (seen.has(url)) {
      continue;
    }
    seen.add(url);
    items.push({
      title: match[3]
        .replaceAll(/<[^>]+>/g, " ")
        .replaceAll("&amp;", "&")
        .replaceAll("&quot;", '"')
        .replaceAll("&#39;", "'")
        .replaceAll("&lt;", "<")
        .replaceAll("&gt;", ">")
        .replaceAll("&nbsp;", " ")
        .replaceAll(/\s+/g, " ")
        .trim(),
      url: `${CBE_BASE}${url}`,
      date: match[1].replaceAll(/\s+/g, " ").trim(),
    });
    if (items.length === 3) {
      break;
    }
  }

  return items;
}

export function parseMarketOverview(
  homeHtml: string,
  newsHtml: string,
  locale: MarketLocale = "en",
  fetchedAt = new Date(),
): MarketOverview {
  const labels = LABELS[locale];

  return {
    stats: {
      deposit: stat(homeHtml, labels.deposit),
      lending: stat(homeHtml, labels.lending),
      mainOperation: stat(homeHtml, labels.mainOperation),
      coreInflation: stat(homeHtml, labels.coreInflation),
      headlineInflation: stat(homeHtml, labels.headlineInflation),
      conia: stat(homeHtml, labels.conia, true),
    },
    news: news(newsHtml),
    fetchedAt: fetchedAt.toISOString(),
  };
}
