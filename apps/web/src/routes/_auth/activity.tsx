import { Button } from "@revenue-calc/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@revenue-calc/ui/components/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@revenue-calc/ui/components/empty";
import { Skeleton } from "@revenue-calc/ui/components/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@revenue-calc/ui/components/tabs";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { HistoryIcon, ReceiptTextIcon } from "lucide-react";
import { useState } from "react";

import { DataPagination } from "@/components/data-pagination";
import { formatMoney, upcomingPayouts } from "@/lib/cert-metrics";
import { formatDate, formatDateTime } from "@/lib/date";
import { shortCertificateName } from "@/lib/format";
import { PAGE_SIZE } from "@/lib/pagination";
import { useMidnight } from "@/lib/use-midnight";
import { m } from "@/paraglide/messages";
import { getLocale } from "@/paraglide/runtime";
import { orpc } from "@/utils/orpc";

export const Route = createFileRoute("/_auth/activity")({
  component: RouteComponent,
});

function snapshotName(value: unknown, fallback: string) {
  if (value && typeof value === "object" && "name" in value && typeof value.name === "string") return value.name;
  return fallback;
}

function ActivityRowsSkeleton() {
  return (
    <div className="grid gap-3 py-3">
      {[0, 1, 2].map((row) => (
        <Skeleton key={row} className="h-10 w-full" />
      ))}
    </div>
  );
}

function ActivityError({ onRetry, pending }: { onRetry: () => void; pending: boolean }) {
  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyTitle>{m.common_error()}</EmptyTitle>
        <EmptyDescription>{m.common_try_again()}</EmptyDescription>
      </EmptyHeader>
      <Button type="button" size="sm" variant="outline" disabled={pending} onClick={onRetry}>
        {m.common_retry()}
      </Button>
    </Empty>
  );
}

