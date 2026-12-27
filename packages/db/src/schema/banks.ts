import { boolean, integer, pgEnum, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { createSelectSchema } from "drizzle-zod";
import * as z from "zod";

export const bankEnum = pgEnum("bankType", ["government", "private"]);

export const importStartDateRuleEnum = pgEnum("import_start_date_rule", ["purchase_date", "next_business_day"]);
export const payoutDateRuleEnum = pgEnum("payout_date_rule", ["calendar_day", "next_business_day"]);

export const banks = pgTable("banks", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  shortName: text("short_name").notNull(),
  previousName: text("previous_name"),
  foundedYear: integer("founded_year"),
  // Row creation time; not the bank's founding date.
  createdAt: timestamp("created_at").defaultNow().notNull(),
  type: bankEnum("bankType").notNull(),
  active: boolean().notNull().default(true),
  importStartDateRule: importStartDateRuleEnum("import_start_date_rule").notNull().default("purchase_date"),
  payoutDateRule: payoutDateRuleEnum("payout_date_rule").notNull().default("calendar_day"),
});

export const selectBankSchema = createSelectSchema(banks, {
  type: z.enum(bankEnum.enumValues),
  importStartDateRule: z.enum(importStartDateRuleEnum.enumValues),
  payoutDateRule: z.enum(payoutDateRuleEnum.enumValues),
});
export type BankSelect = z.infer<typeof selectBankSchema>;
