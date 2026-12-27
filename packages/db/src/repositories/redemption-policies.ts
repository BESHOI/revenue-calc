import { asc, desc } from "drizzle-orm";

import { db } from "../index";
import { redemptionPolicies } from "../schema/redemption-policies";

export const redemptionPolicyRepository = {
  findAll: async () =>
    db
      .select()
      .from(redemptionPolicies)
      .orderBy(asc(redemptionPolicies.bankId), desc(redemptionPolicies.priority), desc(redemptionPolicies.asOf)),
};
