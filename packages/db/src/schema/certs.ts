import { pgTable, text, timestamp, integer, pgEnum, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import * as z from "zod";

import { user } from "./auth";
import { banks } from "./banks";

export const currencyEnum = pgEnum("currency", ["EGP", "USD", "EUR", "GBP", "AED", "SAR", "QAR"]);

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
  renewable: boolean().notNull().default(true),
  wasRenewed: boolean("was_renewed").notNull().default(false),
  bankId: text("bank_id").references(() => banks.id),
  rateBps: integer("rate_bps").notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

// drizzle-zod single source: derive zod from table
export const insertCertSchema = createInsertSchema(certs, {
  amount: (s) => s.min(1000),
  rateBps: (s) => s.min(0).max(10_000),
}).omit({ id: true, userId: true, createdAt: true, updatedAt: true });

export const selectCertSchema = createSelectSchema(certs);

export type CertInsert = z.infer<typeof insertCertSchema>;
export type CertSelect = z.infer<typeof selectCertSchema>;
