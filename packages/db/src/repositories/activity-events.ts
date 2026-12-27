import { count, desc, eq } from "drizzle-orm";

import { db } from "../index";
import type { DbExecutor } from "../index";
import type { ActivityEventSelect } from "../schema/activity-events";
import { activityEvents } from "../schema/activity-events";

export const activityRepository = {
  log: async (data: typeof activityEvents.$inferInsert, executor: DbExecutor = db): Promise<void> => {
    await executor.insert(activityEvents).values(data);
  },

  logMany: async (data: Array<typeof activityEvents.$inferInsert>, executor: DbExecutor = db): Promise<void> => {
    if (data.length === 0) {
      return;
    }
    await executor.insert(activityEvents).values(data);
  },

  findPageByUser: async (userId: string, limit: number, offset: number): Promise<Array<ActivityEventSelect>> => {
    return db
      .select()
      .from(activityEvents)
      .where(eq(activityEvents.userId, userId))
      .orderBy(desc(activityEvents.createdAt), desc(activityEvents.id))
      .limit(limit)
      .offset(offset);
  },

  countByUser: async (userId: string): Promise<number> => {
    const [row] = await db.select({ count: count() }).from(activityEvents).where(eq(activityEvents.userId, userId));
    return row?.count ?? 0;
  },
};
