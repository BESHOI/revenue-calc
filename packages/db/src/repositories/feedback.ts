import { db } from "../index";
import { feedback } from "../schema/feedback";

export const feedbackRepository = {
  create: async (data: typeof feedback.$inferInsert) => {
    const [row] = await db.insert(feedback).values(data).returning();
    if (!row) {
      throw new Error("Failed to save feedback");
    }
    return row;
  },
};
