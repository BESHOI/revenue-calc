import { pgTable, text, timestamp, integer, pgEnum, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import * as z from "zod";

import { user } from "./auth";
import { banks } from "./banks";

export const currencyEnum = pgEnum("currency", ["EGP", "USD", "EUR", "GBP", "AED", "SAR", "QAR"]);

export const payoutEnum = pgEnum("payout", [
  "monthly",
  "quarterly",
  "semiannually",
  "annually",
  "at_maturity",
  "daily",
]);

export const certs = pgTable("certs", {
  id: text("id").primaryKey(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  // the default of name is id+date or just id unless user change it
  name: text("name").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  amount: integer("amount").notNull(),
  currency: currencyEnum("currency").notNull(),
  startedAt: timestamp("started_at").notNull(),
  termMonths: integer("term_months").notNull(),
  matureAt: timestamp("mature_at").notNull(),
  payout: payoutEnum("payout").notNull().default("monthly"),
  renewable: boolean().notNull().default(true),
  wasRenewed: boolean("was_renewed").notNull().default(false),
  bankId: text("bank_id").references(() => banks.id),
  rateBps: integer("rate_bps").notNull(),
  redemptionRateBps: integer("redemption_rate_bps"),
  redemptionQuotedAt: timestamp("redemption_quoted_at"),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

// API input: the client does not own id, userId, matureAt, wasRenewed, or timestamps.
export const createCertSchema = createInsertSchema(certs, {
  amount: (s) => s.min(1000).max(2_147_483_647),
  termMonths: (s) => s.min(1).max(600),
  rateBps: (s) => s.min(0).max(10_000),
  currency: z.enum(currencyEnum.enumValues),
  payout: z.enum(payoutEnum.enumValues).default("monthly"),
})
  .omit({
    id: true,
    userId: true,
    createdAt: true,
    updatedAt: true,
    matureAt: true,
    wasRenewed: true,
    redemptionRateBps: true,
    redemptionQuotedAt: true,
  })
  .extend({
    name: z.string().trim().min(1).max(120).optional(),
  });

export const selectCertSchema = createSelectSchema(certs, {
  currency: z.enum(currencyEnum.enumValues),
  payout: z.enum(payoutEnum.enumValues),
});

export const updateCertSchema = createCertSchema.extend({
  id: z.uuid(),
});

export const setCertRedemptionSchema = z.object({
  id: z.uuid(),
  redemptionRateBps: z.number().int().min(0).max(10_000).nullable(),
  redemptionQuotedAt: z.date().nullable(),
});

export const deleteCertSchema = z.object({
  id: z.uuid(),
});

export const deleteManyCertsSchema = z.object({
  ids: z.array(z.uuid()).min(1).max(1000),
});

export type CreateCertInput = z.infer<typeof createCertSchema>;
export type UpdateCertInput = z.infer<typeof updateCertSchema>;
export type SetCertRedemptionInput = z.infer<typeof setCertRedemptionSchema>;
export type CertSelect = z.infer<typeof selectCertSchema>;

export function certSnapshot(cert: CertSelect) {
  return {
    id: cert.id,
    name: cert.name,
    amount: cert.amount,
    currency: cert.currency,
    bankId: cert.bankId,
    rateBps: cert.rateBps,
    startedAt: cert.startedAt.toISOString(),
    termMonths: cert.termMonths,
    matureAt: cert.matureAt.toISOString(),
    payout: cert.payout,
    renewable: cert.renewable,
    wasRenewed: cert.wasRenewed,
    redemptionRateBps: cert.redemptionRateBps,
    redemptionQuotedAt: cert.redemptionQuotedAt?.toISOString() ?? null,
  };
}
