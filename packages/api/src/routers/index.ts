import type { RouterClient } from "@orpc/server";
import { ORPCError } from "@orpc/server";
import { activityRepository } from "@revenue-calc/db/repositories/activity-events";
import { bankHolidayRepository } from "@revenue-calc/db/repositories/bank-holidays";
import { bankRepository } from "@revenue-calc/db/repositories/banks";
import { certRateChangeRepository } from "@revenue-calc/db/repositories/cert-rate-changes";
import { certRateRepository } from "@revenue-calc/db/repositories/cert-rates";
import { certRepository } from "@revenue-calc/db/repositories/certs";
import { feedbackRepository } from "@revenue-calc/db/repositories/feedback";
import { redemptionPolicyRepository } from "@revenue-calc/db/repositories/redemption-policies";
import { userBankRepository } from "@revenue-calc/db/repositories/user-banks";
import { selectActivityEventSchema } from "@revenue-calc/db/schema/activity-events";
import { selectBankHolidaySchema } from "@revenue-calc/db/schema/bank-holidays";
import { selectBankSchema } from "@revenue-calc/db/schema/banks";
import { payoutKindEnum, selectCertPayoutSchema } from "@revenue-calc/db/schema/cert-payouts";
import { applyCertRateChangeSchema, selectCertRateChangeSchema } from "@revenue-calc/db/schema/cert-rate-changes";
import { selectCertRateSchema } from "@revenue-calc/db/schema/cert-rates";
import {
  createCertSchema,
  currencyEnum,
  deleteCertSchema,
  deleteManyCertsSchema,
  selectCertSchema,
  setCertRedemptionSchema,
  updateCertSchema,
} from "@revenue-calc/db/schema/certs";
import { createFeedbackSchema } from "@revenue-calc/db/schema/feedback";
import { selectRedemptionPolicySchema } from "@revenue-calc/db/schema/redemption-policies";
import { z } from "zod";

import { certService } from "../features/certs/service";
import { buildPayoutReport } from "../features/reports/service";
import { protectedProcedure, publicProcedure } from "../index";

const certFiltersSchema = z.object({
  bankIds: z.array(z.string().min(1)).max(100).optional(),
  currencies: z.array(z.enum(currencyEnum.enumValues)).max(10).optional(),
  maturity: z.enum(["next30", "next90", "thisYear"]).optional(),
  status: z.enum(["active", "matured"]).optional(),
  renewable: z.boolean().optional(),
  amountMin: z.number().int().min(0).optional(),
  amountMax: z.number().int().min(0).optional(),
  rateMin: z.number().min(0).max(100).optional(),
  rateMax: z.number().min(0).max(100).optional(),
  termMinMonths: z.number().int().min(1).max(600).optional(),
  termMaxMonths: z.number().int().min(1).max(600).optional(),
});

const selectCertWithChangesSchema = selectCertSchema.extend({
  rateChanges: z.array(z.object({ effectiveOn: z.string(), rateBps: z.number().int() })),
});

