import type { CertMetricsInput, RateChange } from "@revenue-calc/finance";
import {
  addDaysKey,
  addMonthsKey,
  dateKey,
  interestForPeriod,
  nextBusinessDayKey,
  parseDateKey,
} from "@revenue-calc/finance";

export { addDaysKey, addMonthsKey, dateKey };

export const HISTORICAL_RATE_SOURCE = "Historical rate dataset";

type DateInput = Date | string;

type CertPayout = "monthly" | "quarterly" | "semiannually" | "annually" | "at_maturity" | "daily";

export type BreakSwitchCert = {
  id: string;
  name: string;
  amount: number;
  currency: string;
  bankId: string | null;
  rateBps: number;
  startedAt: DateInput;
  matureAt: DateInput;
  termMonths: number;
  payout?: CertPayout | null;
  rateChanges?: Array<RateChange>;
  redemptionRateBps?: number | null;
  redemptionQuotedAt?: DateInput | null;
};

export type BreakSwitchOffer = {
  id: string;
  bankId: string;
  product: string;
  currency: string;
  termMonths: number;
  payout?: CertPayout | null;
  rateType: string;
  rateBps: number;
  rateY1Bps?: number | null;
  rateY2Bps?: number | null;
  rateY3Bps?: number | null;
  minAmount?: number | null;
  notes?: string | null;
  source?: string | null;
  asOf?: DateInput | null;
};

export type RedemptionMethod = "rate_cut_pp" | "profit_cut_pct" | "recalc_rate" | "upfront_fee_pct";

export type PolicyConfidence = "quote" | "published" | "estimate";

export type RedemptionTier = {
  fromMonth: number;
  toMonth: number;
  valueBps: number;
};

export type RedemptionPolicy = {
  method: RedemptionMethod;
  lockMonths: number;
  tiers: Array<RedemptionTier>;
  fixedRateBps?: number;
  confidence: PolicyConfidence;
  source: string;
};

export type RedemptionPolicyRecord = {
  id: string;
  bankId: string;
  productPattern: string | null;
  currency: string | null;
  termMonths: number | null;
  payout: string | null;
  rateType: string | null;
  effectiveFrom: DateInput | null;
  effectiveTo: DateInput | null;
  lockMonths: number;
  method: RedemptionMethod;
  tiers: Array<RedemptionTier>;
  fixedRateBps: number | null;
  confidence: Exclude<PolicyConfidence, "quote">;
  source: string;
  sourceUrl?: string | null;
  asOf: DateInput;
  priority: number;
  notes?: string | null;
};

export type ImportStartDateRule = "purchase_date" | "next_business_day";

export type BreakResult = {
  allowed: boolean;
  lockedUntil: string | null;
  elapsedMonths: number;
  remainingMonths: number;
  paidInterest: number;
  retainedInterest: number;
  penalty: number;
  cashBack: number;
  effectiveRateBps: number | null;
  keepValue: number;
};

export type SwitchStatus = "switch" | "keep" | "locked" | "needs_quote" | "no_offer" | "matured";

export type SwitchTag = "switch" | "estimate" | "locked" | "quote_needed";

export type SwitchEvaluation = {
  cert: BreakSwitchCert;
  matchedOffer: BreakSwitchOffer | null;
  offer: BreakSwitchOffer | null;
  policy: RedemptionPolicy | null;
  status: SwitchStatus;
  elapsedMonths: number;
  remainingMonths: number;
  lockedUntil: string | null;
  paidInterest: number | null;
  retainedInterest: number | null;
  penalty: number | null;
  cashBack: number | null;
  effectiveRateBps: number | null;
  keepValue: number | null;
  switchValue: number | null;
  gain: number | null;
  breakEvenRateBps: number | null;
  newRateBps: number | null;
  cushionBps: number | null;
  qualified: boolean;
  recommended: boolean;
  estimated: boolean;
};

const HISTORICAL_PERIOD_RE =
  /Historical:\s*(\d{4}-\d{2}-\d{2})(?:\s+to\s+(\d{4}-\d{2}-\d{2}))?|Historical from\s*(\d{4}-\d{2}-\d{2})/i;

export function nextBusinessDay(value: string, holidays?: ReadonlySet<string>) {
  return nextBusinessDayKey(value, holidays);
}

export function effectiveImportStartDate(
  value: string,
  rule?: ImportStartDateRule | string | null,
  holidays?: ReadonlySet<string>,
) {
  return rule === "next_business_day" ? nextBusinessDay(value, holidays) : value;
}

