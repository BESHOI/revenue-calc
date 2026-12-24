import { index, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import * as z from "zod";

import { user } from "./auth";

export const feedbackCategories = ["bug", "data", "feature", "other"] as const;
export const feedbackAttachmentTypes = ["image/png", "image/jpeg", "image/webp", "application/pdf"] as const;

export const feedback = pgTable(
  "feedback",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    category: text("category").notNull(),
    message: text("message").notNull(),
    rating: integer("rating"),
    attachmentName: text("attachment_name"),
    attachmentType: text("attachment_type"),
    attachmentData: text("attachment_data"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [index("feedback_user_created_idx").on(table.userId, table.createdAt)],
);

export const createFeedbackSchema = z
  .object({
    category: z.enum(feedbackCategories),
    message: z.string().trim().min(10).max(5000),
    rating: z.number().int().min(1).max(5).optional(),
    attachmentName: z.string().trim().max(200).optional(),
    attachmentType: z.enum(feedbackAttachmentTypes).optional(),
    attachmentData: z.string().max(3_000_000).optional(),
  })
  .refine(
    (value) =>
      (!value.attachmentName && !value.attachmentType && !value.attachmentData) ||
      Boolean(value.attachmentName && value.attachmentType && value.attachmentData),
    { message: "Attachment is incomplete" },
  );
