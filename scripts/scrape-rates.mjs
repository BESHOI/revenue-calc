// Scrapes FoudaLens certificate comparison table → data/*.json
// ponytail: single source, native fetch+regex, no deps. Re-run to refresh.
// Usage: node scripts/scrape-rates.mjs
import { mkdirSync, writeFileSync } from "node:fs";

const URL = "https://foudalens.com/en/rates/certificates";
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";

const strip = (s) =>
  s
    .replaceAll(/<!--[\s\S]*?-->/g, "")
    .replaceAll(/<[^>]+>/g, " ")
    .replaceAll("&amp;", "&")
    .replaceAll(/\s+/g, " ")
    .trim();

const res = await fetch(URL, { headers: { "User-Agent": UA, Accept: "text/html" } });
if (!res.ok) {
  throw new Error(`fetch ${res.status}`);
}
const html = await res.text();

const asOf = html.match(/Figures as of (\d{4}-\d{2}-\d{2})/)?.[1] ?? new Date().toISOString().slice(0, 10);

const rows = [...html.matchAll(/<tr class="border-b[^"]*"[^>]*>([\s\S]*?)<\/tr>/g)];
const offers = [];

for (const [, tr] of rows) {
  const tds = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1]);
  if (tds.length < 5) {
    continue;
  }
  const [bankCell, rateCell, payoutCell, tenorCell, minCell, notesCell = ""] = tds;
  const parts = [...bankCell.matchAll(/<div class="([^"]+)"[^>]*>([\s\S]*?)<\/div>/g)].map((m) => strip(m[2]));
  const bankName = parts[0] ?? "";
  const product = parts[1] ?? "";
  if (!bankName || !product) {
    continue;
  }

  const rateText = strip(rateCell);
  const payout = strip(payoutCell).toLowerCase();
  const tenorText = strip(tenorCell).toLowerCase();
  const minText = strip(minCell);
  const notes = strip(notesCell);

  // rate: "22% year 1 only year 1: 22% · year 2: 17.5% · year 3: 13%" | "~20.06%" | "13%"
  const years = [...rateText.matchAll(/year (\d):\s*([\d.]+)%/g)].map((m) => [+m[1], Math.round(+m[2] * 100)]);
  const firstRate = rateText.match(/~?([\d.]+)%/)?.[1];
  const tenorMonths = tenorText.includes("3.5")
    ? 42
    : tenorText.match(/([\d.]+)\s*year/)
      ? Math.round(+tenorText.match(/([\d.]+)\s*year/)[1] * 12)
      : null;
  const minAmount = minCell.match(/([\d,]+)/) ? +minText.replaceAll(/[^\d]/g, "").slice(0, 10) || null : null;

  const payoutMap = {
    monthly: "monthly",
    quarterly: "quarterly",
    annual: "annually",
    maturity: "at_maturity",
    daily: "daily",
  };
  const payoutKey = Object.keys(payoutMap).find((k) => payout.includes(k)) ?? payout;

  offers.push({
    bank: bankName,
    product,
    currency: minText.includes("USD") ? "USD" : "EGP",
    termMonths: tenorMonths,
    payout: payoutMap[payoutKey] ?? payoutKey,
    rateType:
      years.length > 0
        ? "tiered"
        : /variable|floating|profit|suk/i.test(product + rateText + notes)
          ? "variable"
          : "fixed",
    rateBps: years.length > 0 ? years[0][1] : firstRate ? Math.round(+firstRate * 100) : null,
    ...(years.length > 0 ? Object.fromEntries(years.map(([y, bps]) => [`rateY${y}Bps`, bps])) : null),
    minAmount,
    notes:
      [
        rateText.includes("~") ? "approx" : null,
        /floor ([\d.]+)%/.exec(notes)?.[0] ?? /floor ([\d.]+)%/.exec(rateText)?.[0] ?? null,
        notes || null,
      ]
        .filter(Boolean)
        .join(" · ") || null,
    source: "foudalens",
    sourceUrl: URL,
    asOf,
  });
}

mkdirSync("data", { recursive: true });
const stamp = `certificates-${asOf}`;
writeFileSync(`data/${stamp}.json`, JSON.stringify({ asOf, source: URL, count: offers.length, offers }, null, 2));
writeFileSync(
  "data/certificates-current.json",
  JSON.stringify({ asOf, source: URL, count: offers.length, offers }, null, 2),
);
console.log(`saved data/${stamp}.json + data/certificates-current.json (${offers.length} offers, asOf ${asOf})`);
console.log("banks:", [...new Set(offers.map((o) => o.bank))].join(", "));
