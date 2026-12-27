import { integer, jsonb, pgEnum, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { createSelectSchema } from "drizzle-zod";
import { z } from "zod";

import { banks } from "./banks";
import { rateTypeEnum } from "./cert-rates";
import { currencyEnum, payoutEnum } from "./certs";

export const redemptionMethodEnum = pgEnum("redemption_method", [
  "rate_cut_pp",
  "profit_cut_pct",
  "recalc_rate",
  "upfront_fee_pct",
]);

export const redemptionConfidenceEnum = pgEnum("redemption_confidence", ["published", "estimate"]);

export type RedemptionPolicyTier = {
  fromMonth: number;
  toMonth: number;
  valueBps: number;
};

const redemptionTierSchema = z.object({
  fromMonth: z.number().int().min(0),
  toMonth: z.number().int().min(1),
  valueBps: z.number().int(),
});

export const redemptionTiersSchema = z.array(redemptionTierSchema);

export const redemptionPolicies = pgTable("redemption_policies", {
  id: text("id").primaryKey(),
  bankId: text("bank_id")
    .notNull()
    .references(() => banks.id, { onDelete: "cascade" }),
  productPattern: text("product_pattern"),
  currency: currencyEnum("currency"),
  termMonths: integer("term_months"),
  payout: payoutEnum("payout"),
  rateType: rateTypeEnum("rate_type"),
  effectiveFrom: timestamp("effective_from"),
  effectiveTo: timestamp("effective_to"),
  lockMonths: integer("lock_months").notNull().default(6),
  method: redemptionMethodEnum("method").notNull(),
  tiers: jsonb("tiers").$type<Array<RedemptionPolicyTier>>().notNull().default([]),
  fixedRateBps: integer("fixed_rate_bps"),
  confidence: redemptionConfidenceEnum("confidence").notNull(),
  source: text("source").notNull(),
  sourceUrl: text("source_url"),
  asOf: timestamp("as_of").notNull(),
  priority: integer("priority").notNull().default(0),
  notes: text("notes"),
});

export const selectRedemptionPolicySchema = createSelectSchema(redemptionPolicies, {
  currency: z.enum(currencyEnum.enumValues).nullable(),
  payout: z.enum(payoutEnum.enumValues).nullable(),
  rateType: z.enum(rateTypeEnum.enumValues).nullable(),
  method: z.enum(redemptionMethodEnum.enumValues),
  tiers: redemptionTiersSchema,
  confidence: z.enum(redemptionConfidenceEnum.enumValues),
});

export type RedemptionPolicySelect = z.infer<typeof selectRedemptionPolicySchema>;
