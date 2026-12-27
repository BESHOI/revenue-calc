import { asc } from "drizzle-orm";

import { db } from "../index";
import { bankHolidays } from "../schema/bank-holidays";

export const bankHolidayRepository = {
  findAll: async () => db.select().from(bankHolidays).orderBy(asc(bankHolidays.date)),
};
