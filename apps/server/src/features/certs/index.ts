import { zValidator } from "@hono/zod-validator";
import { insertCertSchema } from "@revenue-calc/db/schema/certs";

import { factory } from "../../factory";
import { m } from "../../paraglide/messages.js";
import { certService } from "./service";

const certs = factory
  .createApp()
  .post(
    "/",
    zValidator("json", insertCertSchema, (result, c) => {
      if (!result.success)
        return c.json(
          { error: { code: "VALIDATION_ERROR", message: m.server_validation_error(), details: result.error.issues } },
          400,
        );
    }),
    async (c) => {
      const data = c.req.valid("json");
      const cert = await certService.create(data);
      return c.json(cert, 201);
    },
  )
  .get("/", async (c) => c.json(await certService.list()));

export default certs;
export type CertsAppType = typeof certs;
