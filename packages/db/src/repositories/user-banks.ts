import { and, asc, eq, isNull } from "drizzle-orm";

import { db } from "../index";
import { activityEvents } from "../schema/activity-events";
import { user } from "../schema/auth";
import type { BankSelect } from "../schema/banks";
import { banks } from "../schema/banks";
import { certs, certSnapshot } from "../schema/certs";
import { userBanks } from "../schema/user-banks";

export const userBankRepository = {
  findAllByUser: async (userId: string): Promise<Array<BankSelect>> => {
    const rows = await db
      .select({ bank: banks })
      .from(userBanks)
      .innerJoin(banks, eq(userBanks.bankId, banks.id))
      .where(and(eq(userBanks.userId, userId), eq(banks.active, true)))
      .orderBy(asc(banks.name));

    return rows.map((row) => row.bank);
  },

  add: async (userId: string, bankId: string) => {
    await db.transaction(async (tx) => {
      await tx.insert(userBanks).values({ userId, bankId }).onConflictDoNothing();
      await tx
        .update(user)
        .set({ onboardedAt: new Date() })
        .where(and(eq(user.id, userId), isNull(user.onboardedAt)));
    });
  },

  removeWithCerts: async (userId: string, bankId: string) => {
    return db.transaction(async (tx) => {
      const deleted = await tx
        .delete(certs)
        .where(and(eq(certs.userId, userId), eq(certs.bankId, bankId)))
        .returning();

      if (deleted.length > 0) {
        await tx.insert(activityEvents).values(
          deleted.map((cert) => ({
            id: crypto.randomUUID(),
            userId,
            entityType: "certificate",
            entityId: cert.id,
            action: "delete",
            before: certSnapshot(cert),
            after: null,
          })),
        );
      }

      await tx.delete(userBanks).where(and(eq(userBanks.userId, userId), eq(userBanks.bankId, bankId)));

      return deleted.length;
    });
  },
};
