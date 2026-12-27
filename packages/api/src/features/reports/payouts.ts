import type { CertSelect } from "@revenue-calc/db/schema/certs";

const DAYS_PER_YEAR = 365;
const EGYPT_WEEKEND_DAYS = new Set([5, 6]);

const PAYOUT_MONTHS = {
  monthly: 1,
  quarterly: 3,
  semiannually: 6,
  annually: 12,
} as const;

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date: Date, days: number) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function addMonthsClamped(date: Date, months: number) {
  const result = new Date(date.getFullYear(), date.getMonth() + months, 1);
  const lastDay = new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate();
  result.setDate(Math.min(date.getDate(), lastDay));
  return result;
}

// shortcut: only the Egyptian Fri/Sat weekend is handled; add a holiday calendar for bank holidays.
function effectivePayoutDate(date: Date, rule?: string | null) {
  const paymentDate = startOfDay(date);
  if (rule !== "next_business_day") return paymentDate;
  while (EGYPT_WEEKEND_DAYS.has(paymentDate.getDay())) paymentDate.setDate(paymentDate.getDate() + 1);
  return paymentDate;
}

function expectedRevenue(cert: CertSelect) {
  return (cert.amount * cert.rateBps * cert.termMonths) / 10_000 / 12;
}

function dailyEarnings(cert: CertSelect) {
  return (cert.amount * cert.rateBps) / 10_000 / DAYS_PER_YEAR;
}

function periodicInterest(cert: CertSelect, payout: keyof typeof PAYOUT_MONTHS) {
  return (cert.amount * cert.rateBps) / 10_000 / (12 / PAYOUT_MONTHS[payout]);
}

function within(date: Date, from: Date, toExclusive: Date) {
  const day = startOfDay(date).getTime();
  return day >= startOfDay(from).getTime() && day < startOfDay(toExclusive).getTime();
}

export type PayoutReportRow = {
  date: Date;
  kind: "interest" | "maturity";
  amount: number;
  cert: CertSelect;
};

export function buildPayoutReportRows(
  certs: CertSelect[],
  from: Date,
  toInclusive: Date,
  payoutDateRules?: Map<string, string | null>,
): PayoutReportRow[] {
  const toExclusive = addDays(toInclusive, 1);
  const rows: PayoutReportRow[] = [];

  for (const cert of certs) {
    const payout = cert.payout ?? "monthly";
    const payoutDateRule = cert.bankId ? payoutDateRules?.get(cert.bankId) : null;

    if (payout === "at_maturity") {
      const maturityDate = effectivePayoutDate(cert.matureAt, payoutDateRule);
      if (within(maturityDate, from, toExclusive)) {
        rows.push({ date: maturityDate, kind: "maturity", amount: expectedRevenue(cert), cert });
      }
      continue;
    }

    if (payout === "daily") {
      const startedAt = startOfDay(cert.startedAt).getTime();
      const matureAt = startOfDay(cert.matureAt).getTime();

      for (let day = startOfDay(from); day.getTime() < startOfDay(toExclusive).getTime(); day = addDays(day, 1)) {
        const dayTime = day.getTime();
        if (dayTime >= startedAt && dayTime < matureAt && within(day, from, toExclusive)) {
          rows.push({ date: day, kind: "interest", amount: dailyEarnings(cert), cert });
        }
      }
      continue;
    }

    const months = PAYOUT_MONTHS[payout];
    const maturityTime = startOfDay(cert.matureAt).getTime();

    for (let count = months; ; count += months) {
      const scheduledDate = addMonthsClamped(cert.startedAt, count);
      if (scheduledDate.getTime() > maturityTime) break;
      const paymentDate = effectivePayoutDate(scheduledDate, payoutDateRule);
      if (within(paymentDate, from, toExclusive)) {
        rows.push({ date: paymentDate, kind: "interest", amount: periodicInterest(cert, payout), cert });
      }
      if (scheduledDate.getTime() === maturityTime) break;
    }
  }

  return rows.sort((left, right) => left.date.getTime() - right.date.getTime());
}
