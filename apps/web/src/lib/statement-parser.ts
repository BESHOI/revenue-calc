import type { CertPayout } from "./cert-metrics";

export const statementCurrencies = ["EGP", "USD", "EUR", "GBP", "AED", "SAR", "QAR"] as const;

export type StatementCurrency = (typeof statementCurrencies)[number];

export type ParsedStatementRow = {
  date: string;
  valueDate: string | null;
  description: string;
  debit: number | null;
  credit: number | null;
  balance: number | null;
  raw: string;
};

export type ParsedCertificate = {
  row: ParsedStatementRow;
  name: string;
  amount: number;
  currency: StatementCurrency;
  startedAt: string;
  rateBps: number | null;
  termMonths: number | null;
  payout?: CertPayout;
  warnings: Array<string>;
};

export type ParsedStatement = {
  period: { from: string; to: string } | null;
  currency: StatementCurrency;
  bankHint: string | null;
  rows: Array<ParsedStatementRow>;
  certificates: Array<ParsedCertificate>;
};

const PAYOUT_BY_PERIODS: Partial<Record<number, CertPayout>> = {
  12: "monthly",
  4: "quarterly",
  2: "semiannually",
  1: "annually",
};

const DATE_TOKEN = String.raw`\d{1,2}\s*[/.\-]\s*\d{1,2}\s*[/.\-]\s*\d{2,4}|\d{4}-\d{2}-\d{2}|\d{1,2}\s*[-/ ]\s*[A-Za-z\u0600-\u06FF]+\s*[-/ ]\s*\d{2,4}`;
const ROW_RE = new RegExp(String.raw`^(?:\d{1,3}\s+)?(${DATE_TOKEN})(?:\s+(${DATE_TOKEN}))?\s+(.+)$`);
const TAIL_RE = /((?:\s+[-+]?\(?\d[\d,]*(?:\.\d{1,2})?\)?(?:\s*(?:CR|DR))?){1,5})\s*$/i;

const MONTHS: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
  يناير: 1,
  فبراير: 2,
  مارس: 3,
  أبريل: 4,
  ابريل: 4,
  مايو: 5,
  يونيو: 6,
  يوليو: 7,
  أغسطس: 8,
  اغسطس: 8,
  سبتمبر: 9,
  أكتوبر: 10,
  اكتوبر: 10,
  نوفمبر: 11,
  ديسمبر: 12,
};

const STRONG_CERT_RE = /\b(certificate|certificates|cert|cd|شهادة|شهادات|وديعة|ودائع)\b/i;
const DEPOSIT_RE = /\b(deposit|deposits|investment|savings|renewal|renewed|إيداع|ايداع|تجديد|استثمار|ادخار)\b/i;
const TERM_DEPOSIT_RE = /\b(term deposit|fixed deposit|certificate of deposit)\b/i;
const INTEREST_RE = /\b(interest|return|profit|coupon|عائد|فائدة|أرباح|ارباح)\b/i;
const MATURITY_RE = /\b(maturity|matured|redemption|redeem|rollover|rolled over|استرداد|استحقاق)\b/i;
const ROLLOVER_RE = /\b(rollover|rolled over)\b/i;
const CREDIT_HINT_RE = /\b(deposit|credit|interest|salary|refund|received|incoming|in|عائد|فائدة|إيداع|ايداع|راتب)\b/i;
const CREDIT_CARD_PAYMENT_RE = /\bcredit card payment\b/i;
const CONTINUATION_RE =
  /^(?:interest|purchase|rollover|maturity|renewal|profit|return|عائد|فائدة|شراء|تجديد|استحقاق)\b|%|\b\d+\s*(?:months?|years?|شهور|أشهر|اشهر|سنوات|سنة)\b/i;

const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹";

function toAsciiDigits(value: string) {
  return value.replaceAll(/[٠-٩۰-۹]/g, (digit) => String(ARABIC_DIGITS.indexOf(digit) % 10));
}

