import { ORPCError } from "@orpc/server";
import { db } from "@revenue-calc/db";
import type { DbExecutor } from "@revenue-calc/db";
import { activityRepository } from "@revenue-calc/db/repositories/activity-events";
import { certPayoutRepository } from "@revenue-calc/db/repositories/cert-payouts";
import { certRateChangeRepository } from "@revenue-calc/db/repositories/cert-rate-changes";
import type { CertFilters } from "@revenue-calc/db/repositories/certs";
import { certRepository } from "@revenue-calc/db/repositories/certs";
import type { CertRateChangeSelect } from "@revenue-calc/db/schema/cert-rate-changes";
import type { CreateCertInput, SetCertRedemptionInput, UpdateCertInput } from "@revenue-calc/db/schema/certs";
import { certSnapshot } from "@revenue-calc/db/schema/certs";
import { dateKey } from "@revenue-calc/finance";
import { addMonths } from "date-fns";

import { UPCOMING_LIMIT, upcomingWindow } from "./window";

async function logCertificate(
  executor: DbExecutor,
  userId: string,
  action: "create" | "update" | "delete",
  entityId: string,
  before: ReturnType<typeof certSnapshot> | null,
  after: ReturnType<typeof certSnapshot> | null,
) {
  await activityRepository.log(
    {
      id: crypto.randomUUID(),
      userId,
      entityType: "certificate",
      entityId,
      action,
      before,
      after,
    },
    executor,
  );
}

function withRateChanges<T extends { id: string; startedAt: Date }>(cert: T, changes: Array<CertRateChangeSelect>) {
  return {
    ...cert,
    rateChanges: changes
      .flatMap((change) =>
        change.certId === cert.id ? [{ effectiveOn: change.effectiveOn, rateBps: change.rateBps }] : [],
      )
      .sort((left, right) => left.effectiveOn.localeCompare(right.effectiveOn)),
  };
}

