import { Button } from "@revenue-calc/ui/components/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@revenue-calc/ui/components/card";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "@revenue-calc/ui/components/empty";
import { Skeleton } from "@revenue-calc/ui/components/skeleton";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ArrowUpRightIcon,
  CalendarClockIcon,
  CalendarIcon,
  CalendarRangeIcon,
  LandmarkIcon,
  MinusIcon,
  NewspaperIcon,
  RefreshCwIcon,
  TrendingUpIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { BankLogo } from "@/components/bank-logo";
import { SwitchOpportunitiesCard } from "@/components/break-switch-card";
import { useMarketOverview } from "@/hooks/use-market-overview";
import { bankDisplayName } from "@/lib/bank-names";
import { HISTORICAL_RATE_SOURCE } from "@/lib/break-switch";
import {
  accrualSummary,
  addDays,
  formatMoney,
  formatPiastres,
  payoutSummary,
  percentChange,
  piastresToEgp,
  sortCurrencyTotals,
  upcomingPayouts,
} from "@/lib/cert-metrics";
import { formatDate } from "@/lib/date";
import { formatOfferRate, shortCertificateName } from "@/lib/format";
import { bestFixedOffer, bestVariableOffer } from "@/lib/offer-score";
import { inflationBpsFromText } from "@/lib/use-inflation-bps";
import { useMidnight } from "@/lib/use-midnight";
import { m } from "@/paraglide/messages";
import { getLocale } from "@/paraglide/runtime";
import { orpc } from "@/utils/orpc";

export const Route = createFileRoute("/_auth/dashboard")({
  component: RouteComponent,
});

const cardGradients = {
  earnings: "bg-linear-to-br from-emerald-500/15 via-card to-card",
  month: "bg-linear-to-br from-indigo-500/15 via-card to-card",
  lastMonth: "bg-linear-to-br from-sky-500/15 via-card to-card",
  tomorrow: "bg-linear-to-br from-teal-500/15 via-card to-card",
  banks: "bg-linear-to-br from-blue-500/15 via-card to-card",
  centralBank: "bg-linear-to-br from-amber-500/15 via-card to-card",
  payouts: "bg-linear-to-br from-violet-500/15 via-card to-card",
  news: "bg-linear-to-br from-cyan-500/15 via-card to-card",
};

type CurrencyTotal = [string, number];

function monthRangeLabel(date: Date, locale: string) {
  const month = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-US", { month: "short" }).format(date);
  const numberFormat = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US");
  const days = (value: number) => numberFormat.format(value);
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  return `${month} ${days(1)}–${days(lastDay)}`;
}

function TrendLine({ change, label }: { change: number | null; label: string }) {
  if (change === null || change === undefined) {
    return (
      <div className="text-muted-foreground mt-1 flex items-center gap-1 text-[10px]">
        <MinusIcon className="size-3" />
        <span>{label}</span>
      </div>
    );
  }

  const stable = Math.abs(change) < 0.05;
  const Icon = stable ? MinusIcon : change > 0 ? ArrowUpIcon : ArrowDownIcon;
  const tone = stable
    ? "text-muted-foreground"
    : change > 0
      ? "text-emerald-600 dark:text-emerald-400"
      : "text-destructive";

  return (
    <div className={`mt-1 flex items-center gap-1 text-[10px] ${tone}`}>
      <Icon className="size-3" />
      <span>{stable ? m.dash_stable() : `${change > 0 ? "+" : ""}${change.toFixed(1)}%`}</span>
      <span className="text-muted-foreground">{label}</span>
    </div>
  );
}

type AccrualCardProps = {
  title: string;
  description: string;
  icon: ReactNode;
  gradient: string;
  values: Array<CurrencyTotal>;
  pending: boolean;
  trend?: { change: number | null; label: string };
  empty?: ReactNode;
};

