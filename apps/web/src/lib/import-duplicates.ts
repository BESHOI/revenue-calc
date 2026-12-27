type CertLike = {
  name: string;
  amount: number;
  currency: string;
  startedAt: Date | string;
};

export type DuplicateKind = "exact" | "possible";

const isoDate = (value: Date | string) =>
  typeof value === "string" ? value.slice(0, 10) : value.toISOString().slice(0, 10);

const amountKey = (cert: CertLike) => `${cert.amount}|${cert.currency}|${isoDate(cert.startedAt)}`;
const exactKey = (cert: CertLike) => `${cert.name.trim().toLowerCase()}|${amountKey(cert)}`;

export function duplicateKind(cert: CertLike, existing: Array<CertLike>): DuplicateKind | null {
  const amount = amountKey(cert);
  const exact = `${cert.name.trim().toLowerCase()}|${amount}`;
  let possible = false;

  for (const item of existing) {
    if (exactKey(item) === exact) {
      return "exact";
    }
    if (amountKey(item) === amount) {
      possible = true;
    }
  }

  return possible ? "possible" : null;
}
