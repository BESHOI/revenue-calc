export type CertPayout = "monthly" | "quarterly" | "semiannually" | "annually" | "at_maturity" | "daily";

export type RateChange = {
  effectiveOn: string;
  rateBps: number;
};

export type PayoutDateRule = "calendar_day" | "next_business_day";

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
  payoutDateRule?: PayoutDateRule | null;
  rateChanges?: Array<RateChange>;
};

const DAYS_PER_YEAR = 365;
const DAY_MS = 86_400_000;
const PIASTRES_PER_EGP = 100;
const EGYPT_WEEKEND_DAYS = new Set([5, 6]);
// LCM of 28, 29, 30, 31 lets prorated monthly interest stay exact with integer arithmetic.
const MONTH_DAY_LCM = 377_580n;

const PAYOUT_MONTHS = {
  monthly: 1,
  quarterly: 3,
  semiannually: 6,
  annually: 12,
} as const;

type Fraction = { num: bigint; den: bigint };

const ZERO: Fraction = { num: 0n, den: 1n };

function addFraction(left: Fraction, right: Fraction): Fraction {
  if (left.num === 0n) {
    return right;
  }
  if (right.num === 0n) {
    return left;
  }
  return { num: left.num * right.den + right.num * left.den, den: left.den * right.den };
}

function fractionToNumber(value: Fraction) {
  return Number(value.num) / Number(value.den);
}

function roundFractionHalfUp(value: Fraction) {
  return (value.num * 2n + value.den) / (2n * value.den);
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

export function parseDateKey(value: string) {
  const [year = 0, month = 1, day = 1] = value.split("-").map(Number);
  return { year, month, day };
}

function toUtcDate(value: string) {
  const { year, month, day } = parseDateKey(value);
  return new Date(Date.UTC(year, month - 1, day));
}

export function addDaysKey(value: string, days: number) {
  const date = toUtcDate(value);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function addMonthsKey(value: string, months: number) {
  const { year, month, day } = parseDateKey(value);
  const targetMonth = month - 1 + months;
  const lastDay = new Date(Date.UTC(year, targetMonth + 1, 0)).getUTCDate();
  return `${new Date(Date.UTC(year, targetMonth, Math.min(day, lastDay))).toISOString().slice(0, 10)}`;
}

export function dateKey(value: Date | string) {
  if (typeof value === "string") {
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return value;
    }
    return localDateKey(new Date(value));
  }
  return localDateKey(value);
}

function dateKeyDay(date: Date) {
  return Date.parse(`${localDateKey(date)}T00:00:00.000Z`) / DAY_MS;
}

export function localDayCount(from: Date, toExclusive: Date) {
  return Math.max(0, dateKeyDay(toExclusive) - dateKeyDay(from));
}

export function isBusinessDay(date: Date, holidays?: ReadonlySet<string>) {
  return !EGYPT_WEEKEND_DAYS.has(date.getDay()) && !holidays?.has(localDateKey(date));
}

export function nextBusinessDayDate(date: Date, holidays?: ReadonlySet<string>) {
  const result = startOfDay(date);
  while (!isBusinessDay(result, holidays)) {
    result.setDate(result.getDate() + 1);
  }
  return result;
}

export function nextBusinessDayKey(value: string, holidays?: ReadonlySet<string>) {
  let current = value;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    current = addDaysKey(current, 1);
    if (isBusinessDay(toUtcDate(current), holidays)) {
      return current;
    }
  }
  return current;
}

export function effectivePayoutDate(date: Date, rule?: PayoutDateRule | string | null, holidays?: ReadonlySet<string>) {
  if (rule !== "next_business_day") {
    return startOfDay(date);
  }
  return nextBusinessDayDate(date, holidays);
}

function addMonthsClamped(date: Date, months: number) {
  const result = new Date(date.getFullYear(), date.getMonth() + months, 1);
  const lastDay = new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate();
  result.setDate(Math.min(date.getDate(), lastDay));
  return result;
}

