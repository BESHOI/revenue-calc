import { pgTable, text, timestamp, integer, pgEnum } from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import * as z from "zod";

import { user } from "./auth";

export const currencyEnum = pgEnum("currency", ["EGP", "USD"]);

export const certs = pgTable("certs", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  amount: integer("amount").notNull(),
  currency: currencyEnum("currency").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

// drizzle-zod single source: derive zod from table
export const insertCertSchema = createInsertSchema(certs, {
  amount: (s) => s.min(1000),
  currency: z.enum(["EGP", "USD"]),
}).omit({ id: true, userId: true, createdAt: true, updatedAt: true });

export const selectCertSchema = createSelectSchema(certs);

export type CertInsert = z.infer<typeof insertCertSchema>;
export type CertSelect = z.infer<typeof selectCertSchema>;
