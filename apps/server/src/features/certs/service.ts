import type { CertInsert } from "@revenue-calc/db/schema/certs";

import { certRepository } from "./repository";

export const certService = {
  create: async (input: CertInsert) => certRepository.create(input),
  list: async () => certRepository.findAll(),
};