function activeRange(cert: CertMetricsInput, from: Date, toExclusive: Date) {
  const startKey =
    localDateKey(from) > localDateKey(cert.startedAt) ? localDateKey(from) : localDateKey(cert.startedAt);
  const endKey =
    localDateKey(toExclusive) < localDateKey(cert.matureAt) ? localDateKey(toExclusive) : localDateKey(cert.matureAt);
  return {
    start: startOfDay(new Date(`${startKey}T00:00:00`)),
    end: startOfDay(new Date(`${endKey}T00:00:00`)),
  };
}

export function rateBefore(cert: Pick<CertMetricsInput, "rateBps" | "startedAt" | "rateChanges">, date: Date | string) {
  const key = dateKey(date);
  let rate = cert.rateBps;
  let effective = dateKey(cert.startedAt);
  for (const change of cert.rateChanges ?? []) {
    if (change.effectiveOn < key && change.effectiveOn >= effective) {
      rate = change.rateBps;
      effective = change.effectiveOn;
    }
  }
  return rate;
}

export function rateAt(cert: Pick<CertMetricsInput, "rateBps" | "startedAt" | "rateChanges">, date: Date | string) {
  const key = dateKey(date);
  let rate = cert.rateBps;
  let effective = dateKey(cert.startedAt);
  for (const change of cert.rateChanges ?? []) {
    if (change.effectiveOn <= key && change.effectiveOn >= effective) {
      rate = change.rateBps;
      effective = change.effectiveOn;
    }
  }
  return rate;
}

type RatePeriod = { start: Date; end: Date; rateBps: number };

function ratePeriods(cert: CertMetricsInput, start: Date, end: Date): Array<RatePeriod> {
  if (start.getTime() >= end.getTime()) {
    return [];
  }
  const changes = [...(cert.rateChanges ?? [])]
    .filter((change) => change.effectiveOn >= localDateKey(start) && change.effectiveOn < localDateKey(end))
    .sort((left, right) => left.effectiveOn.localeCompare(right.effectiveOn));
  const periods: Array<RatePeriod> = [];
  let cursor = start;
  let currentRate = rateAt(cert, start);
  for (const change of changes) {
    const boundary = startOfDay(new Date(`${change.effectiveOn}T00:00:00`));
    if (boundary.getTime() > cursor.getTime()) {
      periods.push({ start: cursor, end: boundary, rateBps: currentRate });
    }
    cursor = boundary;
    currentRate = change.rateBps;
  }
  if (cursor.getTime() < end.getTime()) {
    periods.push({ start: cursor, end, rateBps: currentRate });
  }
  return periods;
}

function monthlyFraction(amountEgp: number, rateBps: number, days: number, monthDays: number): Fraction {
  return {
    num:
      BigInt(amountEgp) *
      BigInt(PIASTRES_PER_EGP) *
      BigInt(rateBps) *
      BigInt(days) *
      (MONTH_DAY_LCM / BigInt(monthDays)),
    den: 10_000n * 12n * MONTH_DAY_LCM,
  };
}

function dailyFraction(amountEgp: number, rateBps: number, days: number): Fraction {
  return {
    num: BigInt(amountEgp) * BigInt(PIASTRES_PER_EGP) * BigInt(rateBps) * BigInt(days),
    den: 10_000n * BigInt(DAYS_PER_YEAR),
  };
}

function accrualFraction(cert: CertMetricsInput, from: Date, toExclusive: Date): Fraction {
  const { start, end } = activeRange(cert, from, toExclusive);
  if (start.getTime() >= end.getTime()) {
    return ZERO;
  }
  let total = ZERO;
  for (const period of ratePeriods(cert, start, end)) {
    const days = localDayCount(period.start, period.end);
    if (days <= 0) {
      continue;
    }
    if (cert.payout === "daily") {
      total = addFraction(total, dailyFraction(cert.amount, period.rateBps, days));
      continue;
    }
    let cursor = new Date(period.start.getFullYear(), period.start.getMonth(), 1);
    while (cursor.getTime() < period.end.getTime()) {
      const year = cursor.getFullYear();
      const month = cursor.getMonth();
      const monthStart = new Date(year, month, 1);
      const monthEnd = new Date(year, month + 1, 1);
      const segmentStart = period.start.getTime() > monthStart.getTime() ? period.start : monthStart;
      const segmentEnd = period.end.getTime() < monthEnd.getTime() ? period.end : monthEnd;
      const segmentDays = localDayCount(segmentStart, segmentEnd);
      if (segmentDays > 0) {
        total = addFraction(
          total,
          monthlyFraction(cert.amount, period.rateBps, segmentDays, new Date(year, month + 1, 0).getDate()),
        );
      }
      cursor = monthEnd;
    }
  }
  return total;
}

