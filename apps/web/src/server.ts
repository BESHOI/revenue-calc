import handler from "@tanstack/react-start/server-entry";

import { paraglideMiddleware } from "./paraglide/server.js";

export default {
  fetch(req: Request): Promise<Response> {
    // TanStack Router owns URL rewriting (see router.tsx `rewrite`), so the
    // original request is passed through. The middleware still handles locale
    // detection, canonical redirects, and AsyncLocalStorage request isolation.
    return paraglideMiddleware(req, () => handler.fetch(req));
  },
};
