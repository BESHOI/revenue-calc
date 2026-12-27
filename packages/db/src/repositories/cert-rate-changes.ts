import { and, asc, eq, inArray, sql } from "drizzle-orm";

import { db } from "../index";
import type { DbExecutor } from "../index";
import type { CertRateChangeSelect } from "../schema/cert-rate-changes";
import { certRateChanges } from "../schema/cert-rate-changes";
import { certs } from "../schema/certs";

export const certRateChangeRepository = {
  findByUser: async (userId: string, executor: DbExecutor = db): Promise<Array<CertRateChangeSelect>> => {
    const rows = await executor
      .select({ change: certRateChanges })
      .from(certRateChanges)
      .innerJoin(certs, eq(certRateChanges.certId, certs.id))
      .where(eq(certs.userId, userId))
      .orderBy(asc(certRateChanges.effectiveOn), asc(certRateChanges.createdAt));
    return rows.map((row) => row.change);
  },

  findByCertIds: async (certIds: Array<string>, executor: DbExecutor = db): Promise<Array<CertRateChangeSelect>> => {
    if (certIds.length === 0) {
      return [];
    }
    return executor
      .select()
      .from(certRateChanges)
      .where(inArray(certRateChanges.certId, certIds))
      .orderBy(asc(certRateChanges.effectiveOn));
  },

  upsertMany: async (
    rows: Array<typeof certRateChanges.$inferInsert>,
    executor: DbExecutor = db,
  ): Promise<Array<CertRateChangeSelect>> => {
    if (rows.length === 0) {
      return [];
    }
    return executor
      .insert(certRateChanges)
      .values(rows)
      .onConflictDoUpdate({
        target: [certRateChanges.certId, certRateChanges.effectiveOn],
        set: {
          rateBps: sql`excluded.rate_bps`,
          note: sql`excluded.note`,
          sourceUrl: sql`excluded.source_url`,
        },
      })
      .returning();
  },

  removeForUser: async (id: string, userId: string, executor: DbExecutor = db): Promise<string | undefined> => {
    const owned = await executor
      .select({ id: certRateChanges.id })
      .from(certRateChanges)
      .innerJoin(certs, eq(certRateChanges.certId, certs.id))
      .where(and(eq(certRateChanges.id, id), eq(certs.userId, userId)))
      .limit(1);
    if (!owned[0]) {
      return undefined;
    }
    const [row] = await executor
      .delete(certRateChanges)
      .where(eq(certRateChanges.id, id))
      .returning({ id: certRateChanges.id });
    return row?.id;
  },
};
