import { factory } from "../factory";
import { m } from "../paraglide/messages.js";

// Simple in-memory rate limit: 100 req / 60s per IP
const rateLimitMap = new Map<string, { count: number; reset: number }>();

export const rateLimitMiddleware = factory.createMiddleware(async (c, next) => {
  const ip = c.req.header("x-forwarded-for")?.split(",")[0]?.trim() || c.req.header("x-real-ip") || "127.0.0.1";
  const now = Date.now();
  const entry = rateLimitMap.get(ip);
  if (!entry || now > entry.reset) {
    rateLimitMap.set(ip, { count: 1, reset: now + 60_000 });
  } else {
    entry.count += 1;
    if (entry.count > 100) {
      return c.json({ error: { code: "RATE_LIMITED", message: m.server_rate_limited() } }, 429);
    }
  }
  await next();
});