function formatIsoDate(year: number, month: number, day: number) {
  if (year < 100) {
    year += 2000;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

type DateOrder = "dmy" | "mdy";

function detectDateOrder(lines: Array<string>): DateOrder {
  for (const line of lines) {
    const dates = toAsciiDigits(line).match(new RegExp(DATE_TOKEN, "g")) ?? [];
    for (const date of dates) {
      const parts = date.match(/^(\d{1,4})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{1,4})$/);
      if (!parts) {
        continue;
      }
      if (Number(parts[1]) > 12 && Number(parts[2]) <= 12) {
        return "dmy";
      }
      if (Number(parts[2]) > 12 && Number(parts[1]) <= 12) {
        return "mdy";
      }
    }
  }

  return "dmy";
}

export function parseDateToken(token: string, order: DateOrder = "dmy"): string | null {
  const clean = toAsciiDigits(token).replaceAll(",", "").replaceAll(/\s+/g, " ").trim();
  const numeric = clean.match(/^(\d{1,4})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{1,4})$/);

  if (numeric) {
    const [, first, second, third] = numeric;
    if (first.length === 4) {
      return formatIsoDate(Number(first), Number(second), Number(third));
    }
    if (order === "mdy") {
      return formatIsoDate(Number(third), Number(first), Number(second));
    }
    return formatIsoDate(Number(third), Number(second), Number(first));
  }

  const named = clean.match(/^(\d{1,2})\s*[-/ ]\s*([A-Za-z\u0600-\u06FF]+)\s*[-/ ]\s*(\d{2,4})$/);
  if (named) {
    const month = MONTHS[named[2].toLowerCase()];
    if (month) {
      return formatIsoDate(Number(named[3]), month, Number(named[1]));
    }
  }

  return null;
}

function parseAmount(token: string): number | null {
  const cleaned = toAsciiDigits(token)
    .replaceAll(",", "")
    .replace(/\s*(CR|DR)$/i, "")
    .trim();
  const negative = (cleaned.startsWith("(") && cleaned.endsWith(")")) || cleaned.startsWith("-");
  const value = Number(cleaned.replaceAll(/[()\-+]/g, ""));

  if (!Number.isFinite(value)) {
    return null;
  }
  return /DR$/i.test(token) || negative ? -value : value;
}

function getNumbers(value: string): Array<number> {
  const matches = value.match(/-?\(?\d[\d,]*(?:\.\d{1,2})?\)?(?:\s*(?:CR|DR))?/gi) ?? [];
  return matches.map(parseAmount).filter((amount): amount is number => amount !== null && amount !== undefined);
}

function cleanDescription(value: string) {
  return value
    .replaceAll(/[|]+/g, " ")
    .replaceAll(/\s+/g, " ")
    .replaceAll(/^[\s:;,.=-]+|[\s:;,.=-]+$/g, "")
    .trim();
}

function detectAmountColumns(lines: Array<string>) {
  for (const line of lines.slice(0, 40)) {
    if (/debit/i.test(line) && /credit/i.test(line) && /balance/i.test(line)) {
      return 3;
    }
    if (/withdrawal/i.test(line) && /deposit/i.test(line) && /balance/i.test(line)) {
      return 3;
    }
    if (/amount/i.test(line) && /balance/i.test(line)) {
      return 2;
    }
  }

  return 3;
}

function detectCurrency(lines: Array<string>): StatementCurrency {
  const header = lines.slice(0, 40).join(" ");
  const explicit = header.match(/\b(EGP|USD|EUR|GBP|AED|SAR|QAR)\b/i);
  if (explicit) {
    const code = explicit[1].toUpperCase();
    const currency = statementCurrencies.find((candidate) => candidate === code);
    if (currency) {
      return currency;
    }
  }

  if (/\b(USD|US\$|\$)\b/i.test(header)) {
    return "USD";
  }
  if (/\b(EUR|€)\b/i.test(header)) {
    return "EUR";
  }
  if (/\b(GBP|£)\b/i.test(header)) {
    return "GBP";
  }

  return "EGP";
}

function datesAfter(lines: Array<string>, index: number, order: DateOrder) {
  const dates = lines
    .slice(index, index + 4)
    .join(" ")
    .match(new RegExp(DATE_TOKEN, "g"));

  return (dates ?? [])
    .map((date) => parseDateToken(date, order))
    .filter((date): date is string => date !== null && date !== undefined);
}

