import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";
import { and, inArray, notInArray, sql } from "drizzle-orm";
import { z } from "zod";

dotenv.config({ path: fileURLToPath(new URL("../../../apps/server/.env", import.meta.url)) });

const { db } = await import("./index");
const { HISTORICAL_RATE_SOURCE } = await import("./constants");
const { banks } = await import("./schema/banks");
const { bankHolidays } = await import("./schema/bank-holidays");
const { certRates } = await import("./schema/cert-rates");
const { redemptionPolicies } = await import("./schema/redemption-policies");

const currencySchema = z.enum(["EGP", "USD", "EUR", "GBP", "AED", "SAR", "QAR"]);
const rateTypeSchema = z.enum(["fixed", "variable", "tiered"]);
const payoutValues = ["monthly", "quarterly", "semiannually", "annually", "at_maturity", "daily"] as const;
const payoutSchema = z.enum(payoutValues);
type Payout = z.infer<typeof payoutSchema>;

function isPayout(value: string | null | undefined): value is Payout {
  return value !== null && value !== undefined && payoutValues.some((payout) => payout === value);
}

const bankRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  shortName: z.string(),
  foundedYear: z.number().nullable().optional(),
  active: z.boolean(),
  importStartDateRule: z.enum(["purchase_date", "next_business_day"]).optional(),
  payoutDateRule: z.enum(["calendar_day", "next_business_day"]).optional(),
});

const offerRowSchema = z.object({
  bank: z.string(),
  product: z.string(),
  currency: currencySchema,
  termMonths: z.number(),
  payout: z.string(),
  rateType: rateTypeSchema,
  rateBps: z.number(),
  rateY1Bps: z.number().nullable().optional(),
  rateY2Bps: z.number().nullable().optional(),
  rateY3Bps: z.number().nullable().optional(),
  minAmount: z.number().optional(),
  notes: z.string().nullable().optional(),
  source: z.string().optional(),
  sourceUrl: z.string().optional(),
  asOf: z.string(),
});

const historyRowSchema = z.object({
  bank: z.string(),
  product: z.string(),
  currency: currencySchema,
  termMonths: z.number().nullable(),
  payout: z.string().nullable(),
  rateType: rateTypeSchema,
  rateBps: z.number().nullable(),
  rateY1Bps: z.number().nullable().optional(),
  rateY2Bps: z.number().nullable().optional(),
  rateY3Bps: z.number().nullable().optional(),
  from: z
    .string()
    .nullable()
    .transform((value) => value ?? ""),
  to: z.string().nullable().optional(),
  note: z.string().nullable().optional(),
  sourceUrl: z.string().nullable().optional(),
});

const policyRowSchema = z.object({
  id: z.string(),
  bankId: z.string(),
  productPattern: z.string().nullable().optional(),
  currency: currencySchema.nullable().optional(),
  termMonths: z.number().nullable().optional(),
  payout: z.string().nullable().optional(),
  rateType: rateTypeSchema.nullable().optional(),
  effectiveFrom: z.string().nullable().optional(),
  effectiveTo: z.string().nullable().optional(),
  lockMonths: z.number().optional(),
  method: z.enum(["rate_cut_pp", "profit_cut_pct", "recalc_rate", "upfront_fee_pct"]),
  valuesBps: z.array(z.number()).optional(),
  tiers: z
    .array(
      z.object({
        fromMonth: z.number(),
        toMonth: z.number(),
        valueBps: z.number(),
      }),
    )
    .optional(),
  fixedRateBps: z.number().nullable().optional(),
  confidence: z.enum(["published", "estimate"]),
  source: z.string(),
  sourceUrl: z.string().nullable().optional(),
  asOf: z.string(),
  priority: z.number().optional(),
  notes: z.string().nullable().optional(),
});

const holidayRowSchema = z.object({
  date: z.string(),
  name: z.string(),
  sourceUrl: z.string().nullable().optional(),
});

function readJson<T>(path: URL, schema: z.ZodType<T>): T {
  const value: unknown = JSON.parse(readFileSync(path, "utf8"));
  return schema.parse(value);
}

