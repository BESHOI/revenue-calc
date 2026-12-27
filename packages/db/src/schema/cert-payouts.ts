import { date, index, integer, pgEnum, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { createSelectSchema } from "drizzle-zod";
import * as z from "zod";

import { user } from "./auth";
import { certs, currencyEnum } from "./certs";

export const payoutKindEnum = pgEnum("payout_kind", ["interest", "maturity"]);

export const certPayouts = pgTable(
  "cert_payouts",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    certId: text("cert_id")
      .notNull()
      .references(() => certs.id, { onDelete: "cascade" }),
    dueOn: date("due_on").notNull(),
    receivedAt: timestamp("received_at").defaultNow().notNull(),
    amountPiastres: integer("amount_piastres").notNull(),
    currency: currencyEnum("currency").notNull(),
    kind: payoutKindEnum("kind").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("cert_payouts_user_due_idx").on(table.userId, table.dueOn),
    uniqueIndex("cert_payouts_cert_due_kind_idx").on(table.certId, table.dueOn, table.kind),
  ],
);

export const selectCertPayoutSchema = createSelectSchema(certPayouts, {
  currency: z.enum(currencyEnum.enumValues),
  kind: z.enum(payoutKindEnum.enumValues),
});

export type CertPayoutSelect = z.infer<typeof selectCertPayoutSchema>;