function RouteComponent() {
  const locale = getLocale();
  const now = useMidnight();
  const queryClient = useQueryClient();
  const [changesPage, setChangesPage] = useState(1);
  const [changesPageSize, setChangesPageSize] = useState(PAGE_SIZE);
  const [payoutPage, setPayoutPage] = useState(1);
  const [payoutPageSize, setPayoutPageSize] = useState(PAGE_SIZE);
  const activityQuery = useQuery(
    orpc.activity.list.queryOptions({ input: { page: changesPage, pageSize: changesPageSize } }),
  );
  const certsQuery = useQuery(orpc.certs.list.queryOptions());
  const banksQuery = useQuery(orpc.banks.list.queryOptions());
  const bankById = new Map((banksQuery.data ?? []).map((bank) => [bank.id, bank]));
  const certs = (certsQuery.data ?? []).map((cert) => ({
    ...cert,
    payoutDateRule: cert.bankId ? (bankById.get(cert.bankId)?.payoutDateRule ?? null) : null,
  }));
  const from = new Date(now.getFullYear(), now.getMonth() - 6, 1);
  const to = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const payouts = upcomingPayouts(certs, from, to).reverse();
  const changes = activityQuery.data?.items ?? [];
  const payoutTotalPages = Math.max(1, Math.ceil(payouts.length / payoutPageSize));
  const payoutCurrentPage = Math.min(payoutPage, payoutTotalPages);
  const pagePayouts = payouts.slice((payoutCurrentPage - 1) * payoutPageSize, payoutCurrentPage * payoutPageSize);
  const changesTotalPages = Math.max(1, Math.ceil((activityQuery.data?.total ?? 0) / changesPageSize));
  const prefetchPage = (nextPage: number) => {
    if (nextPage < 1 || nextPage > changesTotalPages) return;
    queryClient.prefetchQuery(
      orpc.activity.list.queryOptions({ input: { page: nextPage, pageSize: changesPageSize } }),
    );
  };

  return (
    <>
      <div>
        <h1 className="text-2xl font-bold">{m.activity_title()}</h1>
        <p className="text-muted-foreground text-sm">{m.activity_desc()}</p>
      </div>

      <Tabs defaultValue="payouts" className="gap-4">
        <TabsList>
          <TabsTrigger value="payouts">{m.activity_payouts()}</TabsTrigger>
          <TabsTrigger value="changes">{m.activity_changes()}</TabsTrigger>
        </TabsList>

        <TabsContent value="payouts">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ReceiptTextIcon className="text-muted-foreground" />
                {m.activity_payouts()}
              </CardTitle>
              <CardDescription>{m.activity_payouts_desc()}</CardDescription>
            </CardHeader>
            <CardContent>
              {certsQuery.isPending || banksQuery.isPending ? (
                <ActivityRowsSkeleton />
              ) : certsQuery.isError || banksQuery.isError ? (
                <ActivityError
                  onRetry={() => {
                    void certsQuery.refetch();
                    void banksQuery.refetch();
                  }}
                  pending={certsQuery.isFetching || banksQuery.isFetching}
                />
              ) : payouts.length > 0 ? (
                <>
                  <ul className="divide-y">
                    {pagePayouts.map((payout) => (
                      <li
                        key={`${payout.id ?? payout.name}-${payout.date.toISOString()}-${payout.kind}`}
                        className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium" title={payout.name}>
                            {shortCertificateName(payout.name)}
                          </div>
                          <div className="text-muted-foreground mt-0.5 text-xs">
                            {formatDate(payout.date, locale)} ·{" "}
                            {payout.kind === "maturity" ? m.activity_maturity() : m.activity_interest()}
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div className="text-sm font-semibold tabular-nums">
                            {formatMoney(payout.amount, payout.currency, 2, locale)}
                          </div>
                          <div className="text-muted-foreground mt-0.5 text-[10px]">
                            {payout.date.getTime() <= now.getTime() ? m.activity_expected() : m.activity_scheduled()}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-4">
                    <DataPagination
                      page={payoutCurrentPage}
                      totalPages={payoutTotalPages}
                      pageSize={payoutPageSize}
                      onPageChange={setPayoutPage}
                      onPageSizeChange={setPayoutPageSize}
                    />
                  </div>
                </>
              ) : (
                <Empty className="border">
                  <EmptyHeader>
                    <EmptyTitle>{m.activity_no_payouts()}</EmptyTitle>
                    <EmptyDescription>{m.activity_no_payouts_desc()}</EmptyDescription>
                  </EmptyHeader>
                </Empty>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="changes">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <HistoryIcon className="text-muted-foreground" />
                {m.activity_changes()}
              </CardTitle>
              <CardDescription>{m.activity_changes_desc()}</CardDescription>
            </CardHeader>
            <CardContent>
              {activityQuery.isPending ? (
                <ActivityRowsSkeleton />
              ) : activityQuery.isError ? (
                <ActivityError onRetry={() => activityQuery.refetch()} pending={activityQuery.isFetching} />
              ) : changes.length > 0 ? (
                <ul className="divide-y">
                  {changes.map((event) => (
                    <li key={event.id} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                      <div className="min-w-0">
                        <div
                          className="truncate text-sm font-medium"
                          title={snapshotName(event.after ?? event.before, event.entityId)}
                        >
                          {shortCertificateName(snapshotName(event.after ?? event.before, event.entityId))}
                        </div>
                        <div className="text-muted-foreground mt-0.5 text-xs">
                          {event.action === "create"
                            ? m.activity_created()
                            : event.action === "update"
                              ? m.activity_updated()
                              : m.activity_deleted()}
                        </div>
                      </div>
                      <div className="text-muted-foreground shrink-0 text-xs">
                        {formatDateTime(event.createdAt, locale)}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty className="border">
                  <EmptyHeader>
                    <EmptyTitle>{m.activity_no_changes()}</EmptyTitle>
                    <EmptyDescription>{m.activity_no_changes_desc()}</EmptyDescription>
                  </EmptyHeader>
                </Empty>
              )}
              {activityQuery.data && (
                <div className="mt-4">
                  <DataPagination
                    page={changesPage}
                    totalPages={changesTotalPages}
                    pageSize={changesPageSize}
                    onPageChange={setChangesPage}
                    onPageSizeChange={setChangesPageSize}
                    onPagePrefetch={prefetchPage}
                  />
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </>
  );
}
