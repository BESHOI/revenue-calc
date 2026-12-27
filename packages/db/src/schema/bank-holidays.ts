import { date, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { createSelectSchema } from "drizzle-zod";

export const bankHolidays = pgTable(
  "bank_holidays",
  {
    id: text("id").primaryKey(),
    date: date("date").notNull(),
    name: text("name").notNull(),
    sourceUrl: text("source_url"),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [uniqueIndex("bank_holidays_date_idx").on(table.date)],
);

export const selectBankHolidaySchema = createSelectSchema(bankHolidays);
export type BankHolidaySelect = typeof bankHolidays.$inferSelect;
