import { Card, CardContent, CardHeader, CardTitle } from "@revenue-calc/ui/components/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@revenue-calc/ui/components/tabs";
import { createFileRoute } from "@tanstack/react-router";
import { ShieldCheckIcon } from "lucide-react";
import type { ReactNode } from "react";

import { m } from "@/paraglide/messages";

export const Route = createFileRoute("/_auth/legal")({
  component: RouteComponent,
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
  return (
    <>
      <div>
        <h1 className="text-2xl font-bold">{m.legal_title()}</h1>
        <p className="text-muted-foreground text-sm">{m.legal_desc()}</p>
      </div>

      <Tabs defaultValue="privacy" className="gap-4">
        <TabsList>
          <TabsTrigger value="privacy">{m.legal_privacy()}</TabsTrigger>
          <TabsTrigger value="disclaimer">{m.legal_disclaimer()}</TabsTrigger>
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
      </Tabs>
    </>
  );
}
