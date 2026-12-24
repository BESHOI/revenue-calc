import { asc } from "drizzle-orm";

import { db } from "../index";
import { banks } from "../schema/banks";

export const bankRepository = {
  findAll: async () => db.select().from(banks).orderBy(asc(banks.name)),
};
