import { Badge } from "@revenue-calc/ui/components/badge";
import { Button } from "@revenue-calc/ui/components/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@revenue-calc/ui/components/card";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@revenue-calc/ui/components/carousel";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@revenue-calc/ui/components/empty";
import { Separator } from "@revenue-calc/ui/components/separator";
import { Skeleton } from "@revenue-calc/ui/components/skeleton";
import { Link } from "@tanstack/react-router";
import { ArrowLeftRightIcon, LockIcon, TrendingUpIcon } from "lucide-react";

import type { BreakSwitchCert, BreakSwitchOffer, RedemptionPolicyRecord, SwitchEvaluation } from "@/lib/break-switch";
import { evaluateCertSwitch, getSwitchTag } from "@/lib/break-switch";
import { formatMoney, rateAt } from "@/lib/cert-metrics";
import { formatIsoDate } from "@/lib/date";
import { formatOfferRate, formatPercentBps, formatRateType, shortCertificateName } from "@/lib/format";
import { m } from "@/paraglide/messages";
import { getLocale, getTextDirection } from "@/paraglide/runtime";

function confidenceLabel(evaluation: SwitchEvaluation) {
  if (!evaluation.policy) {
    return null;
  }
  if (evaluation.policy.confidence === "quote") {
    return m.switch_confidence_quote();
  }
  if (evaluation.policy.confidence === "published") {
    return m.switch_confidence_published();
  }
  return m.switch_confidence_estimate();
}

function statusLabel(evaluation: SwitchEvaluation) {
  if (evaluation.status === "switch") {
    return m.switch_status_switch();
  }
  if (evaluation.status === "locked") {
    return m.switch_status_locked();
  }
  if (evaluation.status === "needs_quote") {
    return m.switch_status_needs_quote();
  }
  if (evaluation.status === "no_offer") {
    return m.switch_status_no_offer();
  }
  if (evaluation.status === "matured") {
    return m.certs_status_matured();
  }
  if (evaluation.qualified && !evaluation.recommended) {
    return m.switch_status_confirm();
  }
  return m.switch_status_keep();
}

function statusVariant(evaluation: SwitchEvaluation) {
  if (evaluation.status === "switch") {
    return "default" as const;
  }
  if (evaluation.status === "keep" && evaluation.qualified) {
    return "secondary" as const;
  }
  return "outline" as const;
}

export function SwitchTagBadge({ evaluation }: { evaluation: SwitchEvaluation }) {
  const tag = getSwitchTag(evaluation);
  if (!tag) {
    return null;
  }

  if (tag === "switch") {
    return (
      <Badge className="h-5 px-1.5 text-[10px]">
        <TrendingUpIcon className="size-3" />
        {m.switch_status_switch()}
      </Badge>
    );
  }

  if (tag === "estimate") {
    return (
      <Badge
        variant="outline"
        className="h-5 border-amber-500/40 bg-amber-500/10 px-1.5 text-[10px] text-amber-700 dark:text-amber-400"
      >
        {m.switch_confidence_estimate()}
      </Badge>
    );
  }

  if (tag === "locked") {
    return (
      <Badge variant="outline" className="h-5 px-1.5 text-[10px]">
        <LockIcon className="size-3" />
        {m.switch_status_locked()}
      </Badge>
    );
  }

  return (
    <Badge variant="outline" className="h-5 px-1.5 text-[10px]">
      {m.switch_status_needs_quote()}
    </Badge>
  );
}

