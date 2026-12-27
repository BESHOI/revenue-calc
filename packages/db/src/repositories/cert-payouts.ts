import { and, desc, eq } from "drizzle-orm";

import { db } from "../index";
import type { DbExecutor } from "../index";
import type { CertPayoutSelect } from "../schema/cert-payouts";
import { certPayouts } from "../schema/cert-payouts";

export const certPayoutRepository = {
  findAllByUser: async (userId: string, executor: DbExecutor = db): Promise<Array<CertPayoutSelect>> => {
    return executor
      .select()
      .from(certPayouts)
      .where(eq(certPayouts.userId, userId))
      .orderBy(desc(certPayouts.dueOn), desc(certPayouts.createdAt));
  },

  findOne: async (
    certId: string,
    dueOn: string,
    kind: CertPayoutSelect["kind"],
    executor: DbExecutor = db,
  ): Promise<CertPayoutSelect | undefined> => {
    const [row] = await executor
      .select()
      .from(certPayouts)
      .where(and(eq(certPayouts.certId, certId), eq(certPayouts.dueOn, dueOn), eq(certPayouts.kind, kind)))
      .limit(1);

    return row;
  },

  create: async (
    data: typeof certPayouts.$inferInsert,
    executor: DbExecutor = db,
  ): Promise<CertPayoutSelect | undefined> => {
    const [row] = await executor
      .insert(certPayouts)
      .values(data)
      .onConflictDoNothing({ target: [certPayouts.certId, certPayouts.dueOn, certPayouts.kind] })
      .returning();

    return row;
  },

  removeForUser: async (id: string, userId: string, executor: DbExecutor = db): Promise<string | undefined> => {
    const [row] = await executor
      .delete(certPayouts)
      .where(and(eq(certPayouts.id, id), eq(certPayouts.userId, userId)))
      .returning({ id: certPayouts.id });

    return row?.id;
  },
};