export function fullMonthsBetween(from: DateInput, to: DateInput) {
  const start = parseDateKey(dateKey(from));
  const end = parseDateKey(dateKey(to));
  let months = (end.year - start.year) * 12 + (end.month - start.month);
  if (end.day < start.day) {
    months -= 1;
  }
  return Math.max(0, months);
}

function recalcPolicy(lockMonths: number, rateBps: number, confidence: PolicyConfidence, source: string) {
  return {
    method: "recalc_rate",
    lockMonths,
    tiers: [],
    fixedRateBps: rateBps,
    confidence,
    source,
  } satisfies RedemptionPolicy;
}

function parseHistoricalPeriod(offer: BreakSwitchOffer) {
  const match = offer.notes?.match(HISTORICAL_PERIOD_RE);
  if (!match) {
    return null;
  }
  const from = match[1] ?? match[3];
  if (!from) {
    return null;
  }
  return { from, to: match[2] ?? null };
}

function candidateScore(offer: BreakSwitchOffer, cert: BreakSwitchCert, startKey: string) {
  if (cert.payout && offer.payout && offer.payout !== cert.payout) {
    return null;
  }

  const historical = parseHistoricalPeriod(offer);
  const from = historical?.from ?? (offer.asOf ? dateKey(offer.asOf) : null);
  if (from && startKey < from) {
    return null;
  }
  if (historical?.to && startKey > historical.to) {
    return null;
  }

  return (historical ? 0 : 10) + (cert.payout && offer.payout === cert.payout ? 0 : 2);
}

export function findOfferForCert(rates: Array<BreakSwitchOffer>, cert: BreakSwitchCert) {
  const startKey = dateKey(cert.startedAt);
  let best: { offer: BreakSwitchOffer; score: number; from: string } | null = null;

  for (const rate of rates) {
    if (
      rate.bankId !== cert.bankId ||
      rate.currency !== cert.currency ||
      rate.termMonths !== cert.termMonths ||
      rate.rateBps !== cert.rateBps
    ) {
      continue;
    }

    const score = candidateScore(rate, cert, startKey);
    if (score === null || score === undefined) {
      continue;
    }
    const from = parseHistoricalPeriod(rate)?.from ?? (rate.asOf ? dateKey(rate.asOf) : "");

    if (!best || score < best.score || (score === best.score && from > best.from)) {
      best = { offer: rate, score, from };
    }
  }

  return best?.offer ?? null;
}

function regexMatches(pattern: string, value: string) {
  try {
    return new RegExp(pattern, "i").test(value);
  } catch {
    return false;
  }
}

function policyScore(
  policy: RedemptionPolicyRecord,
  cert: BreakSwitchCert,
  offer: BreakSwitchOffer | null,
  startKey: string,
) {
  if (policy.bankId !== cert.bankId) {
    return null;
  }
  if (policy.currency && policy.currency !== cert.currency) {
    return null;
  }
  if (policy.termMonths !== null && policy.termMonths !== undefined && policy.termMonths !== cert.termMonths) {
    return null;
  }
  if (policy.payout && policy.payout !== cert.payout) {
    return null;
  }
  if (policy.rateType && offer?.rateType !== policy.rateType) {
    return null;
  }

  if (policy.productPattern && !regexMatches(policy.productPattern, offer?.product ?? cert.name)) {
    return null;
  }

  const start = dateKey(startKey);
  if (policy.effectiveFrom && start < dateKey(policy.effectiveFrom)) {
    return null;
  }
  if (policy.effectiveTo && start > dateKey(policy.effectiveTo)) {
    return null;
  }

  let score = 0;
  if (policy.productPattern) {
    score += 100;
  }
  if (policy.rateType) {
    score += 20;
  }
  if (policy.termMonths !== null && policy.termMonths !== undefined) {
    score += 10;
  }
  if (policy.payout) {
    score += 10;
  }
  if (policy.currency) {
    score += 10;
  }
  if (policy.effectiveFrom || policy.effectiveTo) {
    score += 5;
  }
  return score;
}

export function findRedemptionPolicy(
  cert: BreakSwitchCert,
  offer: BreakSwitchOffer | null,
  policies: Array<RedemptionPolicyRecord>,
  startKey = dateKey(cert.startedAt),
) {
  let best: { policy: RedemptionPolicyRecord; score: number; asOf: string } | null = null;

  for (const policy of policies) {
    const score = policyScore(policy, cert, offer, startKey);
    if (score === null || score === undefined) {
      continue;
    }
    const asOf = dateKey(policy.asOf);

    if (
      !best ||
      score > best.score ||
      (score === best.score &&
        (policy.priority > best.policy.priority || (policy.priority === best.policy.priority && asOf > best.asOf)))
    ) {
      best = { policy, score, asOf };
    }
  }

  return best?.policy ?? null;
}