function detectPeriod(lines: Array<string>, order: DateOrder): { from: string; to: string } | null {
  for (const line of lines) {
    const dates = line.match(new RegExp(DATE_TOKEN, "g"));
    if (dates && dates.length >= 2 && /period|from date|to date|statement|للفترة|من تاريخ|إلى تاريخ/i.test(line)) {
      const from = parseDateToken(dates[0], order);
      const to = parseDateToken(dates[1], order);
      if (from && to) {
        return { from, to };
      }
    }
  }

  const labels = lines.map((line) => line.trim().toLowerCase());
  const fromIndex = labels.findIndex((line) => /\bfrom date\b|من تاريخ/.test(line));
  const toIndex = labels.findIndex((line) => /\bto date\b|إلى تاريخ|الى تاريخ/.test(line));

  if (fromIndex >= 0) {
    const fromDates = datesAfter(lines, fromIndex, order);
    if (fromDates.length > 0) {
      const from = fromDates[0];
      const toDates = toIndex >= 0 ? datesAfter(lines, toIndex, order) : [];
      const to = toDates.find((date) => date !== from) ?? fromDates.find((date) => date !== from);
      if (to) {
        return { from, to };
      }
    }
  }

  if (toIndex >= 0) {
    const toDates = datesAfter(lines, toIndex, order);
    if (toDates.length > 0) {
      const to = toDates[0];
      const fromDates = fromIndex >= 0 ? datesAfter(lines, fromIndex, order) : [];
      const from = fromDates.find((date) => date !== to);
      if (from) {
        return { from, to };
      }
    }
  }

  return null;
}

function detectOpeningBalance(lines: Array<string>) {
  for (const line of lines.slice(0, 40)) {
    if (!/opening balance|balance brought forward|رصيد سابق|رصيد افتتاحي/i.test(line)) {
      continue;
    }
    const numbers = getNumbers(line);
    if (numbers.length > 0) {
      return numbers.at(-1) ?? null;
    }
  }

  return null;
}

function classifyAmounts(
  numbers: Array<number>,
  amountColumns: number,
  previousBalance: number | null,
  description: string,
) {
  const values = numbers.slice(-amountColumns);

  if (values.length >= 3) {
    const [debit, credit, balance] = values;

    if (INTEREST_RE.test(description) || MATURITY_RE.test(description)) {
      return { debit: null, credit: debit || credit, balance };
    }

    return { debit: debit || null, credit: credit || null, balance };
  }

  if (values.length === 2) {
    const [amount, balance] = values;

    if (INTEREST_RE.test(description) || MATURITY_RE.test(description)) {
      return { debit: null, credit: amount, balance };
    }

    const delta = previousBalance === null || previousBalance === undefined ? null : balance - previousBalance;
    if (delta !== null && delta !== undefined && Math.abs(delta - amount) < 0.01) {
      return { debit: null, credit: amount, balance };
    }
    if (delta !== null && delta !== undefined && Math.abs(delta + amount) < 0.01) {
      return { debit: amount, credit: null, balance };
    }
    if (TERM_DEPOSIT_RE.test(description) || CREDIT_CARD_PAYMENT_RE.test(description)) {
      return { debit: amount, credit: null, balance };
    }
    if (CREDIT_HINT_RE.test(description)) {
      return { debit: null, credit: amount, balance };
    }
    return { debit: amount, credit: null, balance };
  }

  return { debit: null, credit: null, balance: values[0] ?? null };
}

function mergeContinuations(lines: Array<string>) {
  const merged: Array<string> = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    const previous = merged.at(-1);

    if (previous && ROW_RE.test(previous) && CONTINUATION_RE.test(line) && !ROW_RE.test(line)) {
      const tail = previous.match(TAIL_RE);
      if (tail) {
        const index = previous.length - tail[0].length;
        merged[merged.length - 1] =
          `${previous.slice(0, index).trimEnd()} ${line} ${previous.slice(index).trimStart()}`;
      } else {
        merged[merged.length - 1] = `${previous} ${line}`;
      }
    } else {
      merged.push(rawLine);
    }
  }

  return merged;
}

type RawStatementRow = {
  date: string;
  valueDate: string | null;
  description: string;
  numbers: Array<number>;
  raw: string;
};

