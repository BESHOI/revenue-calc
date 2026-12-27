import { and, asc, eq, gt, gte, ilike, inArray, lte, or, sql } from "drizzle-orm";

import { db } from "../index";
import type { DbExecutor } from "../index";
import { banks } from "../schema/banks";
import { certRateChanges } from "../schema/cert-rate-changes";
import type { CertSelect } from "../schema/certs";
import { certs } from "../schema/certs";

export type CertFilters = {
  bankIds?: Array<string>;
  currencies?: Array<CertSelect["currency"]>;
  maturity?: "next30" | "next90" | "thisYear";
  status?: "active" | "matured";
  renewable?: boolean;
  amountMin?: number;
  amountMax?: number;
  rateMin?: number;
  rateMax?: number;
  termMinMonths?: number;
  termMaxMonths?: number;
};

export const certRepository = {
  create: async (data: typeof certs.$inferInsert, executor: DbExecutor = db): Promise<CertSelect> => {
    const [row] = await executor.insert(certs).values(data).returning();

    if (!row) {
      throw new Error("Failed to create certificate");
    }
    return row;
  },

  createMany: async (data: Array<typeof certs.$inferInsert>, executor: DbExecutor = db): Promise<Array<CertSelect>> => {
    if (data.length === 0) {
      return [];
    }
    return executor.insert(certs).values(data).returning();
  },

  findAllByUser: async (
    userId: string,
    search?: string,
    filters?: CertFilters,
    executor: DbExecutor = db,
  ): Promise<Array<CertSelect>> => {
    const pattern = search ? `%${search}%` : undefined;
    const numericPattern = search ? `%${search.replaceAll(/[,\s%]/g, "")}%` : undefined;
    const conditions = [eq(certs.userId, userId)];
    const currentRateSql = sql`coalesce((select ${certRateChanges.rateBps} from ${certRateChanges} where ${certRateChanges.certId} = ${certs.id} and ${certRateChanges.effectiveOn} <= current_date order by ${certRateChanges.effectiveOn} desc limit 1), ${certs.rateBps})`;

    // shortcut: leading-wildcard free-text scan; add a trigram index if certificate counts grow.
    if (pattern) {
      conditions.push(
        or(
          ilike(certs.name, pattern),
          sql`${certs.currency}::text ilike ${pattern}`,
          ilike(banks.name, pattern),
          ilike(banks.shortName, pattern),
          sql`${certs.amount}::text ilike ${numericPattern}`,
          sql`${currentRateSql}::text ilike ${numericPattern}`,
          sql`(${currentRateSql}::numeric / 100)::text ilike ${numericPattern}`,
          sql`${certs.termMonths}::text ilike ${numericPattern}`,
          sql`(${certs.termMonths}::numeric / 12)::text ilike ${numericPattern}`,
          sql`${certs.startedAt}::text ilike ${pattern}`,
          sql`${certs.matureAt}::text ilike ${pattern}`,
          sql`to_char((${certs.startedAt} AT TIME ZONE 'UTC') AT TIME ZONE 'Africa/Cairo', 'DD/MM/YYYY') ilike ${pattern}`,
          sql`to_char((${certs.matureAt} AT TIME ZONE 'UTC') AT TIME ZONE 'Africa/Cairo', 'DD/MM/YYYY') ilike ${pattern}`,
          sql`case when ${certs.renewable} then 'yes' else 'no' end ilike ${pattern}`,
        ) ?? sql`false`,
      );
    }

    if (filters?.bankIds?.length) {
      conditions.push(inArray(certs.bankId, filters.bankIds));
    }
    if (filters?.currencies?.length) {
      conditions.push(inArray(certs.currency, filters.currencies));
    }
    if (filters?.renewable !== null && filters?.renewable !== undefined) {
      conditions.push(eq(certs.renewable, filters.renewable));
    }
    if (filters?.amountMin !== null && filters?.amountMin !== undefined) {
      conditions.push(gte(certs.amount, filters.amountMin));
    }
    if (filters?.amountMax !== null && filters?.amountMax !== undefined) {
      conditions.push(lte(certs.amount, filters.amountMax));
    }
    if (filters?.rateMin !== null && filters?.rateMin !== undefined) {
      conditions.push(sql`${currentRateSql} >= ${Math.round(filters.rateMin * 100)}`);
    }
    if (filters?.rateMax !== null && filters?.rateMax !== undefined) {
      conditions.push(sql`${currentRateSql} <= ${Math.round(filters.rateMax * 100)}`);
    }
    if (filters?.termMinMonths !== null && filters?.termMinMonths !== undefined) {
      conditions.push(gte(certs.termMonths, filters.termMinMonths));
    }
    if (filters?.termMaxMonths !== null && filters?.termMaxMonths !== undefined) {
      conditions.push(lte(certs.termMonths, filters.termMaxMonths));
    }

    if (filters?.maturity === "next30") {
      conditions.push(sql`${certs.matureAt} >= now()`, sql`${certs.matureAt} <= now() + interval '30 days'`);
    } else if (filters?.maturity === "next90") {
      conditions.push(sql`${certs.matureAt} >= now()`, sql`${certs.matureAt} <= now() + interval '90 days'`);
    } else if (filters?.maturity === "thisYear") {
      conditions.push(
        sql`${certs.matureAt} >= date_trunc('year', now())`,
        sql`${certs.matureAt} < date_trunc('year', now()) + interval '1 year'`,
      );
    }

    if (filters?.status === "active") {
      conditions.push(sql`${certs.matureAt} >= now()`);
    } else if (filters?.status === "matured") {
      conditions.push(sql`${certs.matureAt} < now()`);
    }

    const rows = await executor
      .select({ cert: certs })
      .from(certs)
      .leftJoin(banks, eq(certs.bankId, banks.id))
      .where(and(...conditions));

    return rows.map((row) => row.cert);
  },

  findByIdForUser: async (id: string, userId: string, executor: DbExecutor = db): Promise<CertSelect | undefined> => {
    const [row] = await executor
      .select()
      .from(certs)
      .where(and(eq(certs.id, id), eq(certs.userId, userId)))
      .limit(1);

    return row;
  },

  findByIdForUserForUpdate: async (
    id: string,
    userId: string,
    executor: DbExecutor = db,
  ): Promise<CertSelect | undefined> => {
    const [row] = await executor
      .select()
      .from(certs)
      .where(and(eq(certs.id, id), eq(certs.userId, userId)))
      .limit(1)
      .for("update");

    return row;
  },

  findManyByIdsForUser: async (
    ids: Array<string>,
    userId: string,
    executor: DbExecutor = db,
  ): Promise<Array<CertSelect>> => {
    if (ids.length === 0) {
      return [];
    }
    return executor
      .select()
      .from(certs)
      .where(and(eq(certs.userId, userId), inArray(certs.id, ids)));
  },

  findUpcomingByUser: async (userId: string, from: Date, to: Date, limit: number): Promise<Array<CertSelect>> => {
    return db
      .select()
      .from(certs)
      .where(and(eq(certs.userId, userId), gt(certs.matureAt, from), lte(certs.matureAt, to)))
      .orderBy(asc(certs.matureAt))
      .limit(limit);
  },

  updateForUser: async (
    id: string,
    userId: string,
    data: Omit<typeof certs.$inferInsert, "id" | "userId">,
    executor: DbExecutor = db,
  ): Promise<CertSelect | undefined> => {
    const [row] = await executor
      .update(certs)
      .set(data)
      .where(and(eq(certs.id, id), eq(certs.userId, userId)))
      .returning();

    return row;
  },

  setRedemptionForUser: async (
    id: string,
    userId: string,
    data: { redemptionRateBps: number | null; redemptionQuotedAt: Date | null },
    executor: DbExecutor = db,
  ): Promise<CertSelect | undefined> => {
    const [row] = await executor
      .update(certs)
      .set(data)
      .where(and(eq(certs.id, id), eq(certs.userId, userId)))
      .returning();

    return row;
  },

  deleteForUser: async (id: string, userId: string, executor: DbExecutor = db): Promise<string | undefined> => {
    const [row] = await executor
      .delete(certs)
      .where(and(eq(certs.id, id), eq(certs.userId, userId)))
      .returning({ id: certs.id });

    return row?.id;
  },

  deleteManyForUser: async (ids: Array<string>, userId: string, executor: DbExecutor = db): Promise<Array<string>> => {
    const rows = await executor
      .delete(certs)
      .where(and(eq(certs.userId, userId), inArray(certs.id, ids)))
      .returning({ id: certs.id });

    return rows.map((row) => row.id);
  },
};