function toRedemptionPolicy(policy: RedemptionPolicyRecord): RedemptionPolicy {
  return {
    method: policy.method,
    lockMonths: policy.lockMonths,
    tiers: policy.tiers,
    fixedRateBps: policy.fixedRateBps ?? undefined,
    confidence: policy.confidence,
    source: policy.source,
  };
}

export function resolveRedemptionPolicy(
  cert: BreakSwitchCert,
  offer: BreakSwitchOffer | null,
  policies: Array<RedemptionPolicyRecord>,
  startKey = dateKey(cert.startedAt),
) {
  const base = findRedemptionPolicy(cert, offer, policies, startKey);

  if (cert.redemptionRateBps !== null && cert.redemptionRateBps !== undefined) {
    return recalcPolicy(base?.lockMonths ?? 6, cert.redemptionRateBps, "quote", "Redemption quote");
  }

  if (!base) {
    return null;
  }
  if (base.method === "recalc_rate" && (base.fixedRateBps === null || base.fixedRateBps === undefined)) {
    return null;
  }
  return toRedemptionPolicy(base);
}

function tierForMonth(tiers: Array<RedemptionTier>, month: number) {
  return tiers.find((tier) => month >= tier.fromMonth && month < tier.toMonth) ?? tiers.at(-1) ?? null;
}

function toMetricsCert(cert: BreakSwitchCert): CertMetricsInput {
  const startKey = dateKey(cert.startedAt);
  const matureKey = dateKey(cert.matureAt);
  return {
    id: cert.id,
    name: cert.name,
    amount: cert.amount,
    currency: cert.currency,
    rateBps: cert.rateBps,
    startedAt: new Date(`${startKey}T00:00:00`),
    matureAt: new Date(`${matureKey}T00:00:00`),
    termMonths: cert.termMonths,
    payout: cert.payout,
    rateChanges: cert.rateChanges,
  };
}

function accruedForMonths(cert: BreakSwitchCert, months: number, fromMonths = 0) {
  if (months <= 0) {
    return 0;
  }
  const startKey = addMonthsKey(dateKey(cert.startedAt), fromMonths);
  const endKey = addMonthsKey(startKey, months);
  const metrics = toMetricsCert(cert);
  return interestForPeriod(metrics, new Date(`${startKey}T00:00:00`), new Date(`${endKey}T00:00:00`), months);
}

function computeBreak(
  cert: BreakSwitchCert,
  policy: RedemptionPolicy,
  startKey: string,
  elapsedMonths: number,
  remainingMonths: number,
): BreakResult {
  const lockedUntil = policy.lockMonths > 0 ? addMonthsKey(startKey, policy.lockMonths) : null;
  const atMaturity = cert.payout === "at_maturity";
  const years = elapsedMonths / 12;
  const keepValue = cert.amount + accruedForMonths(cert, remainingMonths, elapsedMonths);
  const elapsedInterest = accruedForMonths(cert, elapsedMonths);

  if (elapsedMonths < policy.lockMonths) {
    return {
      allowed: false,
      lockedUntil,
      elapsedMonths,
      remainingMonths,
      paidInterest: 0,
      retainedInterest: 0,
      penalty: 0,
      cashBack: 0,
      effectiveRateBps: null,
      keepValue,
    };
  }

  if (policy.method === "upfront_fee_pct") {
    const feeBps = tierForMonth(policy.tiers, elapsedMonths)?.valueBps ?? 0;
    const fee = (cert.amount * feeBps) / 10_000;
    return {
      allowed: true,
      lockedUntil,
      elapsedMonths,
      remainingMonths,
      paidInterest: 0,
      retainedInterest: 0,
      penalty: fee,
      cashBack: cert.amount - fee,
      effectiveRateBps: null,
      keepValue: cert.amount,
    };
  }

  const paidInterest = atMaturity ? 0 : elapsedInterest;
  let retainedInterest = 0;

  if (policy.method === "recalc_rate") {
    const rate = (policy.fixedRateBps ?? 0) / 10_000;
    retainedInterest = cert.amount * rate * years;
  } else if (policy.method === "rate_cut_pp") {
    const cut = (tierForMonth(policy.tiers, elapsedMonths)?.valueBps ?? 0) / 10_000;
    retainedInterest = elapsedInterest - cert.amount * cut * years;
  } else if (policy.method === "profit_cut_pct") {
    const cut = (tierForMonth(policy.tiers, elapsedMonths)?.valueBps ?? 0) / 10_000;
    retainedInterest = elapsedInterest * (1 - cut);
  }
  retainedInterest = Math.min(elapsedInterest, Math.max(0, retainedInterest));

  const cashBack = cert.amount + retainedInterest - paidInterest;
  const penalty = Math.max(0, paidInterest - retainedInterest);
  const effectiveRateBps = years > 0 ? Math.round((retainedInterest / cert.amount / years) * 10_000) : null;

  return {
    allowed: true,
    lockedUntil,
    elapsedMonths,
    remainingMonths,
    paidInterest,
    retainedInterest,
    penalty,
    cashBack,
    effectiveRateBps,
    keepValue,
  };
}

