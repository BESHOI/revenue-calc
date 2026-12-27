import { Button } from "@revenue-calc/ui/components/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@revenue-calc/ui/components/field";
import { Input } from "@revenue-calc/ui/components/input";
import { Spinner } from "@revenue-calc/ui/components/spinner";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { SwitchBreakdown } from "@/components/break-switch-card";
import type { BreakSwitchCert, BreakSwitchOffer, RedemptionPolicyRecord } from "@/lib/break-switch";
import { dateKey, evaluateCertSwitch, impliedRedemptionRateBps, quoteDerivationNote } from "@/lib/break-switch";
import { localDateKey } from "@/lib/cert-metrics";
import { formatPercentBps } from "@/lib/format";
import { m } from "@/paraglide/messages";
import { getLocale } from "@/paraglide/runtime";
import { client, orpc } from "@/utils/orpc";

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function CertificateSwitchPanel({
  cert,
  allRates,
  currentOffers,
  policies,
  savedBankIds,
  bankLabel,
  now,
  onSaved,
  onCancel,
}: {
  cert: BreakSwitchCert;
  allRates: Array<BreakSwitchOffer>;
  currentOffers: Array<BreakSwitchOffer>;
  policies: Array<RedemptionPolicyRecord>;
  savedBankIds: Set<string>;
  bankLabel: (bankId: string) => string;
  now: Date;
  onSaved?: () => void;
  onCancel?: () => void;
}) {
  const locale = getLocale();
  const queryClient = useQueryClient();
  const todayKey = localDateKey(now);
  const [ratePercent, setRatePercent] = useState(
    cert.redemptionRateBps !== null && cert.redemptionRateBps !== undefined ? String(cert.redemptionRateBps / 100) : "",
  );
  const [redemptionAmount, setRedemptionAmount] = useState("");
  const [penalty, setPenalty] = useState("");
  const [quoteDate, setQuoteDate] = useState(cert.redemptionQuotedAt ? dateKey(cert.redemptionQuotedAt) : todayKey);

  const effectiveQuoteDate = DATE_KEY_RE.test(quoteDate) ? quoteDate : todayKey;
  const parsedRate = Number(ratePercent);
  const directRateBps =
    ratePercent.trim() !== "" && Number.isFinite(parsedRate) && parsedRate >= 0 && parsedRate <= 100
      ? Math.round(parsedRate * 100)
      : null;
  const parsedAmount = Number(redemptionAmount);
  const parsedPenalty = Number(penalty);
  const derivedRateBps =
    directRateBps ??
    (redemptionAmount.trim() !== "" && Number.isFinite(parsedAmount) && parsedAmount >= 0
      ? impliedRedemptionRateBps({
          amount: cert.amount,
          rateBps: cert.rateBps,
          startedAt: cert.startedAt,
          asOf: effectiveQuoteDate,
          payout: cert.payout,
          rateChanges: cert.rateChanges,
          redemptionAmount: parsedAmount,
        })
      : penalty.trim() !== "" && Number.isFinite(parsedPenalty)
        ? impliedRedemptionRateBps({
            amount: cert.amount,
            rateBps: cert.rateBps,
            startedAt: cert.startedAt,
            asOf: effectiveQuoteDate,
            payout: cert.payout,
            rateChanges: cert.rateChanges,
            penalty: Math.abs(parsedPenalty),
          })
        : null);
  const hasInput = ratePercent.trim() !== "" || redemptionAmount.trim() !== "" || penalty.trim() !== "";
  const invalidInput = hasInput && (derivedRateBps === null || derivedRateBps === undefined);
  const note = quoteDerivationNote(cert, effectiveQuoteDate);

  const offerPool =
    savedBankIds.size > 0 ? currentOffers.filter((offer) => savedBankIds.has(offer.bankId)) : currentOffers;
  const evaluation = evaluateCertSwitch(
    { ...cert, redemptionRateBps: derivedRateBps ?? cert.redemptionRateBps ?? null },
    allRates,
    offerPool,
    policies,
    now,
  );

  const saveQuote = useMutation({
    mutationFn: (input: { redemptionRateBps: number | null; redemptionQuotedAt: Date | null }) =>
      client.certs.setRedemption({ id: cert.id, ...input }),
    onSuccess: async (_, variables) => {
      if (variables.redemptionRateBps === null || variables.redemptionRateBps === undefined) {
        setRatePercent("");
        setRedemptionAmount("");
        setPenalty("");
        setQuoteDate(todayKey);
      }
      toast.success(
        variables.redemptionRateBps === null || variables.redemptionRateBps === undefined
          ? m.redeem_clear_saved()
          : m.redeem_saved(),
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: orpc.certs.key() }),
        queryClient.invalidateQueries({ queryKey: orpc.activity.key() }),
      ]);
      onSaved?.();
    },
    onError: (error, variables) => {
      toast.error(
        error instanceof Error
          ? error.message
          : variables.redemptionRateBps === null || variables.redemptionRateBps === undefined
            ? m.redeem_clear_failed()
            : m.redeem_save_failed(),
      );
    },
  });

  const submit = () => {
    if (derivedRateBps === null || derivedRateBps === undefined) {
      return;
    }
    saveQuote.mutate({
      redemptionRateBps: derivedRateBps,
      redemptionQuotedAt: new Date(`${effectiveQuoteDate}T00:00:00.000Z`),
    });
  };

  return (
    <div className="grid gap-4">
      <div className="bg-muted/40 rounded-md border p-3 text-xs">
        <div className="font-medium">{m.redeem_how_to_title()}</div>
        <p className="text-muted-foreground mt-1">{m.redeem_how_to_desc()}</p>
        <p className="mt-1 text-amber-600 dark:text-amber-400">{m.redeem_how_to_warning()}</p>
      </div>

      <div className="rounded-md border p-3">
        <div className="text-sm font-medium">{m.redeem_quote_title()}</div>
        <p className="text-muted-foreground mt-1 text-xs">{m.redeem_quote_note()}</p>
        <FieldGroup className="mt-3 grid gap-3 sm:grid-cols-3">
          <Field>
            <FieldLabel htmlFor="redeem-rate">{m.redeem_rate()}</FieldLabel>
            <Input
              id="redeem-rate"
              type="number"
              min={0}
              max={100}
              step="0.01"
              value={ratePercent}
              onChange={(event) => {
                setRatePercent(event.target.value);
                setRedemptionAmount("");
                setPenalty("");
              }}
              aria-invalid={invalidInput}
            />
            <FieldDescription>{m.redeem_rate_help()}</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="redeem-amount">{m.redeem_amount()}</FieldLabel>
            <Input
              id="redeem-amount"
              type="number"
              min={0}
              step="0.01"
              value={redemptionAmount}
              onChange={(event) => {
                setRedemptionAmount(event.target.value);
                setRatePercent("");
                setPenalty("");
              }}
              aria-invalid={invalidInput}
            />
            <FieldDescription>{m.redeem_amount_help()}</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="redeem-penalty">{m.redeem_penalty()}</FieldLabel>
            <Input
              id="redeem-penalty"
              type="number"
              min={0}
              step="0.01"
              value={penalty}
              onChange={(event) => {
                setPenalty(event.target.value);
                setRatePercent("");
                setRedemptionAmount("");
              }}
              aria-invalid={invalidInput}
            />
            <FieldDescription>{m.redeem_penalty_help()}</FieldDescription>
          </Field>
        </FieldGroup>
        <FieldGroup className="mt-3">
          <Field>
            <FieldLabel htmlFor="redeem-date">{m.redeem_quote_date()}</FieldLabel>
            <Input
              id="redeem-date"
              type="date"
              value={quoteDate}
              onChange={(event) => setQuoteDate(event.target.value)}
              className="w-44"
            />
          </Field>
        </FieldGroup>
        <div className="mt-3 text-xs">
          {derivedRateBps !== null && derivedRateBps !== undefined ? (
            <p className="text-emerald-700 dark:text-emerald-400">
              {m.redeem_derived({ rate: formatPercentBps(derivedRateBps, locale) })}
              {note && (
                <span className="text-muted-foreground">
                  {" "}
                  ·{" "}
                  {m.redeem_derived_detail({
                    months: note.months,
                    interest: new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-EG", {
                      maximumFractionDigits: 2,
                    }).format(note.paidInterest),
                  })}
                </span>
              )}
            </p>
          ) : invalidInput ? (
            <p className="text-destructive">{m.redeem_derived_invalid()}</p>
          ) : (
            <p className="text-muted-foreground">{m.redeem_quote_note()}</p>
          )}
        </div>
      </div>

      <SwitchBreakdown evaluation={evaluation} bankLabel={bankLabel} now={now} />

      <div className="flex flex-wrap justify-end gap-2">
        {cert.redemptionRateBps !== null && cert.redemptionRateBps !== undefined && (
          <Button
            type="button"
            variant="outline"
            disabled={saveQuote.isPending}
            onClick={() => saveQuote.mutate({ redemptionRateBps: null, redemptionQuotedAt: null })}
          >
            {m.redeem_clear()}
          </Button>
        )}
        {onCancel && (
          <Button type="button" variant="outline" disabled={saveQuote.isPending} onClick={onCancel}>
            {m.common_cancel()}
          </Button>
        )}
        <Button
          type="button"
          disabled={derivedRateBps === null || derivedRateBps === undefined || saveQuote.isPending}
          onClick={submit}
        >
          {saveQuote.isPending && <Spinner data-icon="inline-start" />}
          {saveQuote.isPending ? m.redeem_saving() : m.redeem_save()}
        </Button>
      </div>
    </div>
  );
}
