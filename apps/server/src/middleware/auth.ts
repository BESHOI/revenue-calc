import { auth } from "@revenue-calc/auth";

import { factory } from "../factory";
import { m } from "../paraglide/messages.js";

// Protected by default: fails-closed. Add exact path or prefix to PUBLIC to open it.
// Unknown routes -> 401
const PUBLIC_PATHS = new Set<string>(["/"]);
const PUBLIC_PREFIXES = ["/api/auth", "/health", "/rpc", "/api-reference"];

export const authMiddleware = factory.createMiddleware(async (c, next) => {
  const path = c.req.path;
  if (PUBLIC_PATHS.has(path) || PUBLIC_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`))) {
    await next();
    return;
  }
  const session = await auth.api.getSession({ headers: c.req.raw.headers });
  if (!session) {
    return c.json({ error: "Unauthorized", code: "AUTH_FAILED", message: m.server_unauthorized() }, 401);
  }
  c.set("user", session.user);
  c.set("session", session.session);
  await next();
});
