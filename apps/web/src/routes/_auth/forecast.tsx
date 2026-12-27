import { Button } from "@revenue-calc/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@revenue-calc/ui/components/card";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "@revenue-calc/ui/components/empty";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@revenue-calc/ui/components/field";
import { Input } from "@revenue-calc/ui/components/input";
import { Skeleton } from "@revenue-calc/ui/components/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@revenue-calc/ui/components/toggle-group";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ScaleIcon } from "lucide-react";
import { useState } from "react";

import { formatMoney } from "@/lib/cert-metrics";
import { formatOfferRate, formatTermMonths } from "@/lib/format";
import { annualizedRateBps, bestFixedOffer, bestVariableOffer } from "@/lib/offer-score";
import { useInflationBps } from "@/lib/use-inflation-bps";
import { m } from "@/paraglide/messages";
import { getLocale } from "@/paraglide/runtime";
import { orpc } from "@/utils/orpc";

export const Route = createFileRoute("/_auth/forecast")({
  component: RouteComponent,
});

type Risk = "conservative" | "balanced" | "aggressive";

const riskCushion: Record<Risk, number> = {
  conservative: 1,
  balanced: 0.5,
  aggressive: 0,
};

function ForecastSkeleton() {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-3 w-56" />
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="flex flex-col gap-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-8 w-full" />
            </div>
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-3 w-56" />
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-12 w-full" />
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

function RouteComponent() {
  const locale = getLocale();
  const banksQuery = useQuery(orpc.userBanks.list.queryOptions());
  const ratesQuery = useQuery(orpc.certRates.list.queryOptions());
  const inflationBps = useInflationBps();
  const loading = banksQuery.isPending || ratesQuery.isPending;
  const [principal, setPrincipal] = useState("100000");
  const [years, setYears] = useState("3");
  const [expected, setExpected] = useState<string | null>(null);
  const [risk, setRisk] = useState<Risk>("balanced");

  const savedBankIds = new Set((banksQuery.data ?? []).map((bank) => bank.id));
  const offers = (ratesQuery.data ?? []).filter((offer) => savedBankIds.has(offer.bankId));
  const fixed = bestFixedOffer(offers, inflationBps);
  const variable = bestVariableOffer(offers, inflationBps);

  const fixedRate = fixed ? annualizedRateBps(fixed) / 100 : 0;
  const variableCurrent = variable ? annualizedRateBps(variable) / 100 : 0;
  const expectedVariable = expected === null || expected === undefined ? variableCurrent : Number(expected) || 0;
  const amount = Number(principal) || 0;
  const term = Number(years) || 0;
  const fixedTotal = (amount * fixedRate * term) / 100;
  const variableTotal = (amount * expectedVariable * term) / 100;
  const breakEven = fixedRate;
  const required = breakEven + riskCushion[risk];
  const winner = expectedVariable >= required ? "variable" : "fixed";
  const currency = fixed?.currency ?? variable?.currency ?? "EGP";

  const riskOptions = [
    { value: "conservative", label: m.forecast_risk_conservative() },
    { value: "balanced", label: m.forecast_risk_balanced() },
    { value: "aggressive", label: m.forecast_risk_aggressive() },
  ] as const;

  const scenarioPresets = [
    { label: m.forecast_current(), value: variableCurrent },
    { label: "-1%", value: Math.max(0, variableCurrent - 1) },
    { label: "-2%", value: Math.max(0, variableCurrent - 2) },
    { label: m.forecast_break_even(), value: breakEven },
  ];

  return (
    <>
      <div>
        <h1 className="text-2xl font-bold">{m.forecast_title()}</h1>
        <p className="text-muted-foreground text-sm">{m.forecast_desc()}</p>
      </div>

      {loading ? (
        <ForecastSkeleton />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ScaleIcon className="text-muted-foreground" />
                {m.forecast_inputs()}
              </CardTitle>
              <CardDescription>{m.forecast_note()}</CardDescription>
            </CardHeader>
            <CardContent>
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="forecast-principal">{m.forecast_principal()}</FieldLabel>
                  <Input
                    id="forecast-principal"
                    name="principal"
                    type="number"
                    min={1000}
                    value={principal}
                    onChange={(event) => setPrincipal(event.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="forecast-years">{m.forecast_years()}</FieldLabel>
                  <Input
                    id="forecast-years"
                    name="years"
                    type="number"
                    min={1}
                    value={years}
                    onChange={(event) => setYears(event.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="forecast-expected">{m.forecast_expected_variable()}</FieldLabel>
                  <Input
                    id="forecast-expected"
                    name="expectedVariableRate"
                    type="number"
                    step="0.01"
                    value={expected ?? (variableCurrent || "")}
                    onChange={(event) => setExpected(event.target.value)}
                  />
                  <FieldDescription>{m.forecast_expected_help()}</FieldDescription>
                  <div className="flex flex-col gap-2">
                    <span className="text-muted-foreground text-xs">{m.forecast_presets()}</span>
                    <div className="flex flex-wrap gap-2">
                      {scenarioPresets.map((preset) => (
                        <Button
                          key={preset.label}
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setExpected(String(preset.value))}
                        >
                          {preset.label}
                        </Button>
                      ))}
                    </div>
                  </div>
                </Field>
              </FieldGroup>
              <FieldSet className="mt-4">
                <FieldLegend variant="label">{m.forecast_risk()}</FieldLegend>
                <ToggleGroup
                  value={[risk]}
                  onValueChange={(value) => {
                    const next = riskOptions.find((option) => option.value === value[0]);
                    if (next) {
                      setRisk(next.value);
                    }
                  }}
                >
                  {riskOptions.map((option) => (
                    <ToggleGroupItem key={option.value} value={option.value} size="sm">
                      {option.label}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </FieldSet>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{m.forecast_result()}</CardTitle>
              <CardDescription>{m.forecast_result_desc()}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4">
              {fixed || variable ? (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-md border p-3">
                      <div className="text-muted-foreground text-xs">{m.forecast_fixed_offer()}</div>
                      <div className="mt-1 font-semibold" dir="ltr">
                        {fixed ? formatOfferRate(fixed, locale) : "—"}
                      </div>
                      <div className="text-muted-foreground mt-1 text-xs">
                        {fixed ? formatTermMonths(fixed.termMonths) : ""}
                      </div>
                    </div>
                    <div className="rounded-md border p-3">
                      <div className="text-muted-foreground text-xs">{m.forecast_variable_offer()}</div>
                      <div className="mt-1 font-semibold" dir="ltr">
                        {variable ? formatOfferRate(variable, locale) : "—"}
                      </div>
                      <div className="text-muted-foreground mt-1 text-xs">
                        {variable ? formatTermMonths(variable.termMonths) : ""}
                      </div>
                    </div>
                  </div>

                  <div className="grid gap-2 text-sm">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-muted-foreground">{m.forecast_fixed_total()}</span>
                      <span className="font-semibold tabular-nums">{formatMoney(fixedTotal, currency, 2, locale)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-muted-foreground">{m.forecast_variable_total()}</span>
                      <span className="font-semibold tabular-nums">
                        {formatMoney(variableTotal, currency, 2, locale)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-muted-foreground">{m.forecast_break_even()}</span>
                      <span className="font-semibold tabular-nums">{breakEven.toFixed(2)}%</span>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-muted-foreground">{m.forecast_required()}</span>
                      <span className="font-semibold tabular-nums">{required.toFixed(2)}%</span>
                    </div>
                  </div>

                  <div className="rounded-md border p-3">
                    <div className="text-muted-foreground text-xs">{m.forecast_winner()}</div>
                    <div className="mt-1 text-lg font-semibold">
                      {winner === "fixed" ? m.forecast_winner_fixed() : m.forecast_winner_variable()}
                    </div>
                  </div>
                </>
              ) : (
                <Empty className="border">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <ScaleIcon />
                    </EmptyMedia>
                    <EmptyTitle>{m.forecast_no_offers()}</EmptyTitle>
                  </EmptyHeader>
                  <Button size="sm" variant="outline" nativeButton={false} render={<Link to="/banks" />}>
                    {m.common_browse_banks()}
                  </Button>
                </Empty>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </>
  );
}
