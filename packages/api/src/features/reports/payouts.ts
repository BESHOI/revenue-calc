import type { CertSelect } from "@revenue-calc/db/schema/certs";
import type { CertMetricsInput, RateChange } from "@revenue-calc/finance";
import { scheduledPayouts, startOfDay } from "@revenue-calc/finance";

export type PayoutReportRow = {
  date: Date;
  kind: "interest" | "maturity";
  amountPiastres: number;
  rateBps: number;
  cert: CertSelect;
};

function withRule(
  cert: CertSelect,
  payoutDateRule: string | null | undefined,
  rateChanges: Array<RateChange>,
): CertMetricsInput {
  return {
    ...cert,
    payout: cert.payout,
    payoutDateRule: payoutDateRule === "next_business_day" ? "next_business_day" : "calendar_day",
    rateChanges,
  };
}

export function buildPayoutReportRows(
  certs: Array<CertSelect>,
  from: Date,
  toInclusive: Date,
  payoutDateRules?: Map<string, string | null>,
  holidays?: ReadonlySet<string>,
  changesByCert?: Map<string, Array<RateChange>>,
): Array<PayoutReportRow> {
  const toExclusive = new Date(toInclusive.getFullYear(), toInclusive.getMonth(), toInclusive.getDate() + 1);
  const rows: Array<PayoutReportRow> = [];

  for (const cert of certs) {
    const rateChanges = changesByCert?.get(cert.id) ?? [];
    const payoutDateRule = cert.bankId ? payoutDateRules?.get(cert.bankId) : null;
    const input = withRule(cert, payoutDateRule, rateChanges);
    for (const payout of scheduledPayouts(input, from, toExclusive, holidays)) {
      rows.push({
        date: startOfDay(payout.date),
        kind: payout.kind,
        amountPiastres: payout.amountPiastres,
        rateBps: payout.rateBps,
        cert,
      });
    }
  }

  return rows.sort((left, right) => left.date.getTime() - right.date.getTime());
}
