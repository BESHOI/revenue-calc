export type CertPayout = "monthly" | "quarterly" | "semiannually" | "annually" | "at_maturity" | "daily";

export type CertMetricsInput = {
  id?: string;
  name: string;
  amount: number;
  currency: string;
  rateBps: number;
  startedAt: Date;
  matureAt: Date;
  termMonths: number;
  payout?: CertPayout | null;
  payoutDateRule?: "calendar_day" | "next_business_day" | null;
};

const DAYS_PER_YEAR = 365;
const DAY_MS = 86_400_000;
const EGYPT_WEEKEND_DAYS = new Set([5, 6]);

export function dailyEarnings(cert: CertMetricsInput) {
  return (cert.amount * cert.rateBps) / 10_000 / DAYS_PER_YEAR;
}

export function expectedRevenue(cert: CertMetricsInput) {
  return (cert.amount * cert.rateBps * cert.termMonths) / 10_000 / 12;
}

function monthlyAccrual(cert: CertMetricsInput) {
  return (cert.amount * cert.rateBps) / 10_000 / 12;
}

export function startOfDay(date = new Date()) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function addDays(date: Date, days: number) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

export function startOfWeek(date = new Date()) {
  const day = startOfDay(date);
  return addDays(day, -((day.getDay() + 6) % 7));
}

export function startOfMonth(date = new Date()) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

export function localDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function dateKeyDay(date: Date) {
  return Date.parse(`${localDateKey(date)}T00:00:00.000Z`) / DAY_MS;
}

export function localDayCount(from: Date, toExclusive: Date) {
  return Math.max(0, dateKeyDay(toExclusive) - dateKeyDay(from));
}

function activeRange(cert: CertMetricsInput, from: Date, toExclusive: Date) {
  const start = startOfDay(localDateKey(from) > localDateKey(cert.startedAt) ? from : cert.startedAt);
  const end = startOfDay(localDateKey(toExclusive) < localDateKey(cert.matureAt) ? toExclusive : cert.matureAt);
  return { start, end };
}

function activeDays(cert: CertMetricsInput, from: Date, toExclusive: Date) {
  const { start, end } = activeRange(cert, from, toExclusive);
  return localDayCount(start, end);
}

function accruedForCert(cert: CertMetricsInput, from: Date, toExclusive: Date) {
  const { start, end } = activeRange(cert, from, toExclusive);
  const days = localDayCount(start, end);
  if (days <= 0) return 0;
  if (cert.payout === "daily") return dailyEarnings(cert) * days;

  const monthly = monthlyAccrual(cert);
  let total = 0;
  let cursor = new Date(start.getFullYear(), start.getMonth(), 1);

  while (cursor.getTime() < end.getTime()) {
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const monthStart = new Date(year, month, 1);
    const monthEnd = new Date(year, month + 1, 1);
    const segmentStart = start.getTime() > monthStart.getTime() ? start : monthStart;
    const segmentEnd = end.getTime() < monthEnd.getTime() ? end : monthEnd;
    const segmentDays = localDayCount(segmentStart, segmentEnd);
    if (segmentDays > 0) total += (monthly * segmentDays) / new Date(year, month + 1, 0).getDate();
    cursor = monthEnd;
  }

  return total;
}

export function accruedByCurrency(certs: CertMetricsInput[], from: Date, toExclusive: Date) {
  const totals = new Map<string, number>();

  for (const cert of certs) {
    const accrued = accruedForCert(cert, from, toExclusive);
    if (accrued <= 0) continue;
    totals.set(cert.currency, (totals.get(cert.currency) ?? 0) + accrued);
  }

  return totals;
}

export function sortCurrencyTotals(totals: Map<string, number>) {
  return [...totals.entries()].sort(([a], [b]) => a.localeCompare(b));
}

export function earningsTodayByCurrency(certs: CertMetricsInput[], now = new Date()) {
  const today = startOfDay(now);
  return sortCurrencyTotals(accruedByCurrency(certs, today, addDays(today, 1)));
}

const PAYOUT_MONTHS = {
  monthly: 1,
  quarterly: 3,
  semiannually: 6,
  annually: 12,
} as const;

