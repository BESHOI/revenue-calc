import { date, integer, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { createSelectSchema } from "drizzle-zod";
import * as z from "zod";

import { certs } from "./certs";

export const certRateChanges = pgTable(
  "cert_rate_changes",
  {
    id: text("id").primaryKey(),
    certId: text("cert_id")
      .notNull()
      .references(() => certs.id, { onDelete: "cascade" }),
    effectiveOn: date("effective_on").notNull(),
    rateBps: integer("rate_bps").notNull(),
    note: text("note"),
    sourceUrl: text("source_url"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [uniqueIndex("cert_rate_changes_cert_effective_idx").on(table.certId, table.effectiveOn)],
);

export const selectCertRateChangeSchema = createSelectSchema(certRateChanges);
export type CertRateChangeSelect = z.infer<typeof selectCertRateChangeSchema>;
export const applyCertRateChangeSchema = z.object({
  certIds: z.array(z.uuid()).min(1).max(500),
  effectiveOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  rateBps: z.number().int().min(0).max(10_000),
  note: z.string().trim().max(240).nullable().optional(),
  sourceUrl: z.string().trim().max(500).nullable().optional(),
});
