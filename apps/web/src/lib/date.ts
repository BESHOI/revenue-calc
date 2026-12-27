import { getLocale } from "@/paraglide/runtime";
import type { Locale } from "@/paraglide/runtime";

const localeTag: Record<Locale, string> = {
  ar: "ar-EG",
  en: "en-GB",
};

export function formatDate(date: Date, locale: Locale = getLocale()): string {
  return new Intl.DateTimeFormat(localeTag[locale], {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

export function formatIsoDate(value: string, locale: Locale = getLocale()): string {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) {
    return value;
  }
  return formatDate(new Date(year, month - 1, day), locale);
}

export function formatDateTime(date: Date, locale: Locale = getLocale()): string {
  return new Intl.DateTimeFormat(localeTag[locale], {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}
