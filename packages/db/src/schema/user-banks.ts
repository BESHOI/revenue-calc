import { primaryKey, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { user } from "./auth";
import { banks } from "./banks";

export const userBanks = pgTable(
  "user_banks",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    bankId: text("bank_id")
      .notNull()
      .references(() => banks.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.bankId] })],
);