function addMonthsClamped(date: Date, months: number) {
  const result = new Date(date.getFullYear(), date.getMonth() + months, 1);
  const lastDay = new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate();
  result.setDate(Math.min(date.getDate(), lastDay));
  return result;
}

// shortcut: only the Egyptian Fri/Sat weekend is handled; add a holiday calendar for bank holidays.
function effectivePayoutDate(date: Date, rule?: CertMetricsInput["payoutDateRule"]) {
  const paymentDate = startOfDay(date);
  if (rule !== "next_business_day") return paymentDate;
  while (EGYPT_WEEKEND_DAYS.has(paymentDate.getDay())) paymentDate.setDate(paymentDate.getDate() + 1);
  return paymentDate;
}

function periodicInterest(cert: CertMetricsInput, payout: keyof typeof PAYOUT_MONTHS) {
  return (cert.amount * cert.rateBps) / 10_000 / (12 / PAYOUT_MONTHS[payout]);
}

function forEachPayout(
  cert: CertMetricsInput,
  from: Date,
  toExclusive: Date,
  add: (date: Date, amount: number, kind: "interest" | "maturity") => void,
) {
  const payout = cert.payout ?? "monthly";
  const fromTime = startOfDay(from).getTime();
  const toTime = startOfDay(toExclusive).getTime();

  if (payout === "at_maturity") {
    const maturityDate = effectivePayoutDate(cert.matureAt, cert.payoutDateRule);
    const maturityTime = maturityDate.getTime();
    if (maturityTime >= fromTime && maturityTime < toTime) add(maturityDate, expectedRevenue(cert), "maturity");
    return;
  }

  if (payout === "daily") {
    for (let day = new Date(fromTime); day.getTime() < toTime; day = addDays(day, 1)) {
      if (activeDays(cert, day, addDays(day, 1)) > 0) add(day, dailyEarnings(cert), "interest");
    }
    return;
  }

  const months = PAYOUT_MONTHS[payout];
  const maturityTime = startOfDay(cert.matureAt).getTime();

  for (let count = months; ; count += months) {
    const scheduledDate = addMonthsClamped(cert.startedAt, count);
    const scheduledTime = scheduledDate.getTime();
    if (scheduledTime > maturityTime) break;
    const paymentDate = effectivePayoutDate(scheduledDate, cert.payoutDateRule);
    const paymentTime = paymentDate.getTime();
    if (paymentTime >= fromTime && paymentTime < toTime) add(paymentDate, periodicInterest(cert, payout), "interest");
    if (scheduledTime === maturityTime) break;
  }
}

export type ActualPayout = {
  certId: string;
  dueOn: string;
  receivedAt: Date | string;
  amount: number;
  currency: string;
  kind: "interest" | "maturity";
};

export function payoutByCurrency(
  certs: CertMetricsInput[],
  from: Date,
  toExclusive: Date,
  actualPayouts: ActualPayout[] = [],
) {
  const totals = new Map<string, number>();
  const fromKey = localDateKey(from);
  const toKey = localDateKey(toExclusive);
  const actualByKey = new Map(
    actualPayouts.map((payout) => [`${payout.certId}:${payout.dueOn}:${payout.kind}`, payout]),
  );
  const matched = new Set<string>();

  for (const cert of certs) {
    forEachPayout(cert, from, toExclusive, (date, amount, kind) => {
      const key = cert.id ? `${cert.id}:${localDateKey(date)}:${kind}` : undefined;
      const actual = key ? actualByKey.get(key) : undefined;
      if (key && actual) matched.add(key);
      totals.set(cert.currency, (totals.get(cert.currency) ?? 0) + (actual?.amount ?? amount));
    });
  }

  for (const actual of actualPayouts) {
    const key = `${actual.certId}:${actual.dueOn}:${actual.kind}`;
    if (matched.has(key) || actual.dueOn < fromKey || actual.dueOn >= toKey) continue;
    totals.set(actual.currency, (totals.get(actual.currency) ?? 0) + actual.amount);
  }

  return totals;
}

export type UpcomingPayout = {
  id?: string;
  name: string;
  currency: string;
  date: Date;
  amount: number;
  kind: "interest" | "maturity";
};

