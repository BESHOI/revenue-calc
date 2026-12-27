import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import type { MarketLocale, MarketOverview } from "@/lib/market-overview";
import { parseMarketOverview } from "@/lib/market-overview";
import { authMiddleware } from "@/middleware/auth";

const CBE_BASE = "https://www.cbe.org.eg";
const CACHE_MS = 30 * 60 * 1000;
const HEADERS = {
  "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36",
  accept: "text/html,application/xhtml+xml",
  "accept-language": "en,ar",
};

const cache: Partial<Record<MarketLocale, { data: MarketOverview; expiresAt: number }>> = {};

async function fetchPage(path: string) {
  const response = await fetch(`${CBE_BASE}${path}`, {
    headers: HEADERS,
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    throw new Error(`CBE returned ${response.status}`);
  }
  return response.text();
}

export const getMarketOverview = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(z.object({ locale: z.enum(["en", "ar"]).default("en") }))
  .handler(async ({ context, data }) => {
    if (!context.session?.user) {
      throw new Error("You must be signed in");
    }
    const cached = cache[data.locale];
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }

    const base = data.locale === "ar" ? "/ar" : "/en";
    const [home, newsPage] = await Promise.allSettled([fetchPage(base), fetchPage(`${base}/news-publications/news`)]);
    const homeHtml = home.status === "fulfilled" ? home.value : "";
    const newsHtml = newsPage.status === "fulfilled" ? newsPage.value : "";

    if (!homeHtml && !newsHtml) {
      return null;
    }

    const parsed = parseMarketOverview(homeHtml, newsHtml, data.locale);
    cache[data.locale] = { data: parsed, expiresAt: Date.now() + CACHE_MS };
    return parsed;
  });
