import { asc } from "drizzle-orm";

import { HISTORICAL_RATE_SOURCE } from "../constants";
import { db } from "../index";
import { certRates } from "../schema/cert-rates";

export const certRateRepository = {
  findAll: async (includeHistorical = false) => {
    const rows = await db
      .select()
      .from(certRates)
      .orderBy(asc(certRates.bankId), asc(certRates.termMonths), asc(certRates.rateBps));

    return includeHistorical ? rows : rows.filter((row) => row.source !== HISTORICAL_RATE_SOURCE);
  },
};