const bankFile = readJson(
  new URL("../../../data/banks.json", import.meta.url),
  z.object({ banks: z.array(bankRowSchema) }),
);

const offerFiles = ["certificates-current.json", "certificates-manual.json"].map((file) =>
  readJson(new URL(`../../../data/${file}`, import.meta.url), z.object({ offers: z.array(offerRowSchema) })),
);

const historyRows = ["history-nbe-bm.json", "history-other-banks.json"].flatMap(
  (file) =>
    readJson(new URL(`../../../data/${file}`, import.meta.url), z.object({ rows: z.array(historyRowSchema) })).rows,
);

const policyFile = readJson(
  new URL("../../../data/redemption-policies.json", import.meta.url),
  z.object({ policies: z.array(policyRowSchema) }),
);

const governmentBanks = new Set([
  "nbe",
  "banque-misr",
  "housing-development",
  "banque-du-caire",
  "agricultural-bank",
  "arab-land",
  "industrial-development",
  "export-development",
  "united-bank",
  "nib",
  "nasser",
]);

const bankAliases: Record<string, string> = {
  ALEXBANK: "alexbank",
  "Abu Dhabi Islamic Bank Egypt": "adib",
};

const CURRENCIES = new Set(["EGP", "USD", "EUR", "GBP", "AED", "SAR", "QAR"]);

const bankRows = bankFile.banks.map((bank) => ({
  id: bank.id,
  name: bank.name,
  shortName: bank.shortName,
  foundedYear: bank.foundedYear ?? null,
  type: governmentBanks.has(bank.id) ? ("government" as const) : ("private" as const),
  active: bank.active,
  importStartDateRule: bank.importStartDateRule ?? ("purchase_date" as const),
  payoutDateRule: bank.payoutDateRule ?? ("calendar_day" as const),
}));

await db
  .insert(banks)
  .values(bankRows)
  .onConflictDoUpdate({
    target: banks.id,
    set: {
      name: sql`excluded.name`,
      shortName: sql`excluded.short_name`,
      foundedYear: sql`excluded.founded_year`,
      type: sql`excluded."bankType"`,
      active: sql`excluded.active`,
      importStartDateRule: sql`excluded.import_start_date_rule`,
      payoutDateRule: sql`excluded.payout_date_rule`,
    },
  });

const holidayFile = readJson(
  new URL("../../../data/bank-holidays.json", import.meta.url),
  z.object({ holidays: z.array(holidayRowSchema) }),
);
const holidayRows = holidayFile.holidays
  .filter((holiday) => /^\d{4}-\d{2}-\d{2}$/.test(holiday.date))
  .map((holiday) => ({
    id: `holiday-${holiday.date}`,
    date: holiday.date,
    name: holiday.name,
    sourceUrl: holiday.sourceUrl ?? null,
  }));

await db.transaction(async (tx) => {
  if (holidayRows.length === 0) {
    await tx.delete(bankHolidays);
    return;
  }
  await tx.delete(bankHolidays).where(
    notInArray(
      bankHolidays.date,
      holidayRows.map((holiday) => holiday.date),
    ),
  );
  await tx
    .insert(bankHolidays)
    .values(holidayRows)
    .onConflictDoUpdate({
      target: bankHolidays.date,
      set: {
        name: sql`excluded.name`,
        sourceUrl: sql`excluded.source_url`,
        updatedAt: sql`now()`,
      },
    });
});

const bankIdByName = new Map(bankFile.banks.map((bank) => [bank.name, bank.id]));
const bankIdSet = new Set(bankFile.banks.map((bank) => bank.id));
const rateRows = new Map<string, typeof certRates.$inferInsert>();
const seededBankIds = new Set<string>();
const seenRateKeys = new Set<string>();
const seenHistoryKeys = new Set<string>();

const rateKey = (row: {
  bankId: string;
  currency: string;
  termMonths: number;
  payout?: string | null;
  rateType: string;
  rateBps: number;
  rateY1Bps?: number | null;
  rateY2Bps?: number | null;
  rateY3Bps?: number | null;
}) =>
  [
    row.bankId,
    row.currency,
    row.termMonths,
    row.payout ?? "",
    row.rateType,
    row.rateBps,
    row.rateY1Bps ?? "",
    row.rateY2Bps ?? "",
    row.rateY3Bps ?? "",
  ].join("|");

