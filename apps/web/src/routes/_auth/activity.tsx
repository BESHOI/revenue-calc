import { Button } from "@revenue-calc/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@revenue-calc/ui/components/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@revenue-calc/ui/components/dialog";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@revenue-calc/ui/components/empty";
import { Field, FieldGroup, FieldLabel } from "@revenue-calc/ui/components/field";
import { Input } from "@revenue-calc/ui/components/input";
import { Skeleton } from "@revenue-calc/ui/components/skeleton";
import { Spinner } from "@revenue-calc/ui/components/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@revenue-calc/ui/components/tabs";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { HistoryIcon, ReceiptTextIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { DataPagination } from "@/components/data-pagination";
import type { UpcomingPayout } from "@/lib/cert-metrics";
import { egpToPiastres, formatPiastres, localDateKey, piastresToEgp, upcomingPayouts } from "@/lib/cert-metrics";
import { formatDate, formatDateTime } from "@/lib/date";
import { shortCertificateName } from "@/lib/format";
import { PAGE_SIZE } from "@/lib/pagination";
import { useMidnight } from "@/lib/use-midnight";
import { m } from "@/paraglide/messages";
import { getLocale } from "@/paraglide/runtime";
import { client, orpc } from "@/utils/orpc";

export const Route = createFileRoute("/_auth/activity")({
  component: RouteComponent,
});

function snapshotName(value: unknown, fallback: string) {
  if (value && typeof value === "object" && "name" in value && typeof value.name === "string") {
    return value.name;
  }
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
  const holidaysQuery = useQuery(orpc.bankHolidays.list.queryOptions());
  const payoutsQuery = useQuery(orpc.payouts.list.queryOptions());
  const bankById = new Map((banksQuery.data ?? []).map((bank) => [bank.id, bank]));
  const holidays = new Set((holidaysQuery.data ?? []).map((holiday) => holiday.date));
  const certs = (certsQuery.data ?? []).map((cert) => ({
    ...cert,
    payoutDateRule: cert.bankId ? (bankById.get(cert.bankId)?.payoutDateRule ?? null) : null,
  }));
  const actualByKey = new Map(
    (payoutsQuery.data ?? []).map((payout) => [`${payout.certId}:${payout.dueOn}:${payout.kind}`, payout]),
  );
  const from = new Date(now.getFullYear(), now.getMonth() - 6, 1);
  const to = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const payouts = upcomingPayouts(certs, from, to, holidays).reverse();
  const [markTarget, setMarkTarget] = useState<UpcomingPayout | null>(null);
  const [markAmount, setMarkAmount] = useState("");
  const [markDate, setMarkDate] = useState("");
  const changes = activityQuery.data?.items ?? [];
  const payoutTotalPages = Math.max(1, Math.ceil(payouts.length / payoutPageSize));
  const payoutCurrentPage = Math.min(payoutPage, payoutTotalPages);
  const pagePayouts = payouts.slice((payoutCurrentPage - 1) * payoutPageSize, payoutCurrentPage * payoutPageSize);
  const changesTotalPages = Math.max(1, Math.ceil((activityQuery.data?.total ?? 0) / changesPageSize));
  const markReceived = useMutation({
    mutationFn: (input: {
      certId: string;
      dueOn: string;
      kind: "interest" | "maturity";
      amountPiastres: number;
      receivedOn?: string;
    }) => client.payouts.markReceived(input),
    onSuccess: async () => {
      toast.success(m.activity_payout_recorded());
      setMarkTarget(null);
      await queryClient.invalidateQueries({ queryKey: orpc.payouts.key() });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : m.activity_payout_record_failed()),
  });

  const removePayout = useMutation({
    mutationFn: (id: string) => client.payouts.remove({ id }),
    onSuccess: async () => {
      toast.success(m.activity_payout_removed());
      await queryClient.invalidateQueries({ queryKey: orpc.payouts.key() });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : m.activity_payout_remove_failed()),
  });

  const prefetchPage = (nextPage: number) => {
    if (nextPage < 1 || nextPage > changesTotalPages) {
      return;
    }
    void queryClient.prefetchQuery(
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
              {certsQuery.isPending || banksQuery.isPending || holidaysQuery.isPending || payoutsQuery.isPending ? (
                <ActivityRowsSkeleton />
              ) : certsQuery.isError || banksQuery.isError || holidaysQuery.isError || payoutsQuery.isError ? (
                <ActivityError
                  onRetry={() => {
                    void certsQuery.refetch();
                    void banksQuery.refetch();
                    void holidaysQuery.refetch();
                    void payoutsQuery.refetch();
                  }}
                  pending={
                    certsQuery.isFetching ||
                    banksQuery.isFetching ||
                    holidaysQuery.isFetching ||
                    payoutsQuery.isFetching
                  }
                />
              ) : payouts.length > 0 ? (
                <>
                  <ul className="divide-y">
                    {pagePayouts.map((payout) => {
                      const dueOn = localDateKey(payout.date);
                      const actual = payout.id ? actualByKey.get(`${payout.id}:${dueOn}:${payout.kind}`) : undefined;
                      return (
                        <li
                          key={`${payout.id ?? payout.name}-${payout.date.toISOString()}-${payout.kind}`}
                          className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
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
                          <div className="flex items-center gap-3">
                            <div className="shrink-0 text-right">
                              <div className="text-sm font-semibold tabular-nums">
                                {formatPiastres(
                                  actual?.amountPiastres ?? payout.amountPiastres,
                                  payout.currency,
                                  locale,
                                )}
                              </div>
                              <div className="text-muted-foreground mt-0.5 text-[10px]">
                                {actual
                                  ? m.activity_received_on({ date: formatDate(actual.receivedAt, locale) })
                                  : payout.date.getTime() <= now.getTime()
                                    ? m.activity_expected()
                                    : m.activity_scheduled()}
                              </div>
                            </div>
                            {actual ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={removePayout.isPending}
                                onClick={() => removePayout.mutate(actual.id)}
                              >
                                {m.common_delete()}
                              </Button>
                            ) : payout.id ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setMarkTarget(payout);
                                  setMarkAmount(String(piastresToEgp(payout.amountPiastres)));
                                  setMarkDate(dueOn);
                                }}
                              >
                                {m.activity_mark_received()}
                              </Button>
                            ) : null}
                          </div>
                        </li>
                      );
                    })}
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
                <ActivityError onRetry={() => void activityQuery.refetch()} pending={activityQuery.isFetching} />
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
                            : event.action === "rate_change"
                              ? m.activity_rate_change()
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
      <Dialog
        open={markTarget !== null && markTarget !== undefined}
        onOpenChange={(open) => {
          if (!open && markReceived.isPending) {
            return;
          }
          if (!open) {
            setMarkTarget(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{m.activity_mark_received()}</DialogTitle>
            <DialogDescription>{markTarget?.name}</DialogDescription>
          </DialogHeader>
          <FieldGroup className="gap-3">
            <Field>
              <FieldLabel htmlFor="payout-amount">{m.certs_col_amount()}</FieldLabel>
              <Input
                id="payout-amount"
                type="number"
                min={0}
                step="0.01"
                value={markAmount}
                onChange={(event) => setMarkAmount(event.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="payout-date">{m.import_date()}</FieldLabel>
              <Input
                id="payout-date"
                type="date"
                value={markDate}
                onChange={(event) => setMarkDate(event.target.value)}
              />
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setMarkTarget(null)}>
              {m.common_cancel()}
            </Button>
            <Button
              type="button"
              disabled={markReceived.isPending || !markTarget?.id || !Number.isFinite(Number(markAmount))}
              onClick={() => {
                if (!markTarget?.id) {
                  return;
                }
                markReceived.mutate({
                  certId: markTarget.id,
                  dueOn: localDateKey(markTarget.date),
                  kind: markTarget.kind,
                  amountPiastres: egpToPiastres(Number(markAmount)),
                  receivedOn: markDate || undefined,
                });
              }}
            >
              {markReceived.isPending && <Spinner data-icon="inline-start" />}
              {m.common_save()}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