export function accruedBetween(cert: CertMetricsInput, from: Date, toExclusive: Date) {
  return fractionToNumber(accrualFraction(cert, from, toExclusive)) / PIASTRES_PER_EGP;
}

function periodInterestFraction(cert: CertMetricsInput, from: Date, toExclusive: Date, months: number): Fraction {
  const { start, end } = activeRange(cert, from, toExclusive);
  const totalDays = localDayCount(start, end);
  if (totalDays <= 0 || months <= 0) {
    return ZERO;
  }
  let total = ZERO;
  for (const period of ratePeriods(cert, start, end)) {
    const days = localDayCount(period.start, period.end);
    if (days <= 0) {
      continue;
    }
    total = addFraction(total, {
      num: BigInt(cert.amount) * BigInt(PIASTRES_PER_EGP) * BigInt(period.rateBps) * BigInt(days) * BigInt(months),
      den: 10_000n * 12n * BigInt(totalDays),
    });
  }
  return total;
}

export function interestForPeriod(cert: CertMetricsInput, from: Date, toExclusive: Date, months: number) {
  return fractionToNumber(periodInterestFraction(cert, from, toExclusive, months)) / PIASTRES_PER_EGP;
}

function effectiveRateForPeriod(cert: CertMetricsInput, from: Date, toExclusive: Date) {
  const { start, end } = activeRange(cert, from, toExclusive);
  const totalDays = localDayCount(start, end);
  if (totalDays <= 0) {
    return rateAt(cert, from);
  }
  let weighted = 0;
  for (const period of ratePeriods(cert, start, end)) {
    weighted += period.rateBps * localDayCount(period.start, period.end);
  }
  return Math.round(weighted / totalDays);
}

export function dailyEarnings(cert: CertMetricsInput, date?: Date) {
  const rate = rateAt(cert, date ?? cert.startedAt);
  return (cert.amount * rate) / 10_000 / DAYS_PER_YEAR;
}

export function expectedRevenue(cert: CertMetricsInput) {
  return interestForPeriod(cert, cert.startedAt, cert.matureAt, cert.termMonths);
}

export function accruedByCurrency(certs: Array<CertMetricsInput>, from: Date, toExclusive: Date) {
  const totals = new Map<string, number>();
  for (const cert of certs) {
    const accrued = accruedBetween(cert, from, toExclusive);
    if (accrued <= 0) {
      continue;
    }
    totals.set(cert.currency, (totals.get(cert.currency) ?? 0) + accrued);
  }
  return totals;
}

export function sortCurrencyTotals(totals: Map<string, number>) {
  return [...totals.entries()].sort(([a], [b]) => a.localeCompare(b));
}

export function earningsTodayByCurrency(certs: Array<CertMetricsInput>, now = new Date()) {
  const today = startOfDay(now);
  return sortCurrencyTotals(accruedByCurrency(certs, today, addDays(today, 1)));
}

export type ScheduledPayout = {
  date: Date;
  scheduledDate: Date;
  amountPiastres: number;
  rateBps: number;
  kind: "interest" | "maturity";
};

