import type { RouterClient } from "@orpc/server";
import { insertCertSchema, selectCertSchema } from "@revenue-calc/db/schema/certs";
import * as z from "zod";

import { protectedProcedure, publicProcedure } from "../index";

export const appRouter = {
  healthCheck: publicProcedure.handler(() => "OK"),
  certs: {
    create: protectedProcedure
      .input(insertCertSchema)
      .output(selectCertSchema)
      .handler(async ({ input, context }) => {
        return {
          id: crypto.randomUUID(),
          userId: context.session?.user.id ?? "anonymous",
          ...input,
          renewable: input.renewable ?? true,
          wasRenewed: input.wasRenewed ?? false,
          bankId: input.bankId ?? null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
      }),
    list: protectedProcedure.output(z.array(selectCertSchema)).handler(async () => {
      return [] as Array<z.infer<typeof selectCertSchema>>;
    }),
  },
};
export type AppRouter = typeof appRouter;
export type AppRouterClient = RouterClient<typeof appRouter>;