for (const offer of offerFiles.flatMap((file) => file.offers)) {
  const bankId = bankAliases[offer.bank] ?? bankIdByName.get(offer.bank);
  if (!bankId) {
    console.warn(`Skipping offer for unknown bank: ${offer.bank}`);
    continue;
  }

  const id = `rate-${createHash("sha1")
    .update([bankId, offer.product, offer.currency, offer.termMonths, offer.payout, offer.asOf].join("|"))
    .digest("hex")
    .slice(0, 12)}`;

  seededBankIds.add(bankId);
  rateRows.set(id, {
    id,
    bankId,
    product: offer.product,
    currency: offer.currency,
    termMonths: offer.termMonths,
    payout: isPayout(offer.payout) ? offer.payout : null,
    rateType: offer.rateType,
    rateBps: offer.rateBps,
    rateY1Bps: offer.rateY1Bps ?? null,
    rateY2Bps: offer.rateY2Bps ?? null,
    rateY3Bps: offer.rateY3Bps ?? null,
    minAmount: offer.minAmount ?? null,
    notes: offer.notes ?? null,
    source: offer.source ?? null,
    sourceUrl: offer.sourceUrl ?? null,
    asOf: new Date(`${offer.asOf}T00:00:00.000Z`),
  });
  seenRateKeys.add(
    rateKey({
      bankId,
      currency: offer.currency,
      termMonths: offer.termMonths,
      payout: offer.payout,
      rateType: offer.rateType,
      rateBps: offer.rateBps,
      rateY1Bps: offer.rateY1Bps,
      rateY2Bps: offer.rateY2Bps,
      rateY3Bps: offer.rateY3Bps,
    }),
  );
}

let historySeen = false;

for (const row of historyRows) {
  const termMonths = row.termMonths;
  const rateBps = row.rateBps ?? row.rateY1Bps;
  if (typeof termMonths !== "number" || typeof rateBps !== "number" || !row.from) {
    continue;
  }

  const bankId = bankIdSet.has(row.bank) ? row.bank : (bankAliases[row.bank] ?? bankIdByName.get(row.bank));
  if (!bankId) {
    console.warn(`Skipping historical rate for unknown bank: ${row.bank}`);
    continue;
  }
  historySeen = true;

  const offerKey = rateKey({ ...row, termMonths, bankId, rateBps });
  if (seenRateKeys.has(offerKey)) {
    continue;
  }
  const key = [offerKey, row.product, row.from].join("|");
  if (seenHistoryKeys.has(key)) {
    continue;
  }
  seenHistoryKeys.add(key);

  const id = `rate-${createHash("sha1")
    .update([bankId, row.product, row.currency, termMonths, row.payout, row.from, rateBps].join("|"))
    .digest("hex")
    .slice(0, 12)}`;

  seededBankIds.add(bankId);
  rateRows.set(id, {
    id,
    bankId,
    product: row.product,
    currency: row.currency,
    termMonths,
    payout: isPayout(row.payout) ? row.payout : null,
    rateType: row.rateType,
    rateBps,
    rateY1Bps: row.rateY1Bps ?? null,
    rateY2Bps: row.rateY2Bps ?? null,
    rateY3Bps: row.rateY3Bps ?? null,
    minAmount: null,
    notes: [row.note, row.to ? `Historical: ${row.from} to ${row.to}` : `Historical from ${row.from}`]
      .filter(Boolean)
      .join("; "),
    source: HISTORICAL_RATE_SOURCE,
    sourceUrl: row.sourceUrl ?? null,
    asOf: new Date(`${row.from}T00:00:00.000Z`),
  });
}

if (!historySeen) {
  throw new Error("No usable historical rates; refusing to delete existing historical rates.");
}

