import { integer, pgEnum, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { createSelectSchema } from "drizzle-zod";
import * as z from "zod";

import { banks } from "./banks";
import { currencyEnum, payoutEnum } from "./certs";

export const rateTypeEnum = pgEnum("rate_type", ["fixed", "variable", "tiered"]);

export const certRates = pgTable("cert_rates", {
  id: text("id").primaryKey(),
  bankId: text("bank_id")
    .notNull()
    .references(() => banks.id),
  product: text("product").notNull(),
  currency: currencyEnum("currency").notNull(),
  termMonths: integer("term_months").notNull(),
  payout: payoutEnum("payout"),
  rateType: rateTypeEnum("rate_type").notNull(),
  rateBps: integer("rate_bps").notNull(),
  rateY1Bps: integer("rate_y1_bps"),
  rateY2Bps: integer("rate_y2_bps"),
  rateY3Bps: integer("rate_y3_bps"),
  minAmount: integer("min_amount"),
  notes: text("notes"),
  source: text("source"),
  sourceUrl: text("source_url"),
  asOf: timestamp("as_of").notNull(),
});

export const selectCertRateSchema = createSelectSchema(certRates, {
  currency: z.enum(currencyEnum.enumValues),
  payout: z.enum(payoutEnum.enumValues).nullable(),
  rateType: z.enum(rateTypeEnum.enumValues),
});
export type CertRateSelect = z.infer<typeof selectCertRateSchema>;