function parseReportDate(value: string) {
  const [year = 0, month = 1, day = 1] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export const appRouter = {
  healthCheck: publicProcedure.handler(() => "OK"),
  banks: {
    list: publicProcedure.output(z.array(selectBankSchema)).handler(() => bankRepository.findAll()),
  },
  bankHolidays: {
    list: protectedProcedure.output(z.array(selectBankHolidaySchema)).handler(() => bankHolidayRepository.findAll()),
  },
  userBanks: {
    list: protectedProcedure
      .output(z.array(selectBankSchema))
      .handler(({ context }) => userBankRepository.findAllByUser(context.session.user.id)),
    add: protectedProcedure
      .input(z.object({ bankId: z.string().min(1) }))
      .handler(({ input, context }) => userBankRepository.add(context.session.user.id, input.bankId)),
    remove: protectedProcedure
      .input(z.object({ bankId: z.string().min(1) }))
      .output(z.object({ deletedCertificates: z.number().int() }))
      .handler(async ({ input, context }) => {
        const deletedCertificates = await userBankRepository.removeWithCerts(context.session.user.id, input.bankId);
        return { deletedCertificates };
      }),
  },
  certRates: {
    list: publicProcedure
      .input(z.object({ includeHistorical: z.boolean().optional() }).optional())
      .output(z.array(selectCertRateSchema))
      .handler(({ input }) => certRateRepository.findAll(input?.includeHistorical ?? false)),
  },
  redemptionPolicies: {
    list: publicProcedure
      .output(z.array(selectRedemptionPolicySchema))
      .handler(() => redemptionPolicyRepository.findAll()),
  },
  activity: {
    list: protectedProcedure
      .input(
        z.object({
          page: z.number().int().min(1).default(1),
          pageSize: z.number().int().min(1).max(50).default(10),
        }),
      )
      .output(
        z.object({
          items: z.array(selectActivityEventSchema),
          total: z.number().int(),
          page: z.number().int(),
          pageSize: z.number().int(),
        }),
      )
      .handler(async ({ input, context }) => {
        const userId = context.session.user.id;
        const [items, total] = await Promise.all([
          activityRepository.findPageByUser(userId, input.pageSize, (input.page - 1) * input.pageSize),
          activityRepository.countByUser(userId),
        ]);

        return { items, total, page: input.page, pageSize: input.pageSize };
      }),
  },
  feedback: {
    create: protectedProcedure
      .input(createFeedbackSchema)
      .output(z.object({ id: z.string() }))
      .handler(async ({ input, context }) => {
        const row = await feedbackRepository.create({
          ...input,
          id: crypto.randomUUID(),
          userId: context.session.user.id,
        });
        return { id: row.id };
      }),
  },
  certs: {
    create: protectedProcedure
      .input(createCertSchema)
      .output(selectCertSchema)
      .handler(({ input, context }) => certService.create(input, context.session.user.id)),
    get: protectedProcedure
      .input(z.object({ id: z.uuid() }))
      .output(selectCertWithChangesSchema)
      .handler(({ input, context }) => certService.get(input.id, context.session.user.id)),
    list: protectedProcedure
      .input(
        z
          .object({
            search: z.string().trim().max(120).optional(),
            filters: certFiltersSchema.optional(),
          })
          .optional(),
      )
      .output(z.array(selectCertWithChangesSchema))
      .handler(({ input, context }) => certService.list(context.session.user.id, input?.search, input?.filters)),
    upcomingPayouts: protectedProcedure
      .output(z.array(selectCertSchema))
      .handler(({ context }) => certService.upcomingPayouts(context.session.user.id)),
    createMany: protectedProcedure
      .input(z.array(createCertSchema).min(1).max(200))
      .output(z.object({ created: z.array(selectCertSchema), skipped: z.number().int() }))
      .handler(({ input, context }) => certService.createMany(input, context.session.user.id)),
    update: protectedProcedure
      .input(updateCertSchema)
      .output(selectCertSchema)
      .handler(({ input, context }) => certService.update(input, context.session.user.id)),
    setRedemption: protectedProcedure
      .input(setCertRedemptionSchema)
      .output(selectCertSchema)
      .handler(({ input, context }) => certService.setRedemption(input, context.session.user.id)),
    applyRateChange: protectedProcedure
      .input(applyCertRateChangeSchema)
      .output(z.object({ changed: z.number().int() }))
      .handler(({ input, context }) => certService.applyRateChange(input, context.session.user.id)),
    removeRateChange: protectedProcedure
      .input(z.object({ id: z.uuid() }))
      .output(z.object({ id: z.string() }))
      .handler(({ input, context }) => certService.removeRateChange(input.id, context.session.user.id)),
    rateChanges: protectedProcedure
      .output(z.array(selectCertRateChangeSchema))
      .handler(({ context }) => certRateChangeRepository.findByUser(context.session.user.id)),
    remove: protectedProcedure
      .input(deleteCertSchema)
      .output(z.object({ id: z.string() }))
      .handler(({ input, context }) => certService.remove(input.id, context.session.user.id)),
    removeMany: protectedProcedure
      .input(deleteManyCertsSchema)
      .output(z.object({ deleted: z.number().int() }))
      .handler(({ input, context }) => certService.removeMany(input.ids, context.session.user.id)),
  },
  payouts: {
    list: protectedProcedure
      .output(z.array(selectCertPayoutSchema))
      .handler(({ context }) => certService.listPayouts(context.session.user.id)),
    markReceived: protectedProcedure
      .input(
        z.object({
          certId: z.uuid(),
          dueOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          kind: z.enum(payoutKindEnum.enumValues),
          amountPiastres: z.number().int().min(0),
          receivedOn: z
            .string()
            .regex(/^\d{4}-\d{2}-\d{2}$/)
            .optional(),
        }),
      )
      .output(selectCertPayoutSchema)
      .handler(({ input, context }) => certService.markPayoutReceived(input, context.session.user.id)),
    markMany: protectedProcedure
      .input(
        z
          .array(
            z.object({
              certId: z.uuid(),
              dueOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
              kind: z.enum(payoutKindEnum.enumValues),
              amountPiastres: z.number().int().min(0),
              receivedOn: z
                .string()
                .regex(/^\d{4}-\d{2}-\d{2}$/)
                .optional(),
            }),
          )
          .min(1)
          .max(500),
      )
      .output(z.object({ created: z.array(selectCertPayoutSchema) }))
      .handler(({ input, context }) => certService.markPayoutsReceived(input, context.session.user.id)),
    remove: protectedProcedure
      .input(z.object({ id: z.uuid() }))
      .output(z.object({ id: z.string() }))
      .handler(({ input, context }) => certService.removePayout(input.id, context.session.user.id)),
  },
  reports: {
    payouts: protectedProcedure
      .input(
        z
          .object({
            from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
            to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
            format: z.enum(["csv", "pdf", "xlsx"]),
          })
          .refine((value) => value.from <= value.to, {
            message: "From date must not be after to date.",
          }),
      )
      .output(
        z.object({
          fileName: z.string(),
          mimeType: z.string(),
          content: z.string(),
          encoding: z.enum(["text", "base64"]),
          rowCount: z.number().int(),
        }),
      )
      .handler(async ({ input, context }) => {
        const [certs, banks, holidays, rateChanges] = await Promise.all([
          certRepository.findAllByUser(context.session.user.id),
          bankRepository.findAll(),
          bankHolidayRepository.findAll(),
          certRateChangeRepository.findByUser(context.session.user.id),
        ]);
        const changesByCert = new Map<string, Array<{ effectiveOn: string; rateBps: number }>>();
        for (const change of rateChanges) {
          const list = changesByCert.get(change.certId) ?? [];
          list.push({ effectiveOn: change.effectiveOn, rateBps: change.rateBps });
          changesByCert.set(change.certId, list);
        }
        const report = buildPayoutReport({
          certs,
          banks,
          holidays: new Set(holidays.map((holiday) => holiday.date)),
          changesByCert,
          from: parseReportDate(input.from),
          to: parseReportDate(input.to),
          format: input.format,
        });
        if (report.rowCount === 0) {
          throw new ORPCError("BAD_REQUEST", { message: "No payouts in this period." });
        }
        return report;
      }),
  },
};
export type AppRouter = typeof appRouter;
export type AppRouterClient = RouterClient<typeof appRouter>;
