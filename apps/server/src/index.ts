import { serve } from "@hono/node-server";
import { OpenAPIHandler } from "@orpc/openapi/fetch";
import { OpenAPIReferencePlugin } from "@orpc/openapi/plugins";
import { onError } from "@orpc/server";
import { RPCHandler } from "@orpc/server/fetch";
import { ZodToJsonSchemaConverter } from "@orpc/zod/zod4";
import { createContext } from "@revenue-calc/api/context";
import { appRouter } from "@revenue-calc/api/routers/index";
import { auth } from "@revenue-calc/auth";
import { env } from "@revenue-calc/env/server";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { requestId } from "hono/request-id";
import { secureHeaders } from "hono/secure-headers";

import { factory } from "./factory";
import user from "./features/user";
import { authMiddleware } from "./middleware/auth";
import { i18nMiddleware } from "./middleware/i18n";
import { rateLimitMiddleware } from "./middleware/rate-limit";
import { m } from "./paraglide/messages.js";
import health from "./routes/health";

function logRpcError(error: unknown) {
  if (error instanceof Error) {
    console.error(error.name, error.message);
    return;
  }
  console.error(error);
}

export const apiHandler = new OpenAPIHandler(appRouter, {
  plugins: [
    new OpenAPIReferencePlugin({
      schemaConverters: [new ZodToJsonSchemaConverter()],
      docsTitle: "Revenue Calc API",
      docsConfig: { theme: "elysiajs" },
      specGenerateOptions: {
        info: {
          title: "Revenue Calc API",
          version: "0.1.0",
          description: "Egyptian savings certificates & multi-currency portfolio revenue tracker",
        },
      },
    }),
  ],
  interceptors: [onError(logRpcError)],
});
export const rpcHandler = new RPCHandler(appRouter, {
  interceptors: [onError(logRpcError)],
});

export const app = factory
  .createApp()
  .use(requestId())
  .use(i18nMiddleware)
  .use(logger())
  .use(secureHeaders())
  .use(rateLimitMiddleware)
  .use(
    "/*",
    cors({
      origin: env.CORS_ORIGIN,
      allowMethods: ["GET", "POST", "OPTIONS"],
      allowHeaders: ["Content-Type", "Authorization"],
      credentials: true,
    }),
  )
  .use("*", authMiddleware)
  .use("/*", async (c, next) => {
    const context = await createContext({ context: c });
    const rpcResult = await rpcHandler.handle(c.req.raw, { prefix: "/rpc", context });
    if (rpcResult.matched) {
      return c.newResponse(rpcResult.response.body, rpcResult.response);
    }
    // Security: gate docs in production (remove condition to make public)
    if (env.NODE_ENV !== "production") {
      const apiResult = await apiHandler.handle(c.req.raw, { prefix: "/api-reference", context });
      if (apiResult.matched) {
        return c.newResponse(apiResult.response.body, apiResult.response);
      }
    }
    await next();
  })
  .on(["POST", "GET"], "/api/auth/*", (c) => auth.handler(c.req.raw))
  .get("/", (c) => c.text(m.server_ok()))
  .route("/health", health)
  .route("/", user);

export type AppType = typeof app;

app.onError((err, c) => {
  console.error(err instanceof Error ? err.stack : err);
  return c.json({ error: { code: "INTERNAL_ERROR", message: m.server_internal_error() } }, 500);
});

app.notFound((c) => c.json({ error: { code: "NOT_FOUND", message: m.server_not_found() } }, 404));

serve({ fetch: app.fetch, port: 3000 }, (info) => console.log(`Server is running on http://localhost:${info.port}`));