function offerRateForMonth(offer: BreakSwitchOffer, month: number) {
  if (
    offer.rateY1Bps !== null &&
    offer.rateY1Bps !== undefined &&
    offer.rateY2Bps !== null &&
    offer.rateY2Bps !== undefined &&
    offer.rateY3Bps !== null &&
    offer.rateY3Bps !== undefined
  ) {
    if (month < 12) {
      return offer.rateY1Bps;
    }
    if (month < 24) {
      return offer.rateY2Bps;
    }
    return offer.rateY3Bps;
  }
  return offer.rateBps;
}

function effectiveOfferRateBps(offer: BreakSwitchOffer, remainingMonths: number) {
  if (remainingMonths <= 0) {
    return offer.rateBps;
  }
  let total = 0;
  for (let month = 0; month < remainingMonths; month += 1) {
    total += offerRateForMonth(offer, month);
  }
  return Math.round(total / remainingMonths);
}

function switchValueFor(cashBack: number, offer: BreakSwitchOffer, remainingMonths: number) {
  let interest = 0;
  for (let month = 0; month < remainingMonths; month += 1) {
    interest += (cashBack * offerRateForMonth(offer, month)) / 10_000 / 12;
  }
  return cashBack + interest;
}

function emptyEvaluation(
  cert: BreakSwitchCert,
  matchedOffer: BreakSwitchOffer | null,
  policy: RedemptionPolicy | null,
  status: SwitchStatus,
  elapsedMonths: number,
  remainingMonths: number,
): SwitchEvaluation {
  return {
    cert,
    matchedOffer,
    offer: null,
    policy,
    status,
    elapsedMonths,
    remainingMonths,
    lockedUntil: null,
    paidInterest: null,
    retainedInterest: null,
    penalty: null,
    cashBack: null,
    effectiveRateBps: null,
    keepValue: null,
    switchValue: null,
    gain: null,
    breakEvenRateBps: null,
    newRateBps: null,
    cushionBps: null,
    qualified: false,
    recommended: false,
    estimated: policy?.confidence === "estimate",
  };
}

export function getSwitchTag(evaluation: SwitchEvaluation): SwitchTag | null {
  if (evaluation.recommended) {
    return "switch";
  }
  if (evaluation.qualified && evaluation.estimated) {
    return "estimate";
  }
  if (evaluation.status === "locked") {
    return "locked";
  }
  if (evaluation.status === "needs_quote") {
    return "quote_needed";
  }
  return null;
}