function AccrualCard({ title, description, icon, gradient, values, pending, trend, empty }: AccrualCardProps) {
  const locale = getLocale();

  return (
    <Card className={gradient}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          {icon}
          {title}
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        {pending ? (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-8 w-32" />
            <Skeleton className="h-3 w-24" />
          </div>
        ) : values.length > 0 ? (
          <div className="flex flex-col gap-2">
            {values.map(([currency, amount]) => (
              <div key={currency}>
                <div className="text-2xl font-semibold tabular-nums">{formatMoney(amount, currency, 2, locale)}</div>
                {values.length === 1 && trend && <TrendLine change={trend.change} label={trend.label} />}
              </div>
            ))}
          </div>
        ) : (
          (empty ?? <span className="text-muted-foreground text-sm">—</span>)
        )}
      </CardContent>
    </Card>
  );
}

function trendFor(current: Map<string, number>, previous: Map<string, number>) {
  if (current.size !== 1) {
    return null;
  }
  const currency = [...current.keys()][0];
  return currency ? percentChange(current.get(currency), previous.get(currency)) : null;
}

function toEgpMap(map: Map<string, number>) {
  return new Map([...map.entries()].map(([currency, amount]) => [currency, piastresToEgp(amount)]));
}

function RouteComponent() {
  const locale = getLocale();
  const { session } = Route.useRouteContext();
  const userName = session.data?.user?.name?.trim() || session.data?.user?.email || "";
  const queryClient = useQueryClient();
  const certsQuery = useQuery(orpc.certs.list.queryOptions());
  const banksQuery = useQuery(orpc.userBanks.list.queryOptions());
  const allBanksQuery = useQuery(orpc.banks.list.queryOptions());
  const allRatesQuery = useQuery(orpc.certRates.list.queryOptions({ input: { includeHistorical: true } }));
  const policiesQuery = useQuery(orpc.redemptionPolicies.list.queryOptions());
  const holidaysQuery = useQuery(orpc.bankHolidays.list.queryOptions());
  const actualPayoutsQuery = useQuery(orpc.payouts.list.queryOptions());
  const marketQuery = useMarketOverview();

  const banks = banksQuery.data ?? [];
  const bankById = new Map((allBanksQuery.data ?? []).map((bank) => [bank.id, bank]));
  const holidays = new Set((holidaysQuery.data ?? []).map((holiday) => holiday.date));
  const certs = (certsQuery.data ?? []).map((cert) => ({
    ...cert,
    payoutDateRule: cert.bankId ? (bankById.get(cert.bankId)?.payoutDateRule ?? null) : null,
  }));
  const bankNames = new Map((allBanksQuery.data ?? []).map((bank) => [bank.id, bankDisplayName(bank, locale)]));
  const savedBankIds = new Set(banks.map((bank) => bank.id));
  const bankLabel = (bankId: string) => bankNames.get(bankId) ?? bankId;
  const currentOffers = (allRatesQuery.data ?? []).filter((rate) => rate.source !== HISTORICAL_RATE_SOURCE);
  const market = marketQuery.data;
  const now = useMidnight();
  const inflationBps = inflationBpsFromText(market?.stats.headlineInflation);
  const actualPayouts = (actualPayoutsQuery.data ?? []).map((payout) => ({
    certId: payout.certId,
    dueOn: payout.dueOn,
    receivedAt: payout.receivedAt,
    amountPiastres: payout.amountPiastres,
    currency: payout.currency,
    kind: payout.kind,
  }));
  const payoutsSummary = payoutSummary(certs, now, actualPayouts, holidays);
  const accrual = accrualSummary(certs, now);
  const todayEarnings = sortCurrencyTotals(toEgpMap(payoutsSummary.today));
  const monthEarnings = sortCurrencyTotals(accrual.month);
  const lastMonthEarnings = sortCurrencyTotals(accrual.previousMonth);
  const tomorrowEarnings = sortCurrencyTotals(toEgpMap(payoutsSummary.tomorrow));
  const currentMonthRange = monthRangeLabel(now, locale);
  const lastMonthRange = monthRangeLabel(new Date(now.getFullYear(), now.getMonth() - 1, 1), locale);
  const zero = formatMoney(0, certs[0]?.currency ?? "EGP", 2, locale);
  const upcoming = upcomingPayouts(certs, now, addDays(now, 7), holidays, actualPayouts).slice(0, 5);

  const offersByBank = new Map<string, typeof currentOffers>();
  for (const rate of currentOffers) {
    const offers = offersByBank.get(rate.bankId) ?? [];
    offers.push(rate);
    offersByBank.set(rate.bankId, offers);
  }

  const bestFixedByBank = new Map<string, (typeof currentOffers)[number]>();
  const bestVariableByBank = new Map<string, (typeof currentOffers)[number]>();
  for (const [bankId, offers] of offersByBank) {
    const fixed = bestFixedOffer(offers, inflationBps);
    const variable = bestVariableOffer(offers, inflationBps);
    if (fixed) {
      bestFixedByBank.set(bankId, fixed);
    }
    if (variable) {
      bestVariableByBank.set(bankId, variable);
    }
  }

  const marketStats = [
    { label: m.market_deposit(), value: market?.stats.deposit },
    { label: m.market_lending(), value: market?.stats.lending },
    { label: m.market_main_operation(), value: market?.stats.mainOperation },
    { label: m.market_headline_inflation(), value: market?.stats.headlineInflation },
  ];

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{userName ? m.dashboard_welcome({ name: userName }) : m.dash_title()}</h1>
          <p className="text-muted-foreground text-sm">{m.dash_desc()}</p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={queryClient.isFetching() > 0}
          onClick={() => void queryClient.invalidateQueries()}
        >
          <RefreshCwIcon />
          {m.dash_refresh()}
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <AccrualCard
          title={m.dash_today()}
          description={m.dash_today_desc()}
          icon={<TrendingUpIcon className="text-muted-foreground" />}
          gradient={cardGradients.earnings}
          values={todayEarnings}
          pending={certsQuery.isPending || holidaysQuery.isPending || actualPayoutsQuery.isPending}
          trend={{ change: trendFor(payoutsSummary.today, payoutsSummary.yesterday), label: m.dash_vs_yesterday() }}
          empty={<div className="text-2xl font-semibold tabular-nums">{zero}</div>}
        />

        <AccrualCard
          title={m.dash_tomorrow()}
          description={m.dash_tomorrow_desc()}
          icon={<ArrowUpRightIcon className="text-muted-foreground" />}
          gradient={cardGradients.tomorrow}
          values={tomorrowEarnings}
          pending={certsQuery.isPending}
          trend={{ change: trendFor(payoutsSummary.tomorrow, payoutsSummary.today), label: m.dash_vs_today() }}
          empty={<div className="text-2xl font-semibold tabular-nums">{zero}</div>}
        />

        <AccrualCard
          title={m.dash_month()}
          description={m.dash_month_desc({ range: currentMonthRange })}
          icon={<CalendarRangeIcon className="text-muted-foreground" />}
          gradient={cardGradients.month}
          values={monthEarnings}
          pending={certsQuery.isPending}
          trend={{
            change: trendFor(accrual.month, accrual.previousMonth),
            label: m.dash_vs_last_month(),
          }}
          empty={<div className="text-2xl font-semibold tabular-nums">{zero}</div>}
        />

        <AccrualCard
          title={m.dash_last_month()}
          description={m.dash_last_month_desc({ range: lastMonthRange })}
          icon={<CalendarIcon className="text-muted-foreground" />}
          gradient={cardGradients.lastMonth}
          values={lastMonthEarnings}
          pending={certsQuery.isPending}
          trend={{
            change: trendFor(accrual.previousMonth, accrual.monthBeforeLast),
            label: m.dash_vs_month_before_last(),
          }}
          empty={<div className="text-2xl font-semibold tabular-nums">{zero}</div>}
        />
      </div>

      <SwitchOpportunitiesCard
        certs={certs}
        allRates={allRatesQuery.data ?? []}
        currentOffers={currentOffers}
        policies={policiesQuery.data ?? []}
        savedBankIds={savedBankIds}
        bankLabel={bankLabel}
        pending={
          certsQuery.isPending ||
          banksQuery.isPending ||
          allBanksQuery.isPending ||
          allRatesQuery.isPending ||
          policiesQuery.isPending
        }
        now={now}
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className={cardGradients.banks}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <LandmarkIcon className="text-muted-foreground" />
              {m.dash_your_banks()}
            </CardTitle>
            <CardDescription>{m.dash_your_banks_desc()}</CardDescription>
            <CardAction>
              <Link to="/banks" className="text-muted-foreground text-xs hover:underline">
                {m.dash_manage()}
              </Link>
            </CardAction>
          </CardHeader>
          <CardContent>
            {banksQuery.isPending ? (
              <div className="flex flex-col gap-3">
                {Array.from({ length: 4 }).map((_, index) => (
                  <div key={index} className="flex items-center gap-3">
                    <Skeleton className="size-8 rounded-md" />
                    <div className="flex flex-1 flex-col gap-1.5">
                      <Skeleton className="h-3 w-32" />
                      <Skeleton className="h-2.5 w-16" />
                    </div>
                    <Skeleton className="h-3 w-10" />
                  </div>
                ))}
              </div>
            ) : banks.length > 0 ? (
              <ul className="divide-y">
                {banks.slice(0, 4).map((bank) => {
                  const fixed = bestFixedByBank.get(bank.id);
                  const variable = bestVariableByBank.get(bank.id);
                  return (
                    <li key={bank.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                      <BankLogo bank={bank} className="size-8" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium">{bankDisplayName(bank, locale)}</div>
                        <div className="text-muted-foreground text-xs">{bank.shortName}</div>
                      </div>
                      <div className="flex shrink-0 flex-col gap-1 text-right text-xs">
                        {fixed && (
                          <div className="flex items-center justify-end gap-2">
                            <span className="text-muted-foreground">{m.rate_type_fixed()}</span>
                            <span className="font-semibold tabular-nums" dir="ltr">
                              {formatOfferRate(fixed, locale)}
                            </span>
                          </div>
                        )}
                        {variable && (
                          <div className="flex items-center justify-end gap-2">
                            <span className="text-muted-foreground">{m.rate_type_variable()}</span>
                            <span className="font-semibold tabular-nums" dir="ltr">
                              {formatOfferRate(variable, locale)}
                            </span>
                          </div>
                        )}
                        {!fixed && !variable && <span className="text-muted-foreground">{m.common_no_offers()}</span>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <Empty className="border">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <LandmarkIcon />
                  </EmptyMedia>
                  <EmptyTitle>{m.dash_no_saved_banks()}</EmptyTitle>
                </EmptyHeader>
                <Button size="sm" variant="outline" nativeButton={false} render={<Link to="/banks" />}>
                  {m.dash_browse_banks()}
                </Button>
              </Empty>
            )}
          </CardContent>
        </Card>

        <Card className={cardGradients.centralBank}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <LandmarkIcon className="text-muted-foreground" />
              {m.dash_central_bank()}
            </CardTitle>
            <CardDescription>{m.dash_central_bank_desc()}</CardDescription>
            <CardAction>
              <a
                href={locale === "ar" ? "https://www.cbe.org.eg/ar" : "https://www.cbe.org.eg/en"}
                target="_blank"
                rel="noreferrer"
                className="text-muted-foreground text-xs hover:underline"
              >
                {m.dash_source()}
              </a>
            </CardAction>
          </CardHeader>
          <CardContent>
            {marketQuery.isPending ? (
              <div className="grid grid-cols-2 gap-3">
                {Array.from({ length: 4 }).map((_, index) => (
                  <div key={index} className="flex flex-col gap-1.5">
                    <Skeleton className="h-2.5 w-24" />
                    <Skeleton className="h-6 w-16" />
                  </div>
                ))}
              </div>
            ) : market ? (
              <div className="grid grid-cols-2 gap-3">
                {marketStats.map((item) => (
                  <div key={item.label}>
                    <div className="text-muted-foreground text-[10px]">{item.label}</div>
                    <div className="mt-0.5 text-lg font-semibold tabular-nums">{item.value ?? "—"}</div>
                  </div>
                ))}
              </div>
            ) : (
              <Empty className="border">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <LandmarkIcon />
                  </EmptyMedia>
                  <EmptyTitle>{m.dash_market_unavailable()}</EmptyTitle>
                </EmptyHeader>
              </Empty>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className={cardGradients.payouts}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CalendarClockIcon className="text-muted-foreground" />
              {m.dash_upcoming()}
            </CardTitle>
            <CardDescription>{m.dash_upcoming_desc()}</CardDescription>
          </CardHeader>
          <CardContent>
            {certsQuery.isPending ? (
              <div className="flex flex-col gap-4">
                {Array.from({ length: 3 }).map((_, index) => (
                  <div key={index} className="flex items-start justify-between gap-3">
                    <div className="flex flex-1 flex-col gap-1.5">
                      <Skeleton className="h-3 w-40" />
                      <Skeleton className="h-2.5 w-28" />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Skeleton className="h-3 w-24" />
                      <Skeleton className="h-2.5 w-16" />
                    </div>
                  </div>
                ))}
              </div>
            ) : upcoming.length > 0 ? (
              <ul className="divide-y">
                {upcoming.map((payout) => (
                  <li
                    key={`${payout.id ?? payout.name}-${payout.date.toISOString()}-${payout.kind}`}
                    className="py-3 first:pt-0 last:pb-0"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium" title={payout.name}>
                          {shortCertificateName(payout.name)}
                        </div>
                        <div className="text-muted-foreground mt-0.5 text-xs">{formatDate(payout.date, locale)}</div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="text-sm font-semibold tabular-nums">
                          {formatPiastres(payout.amountPiastres, payout.currency, locale)}
                        </div>
                        <div className="text-muted-foreground mt-0.5 text-[10px]">
                          {payout.kind === "maturity" ? m.dash_maturity_payout() : m.dash_interest_payout()}
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty className="border">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <CalendarClockIcon />
                  </EmptyMedia>
                  <EmptyTitle>{m.dash_no_upcoming()}</EmptyTitle>
                </EmptyHeader>
                <Button size="sm" variant="outline" nativeButton={false} render={<Link to="/certificates" />}>
                  {m.dash_view_certs()}
                </Button>
              </Empty>
            )}
          </CardContent>
        </Card>

        <Card className={cardGradients.news}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <NewspaperIcon className="text-muted-foreground" />
              {m.dash_economic_news()}
            </CardTitle>
            <CardDescription>{m.dash_news_desc()}</CardDescription>
          </CardHeader>
          <CardContent>
            {marketQuery.isPending ? (
              <div className="flex flex-col gap-4">
                {Array.from({ length: 3 }).map((_, index) => (
                  <div key={index} className="flex flex-col gap-1.5">
                    <Skeleton className="h-3 w-full" />
                    <Skeleton className="h-2.5 w-2/3" />
                  </div>
                ))}
              </div>
            ) : market && market.news.length > 0 ? (
              <ul className="divide-y">
                {market.news.map((item) => (
                  <li key={item.url} className="py-3 first:pt-0 last:pb-0">
                    <a href={item.url} target="_blank" rel="noreferrer" className="text-sm font-medium hover:underline">
                      {item.title}
                    </a>
                    <div className="text-muted-foreground mt-1 text-xs">
                      {item.date} · {m.cbe_name()}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty className="border">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <NewspaperIcon />
                  </EmptyMedia>
                  <EmptyTitle>{m.dash_no_updates()}</EmptyTitle>
                </EmptyHeader>
                <Button
                  size="sm"
                  variant="outline"
                  nativeButton={false}
                  render={
                    <a
                      href={
                        locale === "ar"
                          ? "https://www.cbe.org.eg/ar/news-publications/news"
                          : "https://www.cbe.org.eg/en/news-publications/news"
                      }
                      target="_blank"
                      rel="noreferrer"
                    />
                  }
                >
                  {m.dash_open_cbe()}
                </Button>
              </Empty>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
