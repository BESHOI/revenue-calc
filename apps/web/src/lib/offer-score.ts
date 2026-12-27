export type ScoredOffer = {
  id: string;
  termMonths: number;
  rateBps: number;
  rateY1Bps?: number | null;
  rateY2Bps?: number | null;
  rateY3Bps?: number | null;
};

export function annualizedRateBps(offer: ScoredOffer) {
  const tiers = [offer.rateY1Bps, offer.rateY2Bps, offer.rateY3Bps];
  if (tiers.every((rate): rate is number => rate !== null && rate !== undefined)) {
    return Math.round(tiers.reduce((total, rate) => total + rate, 0) / tiers.length);
  }

  return offer.rateBps;
}

export function realRateBps(annualizedBps: number, inflationBps: number | null) {
  if (inflationBps === null || inflationBps === undefined || inflationBps <= 0) {
    return annualizedBps;
  }
  return Math.round(((1 + annualizedBps / 10_000) / (1 + inflationBps / 10_000) - 1) * 10_000);
}

export function offerScoreBps(offer: ScoredOffer, inflationBps: number | null) {
  return realRateBps(annualizedRateBps(offer), inflationBps);
}

export function compareOffers(left: ScoredOffer, right: ScoredOffer, inflationBps: number | null) {
  return (
    offerScoreBps(right, inflationBps) - offerScoreBps(left, inflationBps) ||
    left.termMonths - right.termMonths ||
    right.rateBps - left.rateBps ||
    left.id.localeCompare(right.id)
  );
}

export function bestOffer<T extends ScoredOffer>(offers: Array<T>, inflationBps: number | null) {
  return offers.reduce<T | null>(
    (best, offer) =>
      best === null || best === undefined || compareOffers(offer, best, inflationBps) < 0 ? offer : best,
    null,
  );
}

type TypedOffer = ScoredOffer & { rateType: string };

export function bestFixedOffer<T extends TypedOffer>(offers: Array<T>, inflationBps: number | null) {
  return bestOffer(
    offers.filter((offer) => offer.rateType !== "variable"),
    inflationBps,
  );
}

export function bestVariableOffer<T extends TypedOffer>(offers: Array<T>, inflationBps: number | null) {
  return bestOffer(
    offers.filter((offer) => offer.rateType === "variable"),
    inflationBps,
  );
}
