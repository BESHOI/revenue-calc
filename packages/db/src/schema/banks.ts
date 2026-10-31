import { pgTable, text, timestamp, pgEnum } from "drizzle-orm/pg-core";

export const bankEnum = pgEnum("bankType", ["government", "private"]);

export const banks = pgTable("banks", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  previousName: text("previous_name"),
  // bank establishment day
  createdAt: timestamp("created_at").defaultNow().notNull(),
  type: bankEnum("bankType").notNull(),
});
