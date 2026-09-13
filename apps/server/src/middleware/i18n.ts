import { factory } from "../factory";
import { paraglideMiddleware } from "../paraglide/server.js";

// No `url` strategy on the JSON API: machine clients must never be 307-redirected.
export const i18nMiddleware = factory.createMiddleware(async (c, next) => {
  return paraglideMiddleware(c.req.raw, () => next());
});