export function SwitchBreakdown({
  evaluation,
  bankLabel,
  now,
}: {
  evaluation: SwitchEvaluation;
  bankLabel: (bankId: string) => string;
  now: Date;
}) {
  const locale = getLocale();
  const { cert, policy, offer } = evaluation;
  const confidence = confidenceLabel(evaluation);
  const money = (value: number) => formatMoney(value, cert.currency, 2, locale);
  const currentRateBps = rateAt(
    { rateBps: cert.rateBps, startedAt: new Date(cert.startedAt), rateChanges: cert.rateChanges },
    now,
  );

  return (
    <div className="flex flex-col gap-3 rounded-md border p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-medium" title={cert.name}>
            {cert.name}
          </div>
          <div className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <span className="tabular-nums" dir="ltr">
              {formatPercentBps(currentRateBps, locale)}
            </span>
            <span>{m.switch_remaining_months({ count: evaluation.remainingMonths })}</span>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-1">
          <Badge variant={statusVariant(evaluation)} className="h-5 px-1.5 text-[10px]">
            {statusLabel(evaluation)}
          </Badge>
          {confidence && (
            <Badge variant="outline" className="h-5 px-1.5 text-[10px]">
              {confidence}
            </Badge>
          )}
        </div>
      </div>

      {evaluation.status === "needs_quote" && <p className="text-muted-foreground text-xs">{m.redeem_no_policy()}</p>}

      {evaluation.status === "locked" && evaluation.lockedUntil && (
        <p className="flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400">
          <LockIcon className="size-3.5" />
          {m.switch_locked_until({ date: formatIsoDate(evaluation.lockedUntil) })}
        </p>
      )}

      {evaluation.status === "no_offer" && <p className="text-muted-foreground text-xs">{m.switch_no_offer_desc()}</p>}

      {evaluation.cashBack !== null && evaluation.cashBack !== undefined && (
        <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-4">
          <div>
            <div className="text-muted-foreground">{m.switch_cash_back()}</div>
            <div className="font-semibold tabular-nums">{money(evaluation.cashBack)}</div>
          </div>
          <div>
            <div className="text-muted-foreground">{m.switch_penalty()}</div>
            <div className="font-semibold tabular-nums">{money(evaluation.penalty ?? 0)}</div>
          </div>
          <div>
            <div className="text-muted-foreground">{m.switch_break_even()}</div>
            <div className="font-semibold tabular-nums">
              {evaluation.breakEvenRateBps !== null && evaluation.breakEvenRateBps !== undefined
                ? formatPercentBps(evaluation.breakEvenRateBps, locale)
                : "—"}
            </div>
          </div>
          <div>
            <div className="text-muted-foreground">{m.switch_gain()}</div>
            <div
              className={`font-semibold tabular-nums ${
                evaluation.gain !== null && evaluation.gain !== undefined && evaluation.gain > 0
                  ? "text-emerald-600 dark:text-emerald-400"
                  : evaluation.gain !== null && evaluation.gain !== undefined && evaluation.gain < 0
                    ? "text-destructive"
                    : ""
              }`}
            >
              {evaluation.gain !== null && evaluation.gain !== undefined
                ? `${evaluation.gain > 0 ? "+" : ""}${money(evaluation.gain)}`
                : "—"}
            </div>
          </div>
        </div>
      )}

      {offer && (
        <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 border-t pt-2 text-xs">
          <ArrowLeftRightIcon className="size-3.5" />
          <span>{m.switch_new_offer()}:</span>
          <span className="text-foreground font-medium">{bankLabel(offer.bankId)}</span>
          <span>{offer.product}</span>
          <span className="tabular-nums" dir="ltr">
            {formatOfferRate(offer, locale)}
          </span>
          <span>{formatRateType(offer.rateType)}</span>
          {evaluation.newRateBps !== null &&
            evaluation.newRateBps !== undefined &&
            evaluation.newRateBps !== offer.rateBps && (
              <span className="tabular-nums" dir="ltr">
                ({formatPercentBps(evaluation.newRateBps, locale)} {m.switch_over_horizon()})
              </span>
            )}
        </div>
      )}

      {evaluation.keepValue !== null &&
        evaluation.keepValue !== undefined &&
        evaluation.switchValue !== null &&
        evaluation.switchValue !== undefined && (
          <div className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 border-t pt-2 text-xs">
            <span>
              {m.switch_keep_value()}:{" "}
              <span className="text-foreground tabular-nums">{money(evaluation.keepValue)}</span>
            </span>
            <span>
              {m.switch_switch_value()}:{" "}
              <span className="text-foreground tabular-nums">{money(evaluation.switchValue)}</span>
            </span>
            {policy && <span>{m.switch_rule_source({ source: policy.source })}</span>}
          </div>
        )}

      {evaluation.qualified && !evaluation.recommended && (
        <p className="text-[11px] text-amber-600 dark:text-amber-400">{m.switch_verify_quote_note()}</p>
      )}

      {policy?.confidence === "estimate" && (
        <p className="text-[11px] text-amber-600 dark:text-amber-400">{m.switch_estimate_note()}</p>
      )}
    </div>
  );
}

