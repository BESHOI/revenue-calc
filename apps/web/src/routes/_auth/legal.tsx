import { Card, CardContent, CardHeader, CardTitle } from "@revenue-calc/ui/components/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@revenue-calc/ui/components/tabs";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { CalculatorIcon, ShieldCheckIcon } from "lucide-react";
import type { ReactNode } from "react";
import { z } from "zod";

import { m } from "@/paraglide/messages";

const legalTabs = ["privacy", "disclaimer", "calculations"] as const;
type LegalTab = (typeof legalTabs)[number];

function isLegalTab(value: string): value is LegalTab {
  return (legalTabs as ReadonlyArray<string>).includes(value);
}

const legalSearchSchema = z.object({
  tab: z.enum(legalTabs).optional().catch(undefined),
});

export const Route = createFileRoute("/_auth/legal")({
  component: RouteComponent,
  validateSearch: legalSearchSchema,
});

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-2">
      <h2 className="text-base font-semibold">{title}</h2>
      <div className="text-muted-foreground grid gap-2 text-sm leading-6">{children}</div>
    </section>
  );
}

function RouteComponent() {
  const { tab } = Route.useSearch();
  const navigate = useNavigate();
  const activeTab = tab ?? "privacy";

  return (
    <>
      <div>
        <h1 className="text-2xl font-bold">{m.legal_title()}</h1>
        <p className="text-muted-foreground text-sm">{m.legal_desc()}</p>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={(value: string) => {
          if (!isLegalTab(value)) {
            return;
          }
          void navigate({ to: "/legal", search: value === "privacy" ? {} : { tab: value }, replace: true });
        }}
        className="gap-4"
      >
        <TabsList>
          <TabsTrigger value="privacy">{m.legal_privacy()}</TabsTrigger>
          <TabsTrigger value="disclaimer">{m.legal_disclaimer()}</TabsTrigger>
          <TabsTrigger value="calculations">{m.legal_calculations()}</TabsTrigger>
        </TabsList>

        <TabsContent value="privacy">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheckIcon className="text-muted-foreground" />
                {m.legal_privacy()}
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-6">
              <Section title={m.legal_privacy_data()}>
                <p>{m.legal_privacy_data_desc()}</p>
                <p>{m.legal_privacy_auth_desc()}</p>
              </Section>
              <Section title={m.legal_privacy_use()}>
                <p>{m.legal_privacy_use_desc()}</p>
              </Section>
              <Section title={m.legal_privacy_retention()}>
                <p>{m.legal_privacy_retention_desc()}</p>
              </Section>
              <Section title={m.legal_privacy_rights()}>
                <p>{m.legal_privacy_rights_desc()}</p>
              </Section>
              <p className="text-muted-foreground text-xs">{m.legal_updated()}</p>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="disclaimer">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheckIcon className="text-muted-foreground" />
                {m.legal_disclaimer()}
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-6">
              <Section title={m.legal_disclaimer_financial()}>
                <p>{m.legal_disclaimer_financial_desc()}</p>
              </Section>
              <Section title={m.legal_disclaimer_accuracy()}>
                <p>{m.legal_disclaimer_accuracy_desc()}</p>
              </Section>
              <Section title={m.legal_disclaimer_liability()}>
                <p>{m.legal_disclaimer_liability_desc()}</p>
              </Section>
              <p className="text-muted-foreground text-xs">{m.legal_updated()}</p>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="calculations">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <CalculatorIcon className="text-muted-foreground" />
                {m.legal_calculations()}
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-6">
              <Section title={m.legal_calc_interest()}>
                <p>{m.legal_calc_interest_desc()}</p>
              </Section>
              <Section title={m.legal_calc_monthly()}>
                <p>{m.legal_calc_monthly_desc()}</p>
              </Section>
              <Section title={m.legal_calc_rates()}>
                <p>{m.legal_calc_rates_desc()}</p>
              </Section>
              <Section title={m.legal_calc_dashboard()}>
                <p>{m.legal_calc_dashboard_desc()}</p>
              </Section>
              <Section title={m.legal_calc_payouts()}>
                <p>{m.legal_calc_payouts_desc()}</p>
                <p className="text-xs">{m.legal_calc_holidays_last_updated()}</p>
              </Section>
              <Section title={m.legal_calc_rounding()}>
                <p>{m.legal_calc_rounding_desc()}</p>
              </Section>
              <Section title={m.legal_calc_actual()}>
                <p>{m.legal_calc_actual_desc()}</p>
              </Section>
              <Section title={m.legal_calc_switch()}>
                <p>{m.legal_calc_switch_desc()}</p>
              </Section>
              <Section title={m.legal_calc_limits()}>
                <ul className="list-disc space-y-2 ps-5">
                  <li>{m.legal_calc_limit_holidays()}</li>
                  <li>{m.legal_calc_limit_actual()}</li>
                  <li>{m.legal_calc_limit_estimates()}</li>
                  <li>{m.legal_calc_limit_rates()}</li>
                  <li>{m.legal_calc_limit_simple()}</li>
                  <li>{m.legal_calc_limit_rounding()}</li>
                </ul>
              </Section>
              <p className="text-muted-foreground text-xs">{m.legal_updated()}</p>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </>
  );
}