function balanceContinuity(rows: Array<RawStatementRow>, openingBalance: number | null) {
  let previousBalance = openingBalance;
  let matches = 0;

  for (const row of rows) {
    if (row.numbers.length !== 2) {
      previousBalance = row.numbers.at(-1) ?? previousBalance;
      continue;
    }
    const [amount, balance] = row.numbers;
    if (
      previousBalance !== null &&
      previousBalance !== undefined &&
      amount !== undefined &&
      balance !== undefined &&
      (Math.abs(balance - previousBalance - amount) < 0.01 || Math.abs(balance - previousBalance + amount) < 0.01)
    ) {
      matches += 1;
    }
    previousBalance = balance ?? previousBalance;
  }

  return matches;
}

function isDescendingStatement(rows: Array<RawStatementRow>, openingBalance: number | null) {
  const first = rows[0];
  const last = rows.at(-1);
  if (!first || !last) {
    return false;
  }
  if (first.date !== last.date) {
    return first.date > last.date;
  }
  return balanceContinuity([...rows].reverse(), openingBalance) > balanceContinuity(rows, openingBalance);
}

function parseRows(lines: Array<string>, amountColumns: number, openingBalance: number | null, order: DateOrder) {
  const entries: Array<RawStatementRow> = [];

  for (const rawLine of lines) {
    const line = toAsciiDigits(rawLine).trim();
    if (!line || /^page\s+\d+/i.test(line)) {
      continue;
    }

    const match = line.match(ROW_RE);
    if (!match) {
      const previous = entries.at(-1);
      if (previous && CONTINUATION_RE.test(line)) {
        previous.description = `${previous.description} ${line}`.trim();
        previous.raw = `${previous.raw} ${line}`.trim();
      }
      continue;
    }

    const date = parseDateToken(match[1], order);
    if (!date) {
      continue;
    }

    const valueDate = match[2] ? parseDateToken(match[2], order) : null;
    const rest = match[3].trim();
    if (/opening balance|balance brought forward|رصيد سابق|رصيد افتتاحي/i.test(rest)) {
      continue;
    }

    const padded = rest.startsWith(" ") ? rest : ` ${rest}`;
    const tailMatch = padded.match(TAIL_RE);
    if (!tailMatch) {
      continue;
    }

    const numbers = getNumbers(tailMatch[1]);
    if (numbers.length === 0) {
      continue;
    }

    const description = cleanDescription(padded.slice(0, padded.length - tailMatch[0].length));
    entries.push({ date, valueDate, description, numbers, raw: rawLine.trim() });
  }

  const ordered = isDescendingStatement(entries, openingBalance) ? [...entries].reverse() : entries;
  let previousBalance = openingBalance;
  const parsedByEntry = new Map<RawStatementRow, ParsedStatementRow>();

  // Statements like NBE's list newest transactions first; classify against the chronological balance chain.
  for (const entry of ordered) {
    const amounts = classifyAmounts(entry.numbers, amountColumns, previousBalance, entry.description);
    parsedByEntry.set(entry, {
      date: entry.date,
      valueDate: entry.valueDate,
      description: entry.description,
      debit: amounts.debit,
      credit: amounts.credit,
      balance: amounts.balance,
      raw: entry.raw,
    });
    if (amounts.balance !== null && amounts.balance !== undefined) {
      previousBalance = amounts.balance;
    }
  }

  return entries.flatMap((entry) => {
    const row = parsedByEntry.get(entry);
    return row ? [row] : [];
  });
}

function parseRateBps(description: string): number | null {
  const match = description.match(/(\d{1,3}(?:\.\d+)?)\s*(?:%|٪|percent|pct)/i);
  if (!match) {
    return null;
  }

  const percent = Number(match[1]);
  if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
    return null;
  }
  return Math.round(percent * 100);
}

function parseTermMonths(description: string): number | null {
  const years = description.match(/(\d+(?:\.\d+)?)\s*(?:years?|yrs?|y|سنوات|سنة|سنه)\b/i);
  if (years) {
    const months = Math.round(Number(years[1]) * 12);
    return months > 0 && months <= 600 ? months : null;
  }

  const months = description.match(/(\d+)\s*(?:months?|mos?|m|شهور|أشهر|اشهر|شهر)\b/i);
  if (months) {
    const value = Number(months[1]);
    return value > 0 && value <= 600 ? value : null;
  }

  return null;
}

