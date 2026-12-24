import { index, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { createSelectSchema } from "drizzle-zod";

import { user } from "./auth";

export const activityEvents = pgTable(
  "activity_events",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    action: text("action").notNull(),
    before: jsonb("before"),
    after: jsonb("after"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [index("activity_events_user_created_idx").on(table.userId, table.createdAt)],
);

export const selectActivityEventSchema = createSelectSchema(activityEvents);
export type ActivityEventSelect = typeof activityEvents.$inferSelect;
