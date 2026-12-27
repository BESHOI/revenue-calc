import { env } from "@revenue-calc/env/server";
import { drizzle } from "drizzle-orm/node-postgres";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

import { schema } from "./schema";

export function createDb(): NodePgDatabase<typeof schema> {
  return drizzle(env.DATABASE_URL, { schema });
}

export const db = createDb();

export type DbExecutor = Pick<ReturnType<typeof createDb>, "insert" | "select" | "update" | "delete">;