export const certService = {
  create: async (input: CreateCertInput, userId: string) => {
    const id = crypto.randomUUID();
    const name = input.name?.trim() || `cert-${id.slice(0, 8)}`;

    return db.transaction(async (tx) => {
      const cert = await certRepository.create(
        {
          ...input,
          id,
          userId,
          name,
          matureAt: addMonths(input.startedAt, input.termMonths),
          wasRenewed: false,
        },
        tx,
      );
      await logCertificate(tx, userId, "create", cert.id, null, certSnapshot(cert));
      return cert;
    });
  },

  createMany: async (inputs: Array<CreateCertInput>, userId: string) => {
    return db.transaction(async (tx) => {
      const existing = await certRepository.findAllByUser(userId, undefined, undefined, tx);
      const keys = new Set(
        existing.map(
          (cert) =>
            `${cert.bankId ?? ""}|${cert.amount}|${cert.currency}|${cert.startedAt.toISOString().slice(0, 10)}|${cert.name}`,
        ),
      );
      const rows: Parameters<typeof certRepository.createMany>[0] = [];

      for (const input of inputs) {
        const id = crypto.randomUUID();
        const name = input.name?.trim() || `cert-${id.slice(0, 8)}`;
        const key = `${input.bankId ?? ""}|${input.amount}|${input.currency}|${input.startedAt.toISOString().slice(0, 10)}|${name}`;

        if (keys.has(key)) {
          continue;
        }
        keys.add(key);
        rows.push({
          ...input,
          id,
          userId,
          name,
          matureAt: addMonths(input.startedAt, input.termMonths),
          wasRenewed: false,
        });
      }

      const created = await certRepository.createMany(rows, tx);
      await activityRepository.logMany(
        created.map((cert) => ({
          id: crypto.randomUUID(),
          userId,
          entityType: "certificate",
          entityId: cert.id,
          action: "create",
          before: null,
          after: certSnapshot(cert),
        })),
        tx,
      );
      return { created, skipped: inputs.length - created.length };
    });
  },

  get: async (id: string, userId: string) => {
    const cert = await certRepository.findByIdForUser(id, userId);
    if (!cert) {
      throw new ORPCError("NOT_FOUND", { message: "Certificate not found" });
    }
    const changes = await certRateChangeRepository.findByCertIds([id]);
    return withRateChanges(cert, changes);
  },

  update: async (input: UpdateCertInput, userId: string) => {
    const { id, ...values } = input;

    return db.transaction(async (tx) => {
      const before = await certRepository.findByIdForUserForUpdate(id, userId, tx);
      if (!before) {
        throw new ORPCError("NOT_FOUND", { message: "Certificate not found" });
      }

      const name = values.name?.trim() || `cert-${id.slice(0, 8)}`;
      const quoteInvalidated =
        before.bankId !== values.bankId ||
        before.amount !== values.amount ||
        before.currency !== values.currency ||
        before.rateBps !== values.rateBps ||
        before.startedAt.getTime() !== values.startedAt.getTime() ||
        before.termMonths !== values.termMonths ||
        before.payout !== values.payout;
      const cert = await certRepository.updateForUser(
        id,
        userId,
        {
          ...values,
          name,
          matureAt: addMonths(values.startedAt, values.termMonths),
          ...(quoteInvalidated ? { redemptionRateBps: null, redemptionQuotedAt: null } : null),
        },
        tx,
      );

      if (!cert) {
        throw new ORPCError("NOT_FOUND", { message: "Certificate not found" });
      }
      await logCertificate(tx, userId, "update", cert.id, certSnapshot(before), certSnapshot(cert));
      return cert;
    });
  },

  setRedemption: async (input: SetCertRedemptionInput, userId: string) => {
    return db.transaction(async (tx) => {
      const before = await certRepository.findByIdForUserForUpdate(input.id, userId, tx);
      if (!before) {
        throw new ORPCError("NOT_FOUND", { message: "Certificate not found" });
      }

      const cert = await certRepository.setRedemptionForUser(
        input.id,
        userId,
        {
          redemptionRateBps: input.redemptionRateBps,
          redemptionQuotedAt: input.redemptionQuotedAt,
        },
        tx,
      );
      if (!cert) {
        throw new ORPCError("NOT_FOUND", { message: "Certificate not found" });
      }
      await logCertificate(tx, userId, "update", cert.id, certSnapshot(before), certSnapshot(cert));
      return cert;
    });
  },

  remove: async (id: string, userId: string) => {
    return db.transaction(async (tx) => {
      const before = await certRepository.findByIdForUserForUpdate(id, userId, tx);
      const deletedId = await certRepository.deleteForUser(id, userId, tx);
      if (!deletedId || !before) {
        throw new ORPCError("NOT_FOUND", { message: "Certificate not found" });
      }
      await logCertificate(tx, userId, "delete", deletedId, certSnapshot(before), null);
      return { id: deletedId };
    });
  },

  removeMany: async (ids: Array<string>, userId: string) => {
    return db.transaction(async (tx) => {
      const before = await certRepository.findManyByIdsForUser(ids, userId, tx);
      const deleted = await certRepository.deleteManyForUser(ids, userId, tx);
      const beforeById = new Map(before.map((cert) => [cert.id, cert]));

      await activityRepository.logMany(
        deleted.flatMap((id) => {
          const cert = beforeById.get(id);
          return cert
            ? [
                {
                  id: crypto.randomUUID(),
                  userId,
                  entityType: "certificate",
                  entityId: id,
                  action: "delete",
                  before: certSnapshot(cert),
                  after: null,
                },
              ]
            : [];
        }),
        tx,
      );
      return { deleted: deleted.length };
    });
  },

  list: async (userId: string, search?: string, filters?: CertFilters) => {
    const [certs, changes] = await Promise.all([
      certRepository.findAllByUser(userId, search, filters),
      certRateChangeRepository.findByUser(userId),
    ]);
    return certs.map((cert) => withRateChanges(cert, changes));
  },

  applyRateChange: async (
    input: {
      certIds: Array<string>;
      effectiveOn: string;
      rateBps: number;
      note?: string | null;
      sourceUrl?: string | null;
    },
    userId: string,
  ) => {
    return db.transaction(async (tx) => {
      const certs = await certRepository.findManyByIdsForUser(input.certIds, userId, tx);
      if (certs.length !== new Set(input.certIds).size) {
        throw new ORPCError("NOT_FOUND", { message: "Certificate not found" });
      }
      for (const cert of certs) {
        const startKey = dateKey(cert.startedAt);
        const matureKey = dateKey(cert.matureAt);
        if (input.effectiveOn < startKey || input.effectiveOn >= matureKey) {
          throw new ORPCError("BAD_REQUEST", {
            message: `Effective date must be between start and maturity for ${cert.name}`,
          });
        }
      }
      const rows = certs.map((cert) => ({
        id: crypto.randomUUID(),
        certId: cert.id,
        effectiveOn: input.effectiveOn,
        rateBps: input.rateBps,
        note: input.note?.trim() || null,
        sourceUrl: input.sourceUrl?.trim() || null,
      }));
      await certRateChangeRepository.upsertMany(rows, tx);
      await activityRepository.logMany(
        certs.map((cert) => ({
          id: crypto.randomUUID(),
          userId,
          entityType: "certificate",
          entityId: cert.id,
          action: "rate_change",
          before: certSnapshot(cert),
          after: { ...certSnapshot(cert), rateBps: input.rateBps, effectiveOn: input.effectiveOn },
        })),
        tx,
      );
      return { changed: rows.length };
    });
  },

  removeRateChange: async (id: string, userId: string) => {
    const deletedId = await certRateChangeRepository.removeForUser(id, userId);
    if (!deletedId) {
      throw new ORPCError("NOT_FOUND", { message: "Rate change not found" });
    }
    return { id: deletedId };
  },

  listPayouts: async (userId: string) => certPayoutRepository.findAllByUser(userId),

  markPayoutReceived: async (
    input: {
      certId: string;
      dueOn: string;
      kind: "interest" | "maturity";
      amountPiastres: number;
      receivedOn?: string | null;
    },
    userId: string,
  ) => {
    const cert = await certRepository.findByIdForUser(input.certId, userId);
    if (!cert) {
      throw new ORPCError("NOT_FOUND", { message: "Certificate not found" });
    }

    const created = await certPayoutRepository.create({
      id: crypto.randomUUID(),
      userId,
      certId: cert.id,
      dueOn: input.dueOn,
      receivedAt: input.receivedOn ? new Date(`${input.receivedOn}T00:00:00.000Z`) : new Date(),
      amountPiastres: input.amountPiastres,
      currency: cert.currency,
      kind: input.kind,
    });
    if (created) {
      return created;
    }

    const existing = await certPayoutRepository.findOne(cert.id, input.dueOn, input.kind);
    if (!existing) {
      throw new ORPCError("INTERNAL_SERVER_ERROR", { message: "Could not record payout" });
    }
    return existing;
  },

  markPayoutsReceived: async (
    inputs: Array<{
      certId: string;
      dueOn: string;
      kind: "interest" | "maturity";
      amountPiastres: number;
      receivedOn?: string | null;
    }>,
    userId: string,
  ) => {
    const certs = await certRepository.findManyByIdsForUser([...new Set(inputs.map((input) => input.certId))], userId);
    const certById = new Map(certs.map((cert) => [cert.id, cert]));
    if (inputs.some((input) => !certById.has(input.certId))) {
      throw new ORPCError("NOT_FOUND", { message: "Certificate not found" });
    }

    return db.transaction(async (tx) => {
      const rows = [];
      for (const input of inputs) {
        const cert = certById.get(input.certId);
        if (!cert) {
          throw new ORPCError("NOT_FOUND", { message: "Certificate not found" });
        }
        const created = await certPayoutRepository.create(
          {
            id: crypto.randomUUID(),
            userId,
            certId: cert.id,
            dueOn: input.dueOn,
            receivedAt: input.receivedOn ? new Date(`${input.receivedOn}T00:00:00.000Z`) : new Date(),
            amountPiastres: input.amountPiastres,
            currency: cert.currency,
            kind: input.kind,
          },
          tx,
        );
        if (created) {
          rows.push(created);
        }
      }
      return { created: rows };
    });
  },

  removePayout: async (id: string, userId: string) => {
    const deletedId = await certPayoutRepository.removeForUser(id, userId);
    if (!deletedId) {
      throw new ORPCError("NOT_FOUND", { message: "Payout not found" });
    }
    return { id: deletedId };
  },

  upcomingPayouts: async (userId: string) => {
    const { from, to } = upcomingWindow();
    return certRepository.findUpcomingByUser(userId, from, to, UPCOMING_LIMIT);
  },
};
