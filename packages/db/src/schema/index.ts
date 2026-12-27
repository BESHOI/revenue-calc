import { activityEvents, selectActivityEventSchema } from "./activity-events";
import { user, session, account, verification, userRelations, sessionRelations, accountRelations } from "./auth";
import { bankHolidays, selectBankHolidaySchema } from "./bank-holidays";
import { bankEnum, importStartDateRuleEnum, payoutDateRuleEnum, banks, selectBankSchema } from "./banks";
import { certRateChanges, selectCertRateChangeSchema, applyCertRateChangeSchema } from "./cert-rate-changes";
import { rateTypeEnum, certRates, selectCertRateSchema } from "./cert-rates";
import {
  currencyEnum,
  payoutEnum,
  certs,
  createCertSchema,
  selectCertSchema,
  updateCertSchema,
  setCertRedemptionSchema,
  deleteCertSchema,
  deleteManyCertsSchema,
  certSnapshot,
} from "./certs";
import { feedbackCategories, feedbackAttachmentTypes, feedback, createFeedbackSchema } from "./feedback";
import {
  redemptionMethodEnum,
  redemptionConfidenceEnum,
  redemptionTiersSchema,
  redemptionPolicies,
  selectRedemptionPolicySchema,
} from "./redemption-policies";
import { userBanks } from "./user-banks";

export * from "./auth";
export * from "./activity-events";
export * from "./banks";
export * from "./bank-holidays";
export * from "./cert-rate-changes";
export * from "./cert-rates";
export * from "./certs";
export * from "./redemption-policies";
export * from "./feedback";
export * from "./user-banks";

export const schema = {
  user,
  session,
  account,
  verification,
  userRelations,
  sessionRelations,
  accountRelations,
  activityEvents,
  selectActivityEventSchema,
  bankEnum,
  importStartDateRuleEnum,
  payoutDateRuleEnum,
  banks,
  selectBankSchema,
  bankHolidays,
  selectBankHolidaySchema,
  certRateChanges,
  selectCertRateChangeSchema,
  applyCertRateChangeSchema,
  rateTypeEnum,
  certRates,
  selectCertRateSchema,
  currencyEnum,
  payoutEnum,
  certs,
  createCertSchema,
  selectCertSchema,
  updateCertSchema,
  setCertRedemptionSchema,
  deleteCertSchema,
  deleteManyCertsSchema,
  certSnapshot,
  redemptionMethodEnum,
  redemptionConfidenceEnum,
  redemptionTiersSchema,
  redemptionPolicies,
  selectRedemptionPolicySchema,
  feedbackCategories,
  feedbackAttachmentTypes,
  feedback,
  createFeedbackSchema,
  userBanks,
};