if (rateRows.size > 0) {
  const rateIds = [...rateRows.keys()];
  await db.transaction(async (tx) => {
    await tx
      .delete(certRates)
      .where(and(inArray(certRates.bankId, [...seededBankIds]), notInArray(certRates.id, rateIds)));
    await tx
      .insert(certRates)
      .values([...rateRows.values()])
      .onConflictDoUpdate({
        target: certRates.id,
        set: {
          bankId: sql`excluded.bank_id`,
          product: sql`excluded.product`,
          currency: sql`excluded.currency`,
          termMonths: sql`excluded.term_months`,
          payout: sql`excluded.payout`,
          rateType: sql`excluded.rate_type`,
          rateBps: sql`excluded.rate_bps`,
          rateY1Bps: sql`excluded.rate_y1_bps`,
          rateY2Bps: sql`excluded.rate_y2_bps`,
          rateY3Bps: sql`excluded.rate_y3_bps`,
          minAmount: sql`excluded.min_amount`,
          notes: sql`excluded.notes`,
          source: sql`excluded.source`,
          sourceUrl: sql`excluded.source_url`,
          asOf: sql`excluded.as_of`,
        },
      });
  });
}

const allowedMethods = new Set(["rate_cut_pp", "profit_cut_pct", "recalc_rate", "upfront_fee_pct"]);
const policyRows = new Map<string, typeof redemptionPolicies.$inferInsert>();

for (const policy of policyFile.policies) {
  if (!bankIdSet.has(policy.bankId) || !allowedMethods.has(policy.method)) {
    console.warn(`Skipping redemption policy for unknown bank/method: ${policy.id}`);
    continue;
  }

  const tiers =
    policy.tiers ??
    (policy.valuesBps ?? []).map((valueBps, index) => ({
      fromMonth: index * 12,
      toMonth: (index + 1) * 12,
      valueBps,
    }));

  policyRows.set(policy.id, {
    id: policy.id,
    bankId: policy.bankId,
    productPattern: policy.productPattern ?? null,
    currency: policy.currency && CURRENCIES.has(policy.currency) ? policy.currency : null,
    termMonths: policy.termMonths ?? null,
    payout: isPayout(policy.payout) ? policy.payout : null,
    rateType: policy.rateType ?? null,
    effectiveFrom: policy.effectiveFrom ? new Date(`${policy.effectiveFrom}T00:00:00.000Z`) : null,
    effectiveTo: policy.effectiveTo ? new Date(`${policy.effectiveTo}T00:00:00.000Z`) : null,
    lockMonths: policy.lockMonths ?? 6,
    method: policy.method,
    tiers,
    fixedRateBps: policy.fixedRateBps ?? null,
    confidence: policy.confidence,
    source: policy.source,
    sourceUrl: policy.sourceUrl ?? null,
    asOf: new Date(`${policy.asOf}T00:00:00.000Z`),
    priority: policy.priority ?? 0,
    notes: policy.notes ?? null,
  });
}

if (policyRows.size > 0) {
  const policyIds = [...policyRows.keys()];
  await db.transaction(async (tx) => {
    await tx.delete(redemptionPolicies).where(notInArray(redemptionPolicies.id, policyIds));
    await tx
      .insert(redemptionPolicies)
      .values([...policyRows.values()])
      .onConflictDoUpdate({
        target: redemptionPolicies.id,
        set: {
          bankId: sql`excluded.bank_id`,
          productPattern: sql`excluded.product_pattern`,
          currency: sql`excluded.currency`,
          termMonths: sql`excluded.term_months`,
          payout: sql`excluded.payout`,
          rateType: sql`excluded.rate_type`,
          effectiveFrom: sql`excluded.effective_from`,
          effectiveTo: sql`excluded.effective_to`,
          lockMonths: sql`excluded.lock_months`,
          method: sql`excluded.method`,
          tiers: sql`excluded.tiers`,
          fixedRateBps: sql`excluded.fixed_rate_bps`,
          confidence: sql`excluded.confidence`,
          source: sql`excluded.source`,
          sourceUrl: sql`excluded.source_url`,
          asOf: sql`excluded.as_of`,
          priority: sql`excluded.priority`,
          notes: sql`excluded.notes`,
        },
      });
  });
}

console.log(
  `Seeded ${bankRows.length} banks, ${rateRows.size} certificate rates, ${policyRows.size} redemption policies, and ${holidayRows.length} bank holidays.`,
);