function certificateId(description: string) {
  return description.match(/(?:purchase|interest|rollover|maturity|renewal|profit|return)-(\d{6,})/i)?.[1] ?? null;
}

function monthsBetween(from: string, to: string) {
  const [fromYear, fromMonth, fromDay] = from.split("-").map(Number);
  const [toYear, toMonth, toDay] = to.split("-").map(Number);
  let months = (toYear - fromYear) * 12 + (toMonth - fromMonth);
  if (toDay < fromDay) {
    months -= 1;
  }
  return Math.max(1, months);
}

function daysBetween(from: string, to: string) {
  const fromTime = Date.parse(`${from}T00:00:00Z`);
  const toTime = Date.parse(`${to}T00:00:00Z`);
  return Math.round((toTime - fromTime) / 86_400_000);
}

function median(values: Array<number>) {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

function toCertificates(rows: Array<ParsedStatementRow>, currency: StatementCurrency) {
  const certificates: Array<ParsedCertificate> = [];
  const groups = new Map<string, Array<ParsedStatementRow>>();

  for (const row of rows) {
    const id = certificateId(row.description);
    if (!id) {
      continue;
    }
    const group = groups.get(id) ?? [];
    group.push(row);
    groups.set(id, group);
  }

  for (const row of rows) {
    const rollover = ROLLOVER_RE.test(row.description);
    const amount = rollover ? row.credit : row.debit;
    if (amount === null || amount === undefined || amount < 1000) {
      continue;
    }
    if (INTEREST_RE.test(row.description)) {
      continue;
    }
    if (MATURITY_RE.test(row.description) && !rollover) {
      continue;
    }

    const strong = STRONG_CERT_RE.test(row.description);
    const deposit = DEPOSIT_RE.test(row.description);
    if (!strong && !deposit) {
      continue;
    }

    let rateBps = parseRateBps(row.description);
    let termMonths = parseTermMonths(row.description);
    let rateFromPrevious = false;
    if (!strong && (rateBps === null || rateBps === undefined) && (termMonths === null || termMonths === undefined)) {
      continue;
    }

    const id = certificateId(row.description);
    const group = id ? (groups.get(id) ?? []) : [];
    const endRow = group
      .filter(
        (candidate) =>
          candidate.date > row.date &&
          (ROLLOVER_RE.test(candidate.description) || MATURITY_RE.test(candidate.description)),
      )
      .sort((left, right) => left.date.localeCompare(right.date))[0];

    if (endRow && (rateBps === null || rateBps === undefined || termMonths === null || termMonths === undefined)) {
      const months = monthsBetween(row.date, endRow.date);
      const interest = group
        .filter(
          (candidate) =>
            candidate.date > row.date && candidate.date <= endRow.date && INTEREST_RE.test(candidate.description),
        )
        .reduce((total, candidate) => total + (candidate.credit ?? 0), 0);
      const earned = interest > 0 ? interest : Math.max(0, (endRow.credit ?? 0) - amount);
      const annualBps = earned > 0 ? (earned / amount) * (12 / months) * 10_000 : 0;

      if (termMonths === null || termMonths === undefined) {
        termMonths = months;
      }
      if ((rateBps === null || rateBps === undefined) && annualBps > 0 && annualBps <= 10_000) {
        rateBps = Math.round(annualBps);
      }
    }

    const interestRows = group
      .filter(
        (candidate) =>
          (rollover ? candidate.date <= row.date : candidate.date > row.date) &&
          INTEREST_RE.test(candidate.description) &&
          (candidate.credit ?? 0) > 0,
      )
      .sort((left, right) => left.date.localeCompare(right.date));
    const intervals = interestRows
      .slice(1)
      .map((candidate, index) => daysBetween(interestRows[index].date, candidate.date));
    const interval =
      intervals.length > 0
        ? median(intervals)
        : interestRows.length > 0
          ? daysBetween(rollover ? interestRows[0].date : row.date, rollover ? row.date : interestRows[0].date)
          : 0;
    const periodsPerYear =
      interestRows.length === 0
        ? 0
        : interval <= 45
          ? 12
          : interval <= 120
            ? 4
            : interval <= 220
              ? 2
              : interval <= 400
                ? 1
                : 0;
    let payout = PAYOUT_BY_PERIODS[periodsPerYear];
    if (endRow && interestRows.every((candidate) => candidate.date === endRow.date)) {
      payout = "at_maturity";
    }
    if (rollover && interestRows.length === 1 && interestRows[0].date === row.date) {
      payout = "annually";
    }

    if ((rateBps === null || rateBps === undefined) && interestRows.length > 0) {
      const interest = median(interestRows.map((candidate) => candidate.credit ?? 0));
      const annualBps = periodsPerYear > 0 && interest > 0 ? (interest / amount) * periodsPerYear * 10_000 : 0;

      if (annualBps > 0 && annualBps <= 10_000) {
        rateBps = Math.round(annualBps);
        rateFromPrevious = rollover;
      } else if (rollover && interestRows.length === 1 && interestRows[0].date === row.date) {
        // shortcut: a lone rollover-date interest payment is treated as annual; confirm with historical offers.
        const finalBps = ((interestRows[0].credit ?? 0) / amount) * 10_000;
        if (finalBps > 0 && finalBps <= 10_000) {
          rateBps = Math.round(finalBps);
          rateFromPrevious = true;
          payout = "annually";
        }
      }
    }

    const warnings: Array<string> = [];
    if (rateBps === null || rateBps === undefined) {
      warnings.push("Rate not found");
    } else if (rateFromPrevious) {
      warnings.push("Rate inferred from previous certificate");
    }
    if (termMonths === null || termMonths === undefined) {
      warnings.push("Term not found");
    }

    certificates.push({
      row,
      name: row.description.slice(0, 120),
      amount,
      currency,
      startedAt: row.valueDate ?? row.date,
      rateBps,
      termMonths,
      payout,
      warnings,
    });
  }

  return certificates;
}

export function parseStatement(text: string): ParsedStatement {
  const lines = text
    .replaceAll("\r", "")
    .split("\n")
    .map((line) => line.replaceAll("\u00a0", " "));
  const mergedLines = mergeContinuations(lines);
  const amountColumns = detectAmountColumns(mergedLines);
  const openingBalance = detectOpeningBalance(mergedLines);
  const dateOrder = detectDateOrder(mergedLines);
  const rows = parseRows(mergedLines, amountColumns, openingBalance, dateOrder);
  const currency = detectCurrency(mergedLines);
  const period =
    detectPeriod(mergedLines, dateOrder) ??
    (rows.length > 0
      ? {
          from: rows.reduce((min, row) => (row.date < min ? row.date : min), rows[0].date),
          to: rows.reduce((max, row) => (row.date > max ? row.date : max), rows[0].date),
        }
      : null);
  const bankHint =
    lines
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 3)
      .join(" | ")
      .slice(0, 180) || null;

  return {
    period,
    currency,
    bankHint,
    rows,
    certificates: toCertificates(rows, currency),
  };
}

export type ParsedPayoutCandidate = {
  row: ParsedStatementRow;
  kind: "interest" | "maturity";
  amount: number;
  date: string;
  description: string;
  certificateId: string | null;
};

export function parsePayoutCandidates(rows: Array<ParsedStatementRow>): Array<ParsedPayoutCandidate> {
  const candidates: Array<ParsedPayoutCandidate> = [];
  for (const row of rows) {
    if (row.credit === null || row.credit === undefined || row.credit <= 0) {
      continue;
    }
    if (ROLLOVER_RE.test(row.description)) {
      continue;
    }
    if (INTEREST_RE.test(row.description)) {
      candidates.push({
        row,
        kind: "interest",
        amount: row.credit,
        date: row.date,
        description: row.description,
        certificateId: certificateId(row.description),
      });
    } else if (MATURITY_RE.test(row.description)) {
      candidates.push({
        row,
        kind: "maturity",
        amount: row.credit,
        date: row.date,
        description: row.description,
        certificateId: certificateId(row.description),
      });
    }
  }
  return candidates;
}