export function upcomingPayouts(certs: CertMetricsInput[], from: Date, toExclusive: Date) {
  const payouts: UpcomingPayout[] = [];

  for (const cert of certs) {
    forEachPayout(cert, from, toExclusive, (date, amount, kind) => {
      payouts.push({
        id: cert.id,
        name: cert.name,
        currency: cert.currency,
        date,
        amount,
        kind,
      });
    });
  }

  return payouts.sort((left, right) => left.date.getTime() - right.date.getTime());
}

export function payoutSummary(certs: CertMetricsInput[], now = new Date(), actualPayouts: ActualPayout[] = []) {
  const todayStart = startOfDay(now);
  const tomorrowStart = addDays(todayStart, 1);
  const dayAfterTomorrowStart = addDays(todayStart, 2);
  const yesterdayStart = addDays(todayStart, -1);
  const monthStart = startOfMonth(now);
  const monthDays = localDayCount(monthStart, tomorrowStart);
  const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastMonthSamePeriodEnd = new Date(Math.min(addDays(lastMonthStart, monthDays).getTime(), monthStart.getTime()));
  const monthBeforeLastStart = new Date(now.getFullYear(), now.getMonth() - 2, 1);

  return {
    today: payoutByCurrency(certs, todayStart, tomorrowStart, actualPayouts),
    tomorrow: payoutByCurrency(certs, tomorrowStart, dayAfterTomorrowStart, actualPayouts),
    yesterday: payoutByCurrency(certs, yesterdayStart, todayStart, actualPayouts),
    month: payoutByCurrency(certs, monthStart, tomorrowStart, actualPayouts),
    lastMonthSamePeriod: payoutByCurrency(certs, lastMonthStart, lastMonthSamePeriodEnd, actualPayouts),
    previousMonth: payoutByCurrency(certs, lastMonthStart, monthStart, actualPayouts),
    monthBeforeLast: payoutByCurrency(certs, monthBeforeLastStart, lastMonthStart, actualPayouts),
  };
}

export function accrualSummary(certs: CertMetricsInput[], now = new Date()) {
  const todayStart = startOfDay(now);
  const tomorrowStart = addDays(todayStart, 1);
  const dayAfterTomorrowStart = addDays(todayStart, 2);
  const weekStart = startOfWeek(now);
  const monthStart = startOfMonth(now);
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const weekDays = localDayCount(weekStart, tomorrowStart);
  const lastWeekStart = addDays(weekStart, -7);
  const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const monthBeforeLastStart = new Date(now.getFullYear(), now.getMonth() - 2, 1);

  return {
    today: accruedByCurrency(certs, todayStart, tomorrowStart),
    week: accruedByCurrency(certs, weekStart, tomorrowStart),
    month: accruedByCurrency(certs, monthStart, monthEnd),
    tomorrow: accruedByCurrency(certs, tomorrowStart, dayAfterTomorrowStart),
    yesterday: accruedByCurrency(certs, addDays(todayStart, -1), todayStart),
    lastWeek: accruedByCurrency(certs, lastWeekStart, addDays(lastWeekStart, weekDays)),
    previousMonth: accruedByCurrency(certs, lastMonthStart, monthStart),
    monthBeforeLast: accruedByCurrency(certs, monthBeforeLastStart, lastMonthStart),
  };
}

export function averageDailyByCurrency(totals: Map<string, number>, days: number) {
  const averages = new Map<string, number>();
  if (days <= 0) return averages;

  for (const [currency, amount] of totals) averages.set(currency, amount / days);
  return averages;
}

export function percentChange(current: number | undefined, previous: number | undefined) {
  if (!previous || previous <= 0) return null;
  return (((current ?? 0) - previous) / previous) * 100;
}

export function payoutDetails(certs: CertMetricsInput[], now = new Date()) {
  return certs.map((cert) => ({
    ...cert,
    interest: expectedRevenue(cert),
    payout: cert.amount + expectedRevenue(cert),
    daysLeft: Math.ceil((cert.matureAt.getTime() - now.getTime()) / DAY_MS),
  }));
}

export function formatMoney(value: number, currency: string, maximumFractionDigits = 2, locale = "en") {
  return `${new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-EG", { maximumFractionDigits }).format(value)} ${currency}`;
}
