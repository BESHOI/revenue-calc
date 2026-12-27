export type HistoricalOffer = {
  bank: string;
  currency: string;
  termMonths: number | null;
  rateBps: number | null;
  from: string | null;
  to: string | null;
};

function monthsBefore(date: string, months: number) {
  const [year, month, day] = date.split("-").map(Number);
  const targetMonth = month - 1 - months;
  const lastDay = new Date(Date.UTC(year, targetMonth + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, targetMonth, Math.min(day, lastDay))).toISOString().slice(0, 10);
}

export function findHistoricalTerm(
  rows: Array<HistoricalOffer>,
  bankId: string,
  currency: string,
  rateBps: number,
  startedAt: string,
  rollover = false,
) {
  const terms = new Set<number>();

  for (const row of rows) {
    if (
      row.bank !== bankId ||
      row.currency !== currency ||
      typeof row.termMonths !== "number" ||
      typeof row.rateBps !== "number" ||
      Math.abs(row.rateBps - rateBps) > 25
    ) {
      continue;
    }

    const offerDate = rollover ? monthsBefore(startedAt, row.termMonths) : startedAt;
    if (
      (row.from !== null && row.from !== undefined && offerDate < row.from) ||
      (row.to !== null && row.to !== undefined && offerDate > row.to)
    ) {
      continue;
    }

    terms.add(row.termMonths);
  }

  return terms.size === 1 ? [...terms][0] : null;
}