function SwitchOpportunityRow({
  evaluation,
  bankLabel,
  now,
}: {
  evaluation: SwitchEvaluation;
  bankLabel: (bankId: string) => string;
  now: Date;
}) {
  const locale = getLocale();
  const { cert, offer } = evaluation;
  const money = (value: number) => formatMoney(value, cert.currency, 0, locale);
  const currentRateBps = rateAt(
    { rateBps: cert.rateBps, startedAt: new Date(cert.startedAt), rateChanges: cert.rateChanges },
    now,
  );

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate text-sm font-medium" title={cert.name}>
              {shortCertificateName(cert.name)}
            </div>
            <div className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px]">
              <span className="tabular-nums">{formatMoney(cert.amount, cert.currency, 0, locale)}</span>
              <span aria-hidden>·</span>
              <span className="tabular-nums" dir="ltr">
                {formatPercentBps(currentRateBps, locale)}
              </span>
              <span aria-hidden>·</span>
              <span>{m.switch_remaining_months({ count: evaluation.remainingMonths })}</span>
            </div>
          </div>
          <SwitchTagBadge evaluation={evaluation} />
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-3">
        <div>
          <div className="text-muted-foreground text-[11px]">{m.switch_gain()}</div>
          <div
            className={`text-lg font-semibold tabular-nums ${
              evaluation.gain !== null && evaluation.gain !== undefined && evaluation.gain > 0
                ? "text-emerald-600 dark:text-emerald-400"
                : evaluation.gain !== null && evaluation.gain !== undefined && evaluation.gain < 0
                  ? "text-destructive"
                  : ""
            }`}
          >
            {evaluation.gain !== null && evaluation.gain !== undefined
              ? `${evaluation.gain > 0 ? "+" : ""}${money(evaluation.gain)}`
              : "—"}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 text-[11px]">
          <div>
            <div className="text-muted-foreground">{m.switch_break_even()}</div>
            <div className="font-semibold tabular-nums">
              {evaluation.breakEvenRateBps !== null && evaluation.breakEvenRateBps !== undefined
                ? formatPercentBps(evaluation.breakEvenRateBps, locale)
                : "—"}
            </div>
          </div>
          <div>
            <div className="text-muted-foreground">{m.switch_cash_back()}</div>
            <div className="font-semibold tabular-nums">
              {evaluation.cashBack !== null && evaluation.cashBack !== undefined ? money(evaluation.cashBack) : "—"}
            </div>
          </div>
        </div>

        {offer && (
          <div className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-[11px]">
            <ArrowLeftRightIcon className="size-3.5 shrink-0" />
            <span className="truncate">
              <span className="text-foreground font-medium">{bankLabel(offer.bankId)}</span>
              {" · "}
              <span className="tabular-nums" dir="ltr">
                {formatOfferRate(offer, locale)}
              </span>{" "}
              {formatRateType(offer.rateType)}
            </span>
          </div>
        )}

        <Separator />

        <Button
          size="sm"
          variant="outline"
          className="w-full"
          nativeButton={false}
          render={<Link to="/certificates/$certId" params={{ certId: cert.id }} />}
        >
          {m.switch_open_certificate()}
        </Button>
      </CardContent>
    </Card>
  );
}

export function SwitchOpportunitiesCard({
  certs,
  allRates,
  currentOffers,
  policies,
  savedBankIds,
  bankLabel,
  pending,
  now,
}: {
  certs: Array<BreakSwitchCert>;
  allRates: Array<BreakSwitchOffer>;
  currentOffers: Array<BreakSwitchOffer>;
  policies: Array<RedemptionPolicyRecord>;
  savedBankIds: Set<string>;
  bankLabel: (bankId: string) => string;
  pending: boolean;
  now: Date;
}) {
  const dir = getTextDirection();
  const active = certs.filter((cert) => new Date(cert.matureAt).getTime() > now.getTime());
  const offerPool =
    savedBankIds.size > 0 ? currentOffers.filter((offer) => savedBankIds.has(offer.bankId)) : currentOffers;
  const evaluations = active
    .map((cert) => evaluateCertSwitch(cert, allRates, offerPool, policies, now))
    .filter((evaluation) => evaluation.qualified)
    .sort((left, right) => (right.gain ?? -Infinity) - (left.gain ?? -Infinity));
  const showControls = pending || evaluations.length > 0;

  return (
    <Carousel dir={dir} opts={{ align: "start", direction: dir }}>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <TrendingUpIcon className="text-muted-foreground" />
            {m.dash_switch_title()}
          </CardTitle>
          <CardDescription className="text-pretty">{m.dash_switch_desc()}</CardDescription>
          <CardAction className="flex flex-wrap items-center justify-end gap-2">
            {showControls && (
              <>
                <CarouselPrevious className="static inset-auto my-0" />
                <CarouselNext className="static inset-auto my-0" />
              </>
            )}
            <Button
              size="sm"
              variant="outline"
              nativeButton={false}
              render={<Link to="/certificates" search={{ switch: "switchable" }} />}
            >
              {m.dash_switch_view()}
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent>
          {pending ? (
            <div className="grid gap-4 px-1 py-1 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 3 }).map((_, index) => (
                <Skeleton key={index} className="h-64 w-full" />
              ))}
            </div>
          ) : evaluations.length > 0 ? (
            <CarouselContent className="items-start px-1 py-1">
              {evaluations.map((evaluation) => (
                <CarouselItem key={evaluation.cert.id} className="sm:basis-1/2 lg:basis-1/3">
                  <SwitchOpportunityRow evaluation={evaluation} bankLabel={bankLabel} now={now} />
                </CarouselItem>
              ))}
            </CarouselContent>
          ) : (
            <Empty className="border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <TrendingUpIcon />
                </EmptyMedia>
                <EmptyTitle>{m.dash_switch_empty_title()}</EmptyTitle>
                <EmptyDescription>{m.dash_switch_empty()}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </CardContent>
      </Card>
    </Carousel>
  );
}
