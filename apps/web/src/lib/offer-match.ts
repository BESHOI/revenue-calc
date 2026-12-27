export type MatchableRate = {
  id: string;
  bankId: string;
  currency: string;
  termMonths: number;
  rateBps: number;
};

export type MatchableCert = {
  bankId: string | null;
  currency: string;
  termMonths: number;
  rateBps: number;
};

export function findMatchingRate<T extends MatchableRate>(rates: Array<T>, cert: MatchableCert) {
  const candidates = rates.filter(
    (rate) => rate.bankId === cert.bankId && rate.currency === cert.currency && rate.rateBps === cert.rateBps,
  );
  if (candidates.length === 0) {
    return undefined;
  }

  const sameTerm = candidates.find((rate) => rate.termMonths === cert.termMonths);
  if (sameTerm) {
    return sameTerm;
  }

  return candidates.length === 1 ? candidates[0] : undefined;
}
