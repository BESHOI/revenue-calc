import { m } from "@/paraglide/messages";

export function formatTermMonths(termMonths: number) {
  if (termMonths >= 12 && termMonths % 6 === 0) {
    const years = termMonths / 12;
    return years === 1 ? m.term_year({ count: years }) : m.term_years({ count: years });
  }

  return termMonths === 1 ? m.term_month({ count: termMonths }) : m.term_months({ count: termMonths });
}

export function formatRateType(value: string) {
  switch (value) {
    case "fixed":
      return m.rate_type_fixed();
    case "variable":
      return m.rate_type_variable();
    case "tiered":
      return m.rate_type_tiered();
    default:
      return value;
  }
}

function rateFormatter(locale: string, maximumFractionDigits: number) {
  return new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-EG", { maximumFractionDigits });
}

export function formatPercentBps(bps: number, locale = "en") {
  return `${rateFormatter(locale, 2).format(bps / 100)}%`;
}

type OfferRate = {
  rateBps: number;
  rateY1Bps?: number | null;
  rateY2Bps?: number | null;
  rateY3Bps?: number | null;
};

export function formatOfferRate(offer: OfferRate, locale = "en") {
  const tiers = [offer.rateY1Bps, offer.rateY2Bps, offer.rateY3Bps];

  if (tiers.every((rate): rate is number => rate !== null && rate !== undefined)) {
    const formatter = rateFormatter(locale, 3);
    return tiers.map((rate) => `${formatter.format(rate / 100)}%`).join(" → ");
  }

  return formatPercentBps(offer.rateBps, locale);
}

export function shortCertificateName(name: string) {
  const id = name.match(/^([A-Z0-9]{6,})/i)?.[1];
  return id && name.length > 24 ? id : name;
}

export function formatPayout(value: string | null) {
  switch (value) {
    case "monthly":
      return m.payout_monthly();
    case "quarterly":
      return m.payout_quarterly();
    case "semiannually":
      return m.payout_semiannually();
    case "annually":
      return m.payout_annually();
    case "at_maturity":
      return m.payout_at_maturity();
    case "daily":
      return m.payout_daily();
    default:
      return value;
  }
}