export function evaluateCertSwitch(
  cert: BreakSwitchCert,
  allRates: Array<BreakSwitchOffer>,
  currentOffers: Array<BreakSwitchOffer>,
  policies: Array<RedemptionPolicyRecord>,
  asOf: DateInput = new Date(),
): SwitchEvaluation {
  const matchedOffer = findOfferForCert(allRates, cert);
  const startKey = dateKey(cert.startedAt);
  const policy = resolveRedemptionPolicy(cert, matchedOffer, policies, startKey);
  const asOfKey = dateKey(asOf);
  const elapsedMonths = fullMonthsBetween(startKey, asOfKey);
  const remainingMonths = cert.termMonths - elapsedMonths;

  if (remainingMonths <= 0) {
    return emptyEvaluation(cert, matchedOffer, policy, "matured", elapsedMonths, remainingMonths);
  }

  if (!policy) {
    return emptyEvaluation(cert, matchedOffer, null, "needs_quote", elapsedMonths, remainingMonths);
  }

  const result = computeBreak(cert, policy, startKey, elapsedMonths, remainingMonths);
  const base = emptyEvaluation(cert, matchedOffer, policy, "keep", elapsedMonths, remainingMonths);
  const enriched: SwitchEvaluation = {
    ...base,
    lockedUntil: result.lockedUntil,
    paidInterest: result.paidInterest,
    retainedInterest: result.retainedInterest,
    penalty: result.penalty,
    cashBack: result.cashBack,
    effectiveRateBps: result.effectiveRateBps,
    keepValue: result.keepValue,
  };

  if (!result.allowed) {
    return { ...base, status: "locked", lockedUntil: result.lockedUntil };
  }

  if (remainingMonths <= 0) {
    return { ...enriched, status: "matured" };
  }

  const candidates = currentOffers.filter(
    (offer) =>
      offer.currency === cert.currency &&
      (offer.minAmount === null || offer.minAmount === undefined || offer.minAmount <= result.cashBack) &&
      offer.termMonths >= remainingMonths,
  );
  if (candidates.length === 0) {
    return { ...enriched, status: "no_offer" };
  }

  let bestOffer: BreakSwitchOffer | null = null;
  let bestSwitchValue = -Infinity;
  for (const offer of candidates) {
    const switchValue = switchValueFor(result.cashBack, offer, remainingMonths);
    if (switchValue > bestSwitchValue) {
      bestSwitchValue = switchValue;
      bestOffer = offer;
    }
  }
  if (!bestOffer) {
    return { ...enriched, status: "no_offer" };
  }

  const remainingYears = remainingMonths / 12;
  const breakEvenRateBps =
    result.cashBack > 0 ? Math.round(((result.keepValue / result.cashBack - 1) / remainingYears) * 10_000) : null;
  const newRateBps = effectiveOfferRateBps(bestOffer, remainingMonths);
  const gain = bestSwitchValue - result.keepValue;
  const cushionBps = bestOffer.rateType === "variable" ? 100 : 50;
  const minGain = Math.max(500, cert.amount * 0.0025);
  const qualified =
    breakEvenRateBps !== null &&
    breakEvenRateBps !== undefined &&
    gain >= minGain &&
    newRateBps >= breakEvenRateBps + cushionBps;
  const recommended = qualified && policy.confidence !== "estimate";

  return {
    ...enriched,
    offer: bestOffer,
    status: recommended ? "switch" : "keep",
    switchValue: bestSwitchValue,
    gain,
    breakEvenRateBps,
    newRateBps,
    cushionBps,
    qualified,
    recommended,
  };
}

export function impliedRedemptionRateBps(input: {
  amount: number;
  rateBps: number;
  startedAt: DateInput;
  asOf: DateInput;
  payout?: CertPayout | null;
  rateChanges?: Array<RateChange>;
  redemptionAmount?: number | null;
  penalty?: number | null;
}) {
  const months = fullMonthsBetween(input.startedAt, input.asOf);
  if (months <= 0 || input.amount <= 0) {
    return null;
  }

  const years = months / 12;
  const startKey = dateKey(input.startedAt);
  const start = new Date(`${startKey}T00:00:00`);
  const end = new Date(`${addMonthsKey(startKey, months)}T00:00:00`);
  const paid =
    input.payout === "at_maturity"
      ? 0
      : interestForPeriod(
          {
            name: "",
            amount: input.amount,
            currency: "EGP",
            rateBps: input.rateBps,
            startedAt: start,
            matureAt: new Date(`${addMonthsKey(startKey, Math.max(months, 1))}T00:00:00`),
            termMonths: Math.max(months, 1),
            payout: input.payout,
            rateChanges: input.rateChanges,
          },
          start,
          end,
          months,
        );
  const penalty =
    input.penalty !== null && input.penalty !== undefined
      ? input.penalty
      : input.redemptionAmount !== null && input.redemptionAmount !== undefined
        ? input.amount - input.redemptionAmount
        : null;
  if (penalty === null || penalty === undefined || !Number.isFinite(penalty)) {
    return null;
  }

  const retained = paid - penalty;
  const rateBps = Math.round((retained / input.amount / years) * 10_000);
  if (!Number.isFinite(rateBps) || rateBps < 0 || rateBps > 10_000) {
    return null;
  }
  return rateBps;
}

export function quoteDerivationNote(cert: BreakSwitchCert, asOf: DateInput) {
  const months = fullMonthsBetween(cert.startedAt, asOf);
  if (months <= 0) {
    return null;
  }
  return {
    months,
    paidInterest: cert.payout === "at_maturity" ? 0 : accruedForMonths(cert, months),
  };
}