function periodicSchedule(cert: CertMetricsInput, holidays?: ReadonlySet<string>): Array<ScheduledPayout> {
  const payout = cert.payout;
  if (!payout || payout === "daily" || payout === "at_maturity") {
    return [];
  }
  const months = PAYOUT_MONTHS[payout];
  const maturityTime = startOfDay(cert.matureAt).getTime();
  const scheduledDates: Array<Date> = [];
  for (let count = months; ; count += months) {
    const scheduledDate = addMonthsClamped(cert.startedAt, count);
    if (scheduledDate.getTime() > maturityTime) {
      break;
    }
    scheduledDates.push(scheduledDate);
    if (scheduledDate.getTime() === maturityTime) {
      break;
    }
  }
  if (scheduledDates.length === 0) {
    return [];
  }

  const periodFractions: Array<Fraction> = [];
  const periodRates: Array<number> = [];
  let periodStart = cert.startedAt;
  for (const scheduledDate of scheduledDates) {
    periodFractions.push(periodInterestFraction(cert, periodStart, scheduledDate, months));
    periodRates.push(effectiveRateForPeriod(cert, periodStart, scheduledDate));
    periodStart = scheduledDate;
  }
  const exactRounded = periodFractions.map((fraction) => Number(roundFractionHalfUp(fraction)));
  const totalRounded = Number(roundFractionHalfUp(periodFractions.reduce(addFraction, ZERO)));
  let residual = totalRounded - exactRounded.reduce((sum, amount) => sum + amount, 0);
  // Take any negative residual from earlier coupons so the last coupon never goes below zero.
  for (let index = exactRounded.length - 1; index >= 0 && residual !== 0; index -= 1) {
    const current = exactRounded[index] ?? 0;
    if (residual > 0) {
      exactRounded[index] = current + residual;
      residual = 0;
    } else {
      const reduction = Math.min(current, -residual);
      exactRounded[index] = current - reduction;
      residual += reduction;
    }
  }

  return scheduledDates.map((scheduledDate, index) => ({
    date: effectivePayoutDate(scheduledDate, cert.payoutDateRule, holidays),
    scheduledDate,
    amountPiastres: exactRounded[index] ?? 0,
    rateBps: periodRates[index] ?? rateAt(cert, scheduledDate),
    kind: "interest" as const,
  }));
}

export function scheduledPayouts(
  cert: CertMetricsInput,
  from: Date,
  toExclusive: Date,
  holidays?: ReadonlySet<string>,
) {
  const payout = cert.payout ?? "monthly";
  const fromTime = startOfDay(from).getTime();
  const toTime = startOfDay(toExclusive).getTime();

  if (payout === "at_maturity") {
    const maturityDate = effectivePayoutDate(cert.matureAt, cert.payoutDateRule, holidays);
    const maturityTime = maturityDate.getTime();
    if (maturityTime < fromTime || maturityTime >= toTime) {
      return [];
    }
    return [
      {
        date: maturityDate,
        scheduledDate: startOfDay(cert.matureAt),
        amountPiastres: Number(
          roundFractionHalfUp(periodInterestFraction(cert, cert.startedAt, cert.matureAt, cert.termMonths)),
        ),
        rateBps: effectiveRateForPeriod(cert, cert.startedAt, cert.matureAt),
        kind: "maturity" as const,
      },
    ];
  }

  if (payout === "daily") {
    const payouts: Array<ScheduledPayout> = [];
    for (let day = new Date(fromTime); day.getTime() < toTime; day = addDays(day, 1)) {
      const fraction = accrualFraction(cert, day, addDays(day, 1));
      if (fraction.num > 0n) {
        payouts.push({
          date: day,
          scheduledDate: day,
          amountPiastres: Number(roundFractionHalfUp(fraction)),
          rateBps: rateAt(cert, day),
          kind: "interest",
        });
      }
    }
    return payouts;
  }

  return periodicSchedule(cert, holidays).filter((payoutRow) => {
    const time = payoutRow.date.getTime();
    return time >= fromTime && time < toTime;
  });
}

export type ActualPayout = {
  certId: string;
  dueOn: string;
  receivedAt: Date | string;
  amountPiastres: number;
  currency: string;
  kind: "interest" | "maturity";
};

export function payoutByCurrency(
  certs: Array<CertMetricsInput>,
  from: Date,
  toExclusive: Date,
  actualPayouts: Array<ActualPayout> = [],
  holidays?: ReadonlySet<string>,
) {
  const totals = new Map<string, number>();
  const fromKey = localDateKey(from);
  const toKey = localDateKey(toExclusive);
  const actualByKey = new Map(
    actualPayouts.map((payout) => [`${payout.certId}:${payout.dueOn}:${payout.kind}`, payout]),
  );
  const matched = new Set<string>();

  for (const cert of certs) {
    for (const payout of scheduledPayouts(cert, from, toExclusive, holidays)) {
      const key = cert.id ? `${cert.id}:${localDateKey(payout.date)}:${payout.kind}` : undefined;
      const actual = key ? actualByKey.get(key) : undefined;
      if (key && actual) {
        matched.add(key);
      }
      totals.set(cert.currency, (totals.get(cert.currency) ?? 0) + (actual?.amountPiastres ?? payout.amountPiastres));
    }
  }

  for (const actual of actualPayouts) {
    const key = `${actual.certId}:${actual.dueOn}:${actual.kind}`;
    if (matched.has(key) || actual.dueOn < fromKey || actual.dueOn >= toKey) {
      continue;
    }
    totals.set(actual.currency, (totals.get(actual.currency) ?? 0) + actual.amountPiastres);
  }
  return totals;
}

export type UpcomingPayout = {
  id?: string;
  name: string;
  currency: string;
  date: Date;
  amountPiastres: number;
  kind: "interest" | "maturity";
};

export function upcomingPayouts(
  certs: Array<CertMetricsInput>,
  from: Date,
  toExclusive: Date,
  holidays?: ReadonlySet<string>,
  actualPayouts: Array<ActualPayout> = [],
) {
  const actualKeys = new Set(actualPayouts.map((payout) => `${payout.certId}:${payout.dueOn}:${payout.kind}`));
  const payouts: Array<UpcomingPayout> = [];
  for (const cert of certs) {
    for (const payout of scheduledPayouts(cert, from, toExclusive, holidays)) {
      if (cert.id && actualKeys.has(`${cert.id}:${localDateKey(payout.date)}:${payout.kind}`)) {
        continue;
      }
      payouts.push({
        id: cert.id,
        name: cert.name,
        currency: cert.currency,
        date: payout.date,
        amountPiastres: payout.amountPiastres,
        kind: payout.kind,
      });
    }
  }
  return payouts.sort((left, right) => left.date.getTime() - right.date.getTime());
}

export function payoutSummary(
  certs: Array<CertMetricsInput>,
  now = new Date(),
  actualPayouts: Array<ActualPayout> = [],
  holidays?: ReadonlySet<string>,
) {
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
    today: payoutByCurrency(certs, todayStart, tomorrowStart, actualPayouts, holidays),
    tomorrow: payoutByCurrency(certs, tomorrowStart, dayAfterTomorrowStart, actualPayouts, holidays),
    yesterday: payoutByCurrency(certs, yesterdayStart, todayStart, actualPayouts, holidays),
    month: payoutByCurrency(certs, monthStart, tomorrowStart, actualPayouts, holidays),
    lastMonthSamePeriod: payoutByCurrency(certs, lastMonthStart, lastMonthSamePeriodEnd, actualPayouts, holidays),
    previousMonth: payoutByCurrency(certs, lastMonthStart, monthStart, actualPayouts, holidays),
    monthBeforeLast: payoutByCurrency(certs, monthBeforeLastStart, lastMonthStart, actualPayouts, holidays),
  };
}

export function accrualSummary(certs: Array<CertMetricsInput>, now = new Date()) {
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
  if (days <= 0) {
    return averages;
  }
  for (const [currency, amount] of totals) {
    averages.set(currency, amount / days);
  }
  return averages;
}

export function percentChange(current: number | undefined, previous: number | undefined) {
  if (!previous || previous <= 0) {
    return null;
  }
  return (((current ?? 0) - previous) / previous) * 100;
}

export function payoutDetails(certs: Array<CertMetricsInput>, now = new Date()) {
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

export function formatPiastres(value: number, currency: string, locale = "en") {
  return formatMoney(value / PIASTRES_PER_EGP, currency, 2, locale);
}

export function egpToPiastres(value: number) {
  return Math.round(value * PIASTRES_PER_EGP);
}

export function piastresToEgp(value: number) {
  return value / PIASTRES_PER_EGP;
}
