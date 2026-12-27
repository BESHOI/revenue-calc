import { Alert, AlertDescription, AlertTitle } from "@revenue-calc/ui/components/alert";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@revenue-calc/ui/components/alert-dialog";
import { Badge } from "@revenue-calc/ui/components/badge";
import { Button } from "@revenue-calc/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@revenue-calc/ui/components/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@revenue-calc/ui/components/dialog";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@revenue-calc/ui/components/empty";
import { Skeleton } from "@revenue-calc/ui/components/skeleton";
import { Spinner } from "@revenue-calc/ui/components/spinner";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { AlertCircleIcon, ArrowLeftIcon, FileTextIcon, PencilIcon, Trash2Icon, TrendingUpIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { BankLogo } from "@/components/bank-logo";
import { SwitchTagBadge } from "@/components/break-switch-card";
import { CertForm } from "@/components/cert-form";
import { CertificateSwitchPanel } from "@/components/certificate-switch-panel";
import { bankDisplayName } from "@/lib/bank-names";
import { HISTORICAL_RATE_SOURCE, evaluateCertSwitch } from "@/lib/break-switch";
import { formatMoney, rateAt } from "@/lib/cert-metrics";
import { formatDate } from "@/lib/date";
import { formatPayout, formatPercentBps, formatTermMonths, shortCertificateName } from "@/lib/format";
import { useMidnight } from "@/lib/use-midnight";
import { m } from "@/paraglide/messages";
import { getLocale } from "@/paraglide/runtime";
import { client, orpc } from "@/utils/orpc";

export const Route = createFileRoute("/_auth/certificates_/$certId")({
  component: RouteComponent,
});

function CertificateDetailSkeleton() {
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <Skeleton className="size-12 rounded-md" />
          <div className="flex flex-col gap-2">
            <Skeleton className="h-7 w-48" />
            <Skeleton className="h-4 w-64" />
          </div>
        </div>
        <Skeleton className="h-8 w-48" />
      </div>
      <Card>
        <CardHeader>
          <Skeleton className="h-5 w-32" />
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, index) => (
            <div key={index} className="flex flex-col gap-2">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-6 w-28" />
            </div>
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-3 w-64" />
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-28 w-full" />
          ))}
        </CardContent>
      </Card>
    </>
  );
}

function RouteComponent() {
  const { certId } = Route.useParams();
  const locale = getLocale();
  const now = useMidnight();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const removeRateChange = useMutation({
    mutationFn: (id: string) => client.certs.removeRateChange({ id }),
    onSuccess: async () => {
      toast.success(m.rate_change_removed());
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: orpc.certs.key() }),
        queryClient.invalidateQueries({ queryKey: orpc.activity.key() }),
      ]);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : m.rate_change_remove_failed()),
  });

  const certQuery = useQuery(orpc.certs.get.queryOptions({ input: { id: certId }, retry: false }));
  const banksQuery = useQuery(orpc.banks.list.queryOptions());
  const myBanksQuery = useQuery(orpc.userBanks.list.queryOptions());
  const ratesQuery = useQuery(orpc.certRates.list.queryOptions({ input: { includeHistorical: true } }));
  const policiesQuery = useQuery(orpc.redemptionPolicies.list.queryOptions());
  const rateChangesQuery = useQuery(orpc.certs.rateChanges.queryOptions());

  const deleteCert = useMutation({
    mutationFn: (id: string) => client.certs.remove({ id }),
    onSuccess: async () => {
      toast.success(m.certs_deleted());
      setDeleteOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: orpc.certs.key() }),
        queryClient.invalidateQueries({ queryKey: orpc.activity.key() }),
      ]);
      await navigate({ to: "/certificates" });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : m.certs_delete_failed()),
  });

  if (certQuery.isPending) {
    return <CertificateDetailSkeleton />;
  }

  const cert = certQuery.data;
  if (!cert) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <FileTextIcon />
          </EmptyMedia>
          <EmptyTitle>{m.cert_detail_not_found()}</EmptyTitle>
          <EmptyDescription>{m.cert_detail_not_found_desc()}</EmptyDescription>
        </EmptyHeader>
        <Button size="sm" variant="outline" nativeButton={false} render={<Link to="/certificates" />}>
          <ArrowLeftIcon data-icon="inline-start" />
          {m.cert_detail_back()}
        </Button>
      </Empty>
    );
  }

  if (
    banksQuery.isPending ||
    myBanksQuery.isPending ||
    ratesQuery.isPending ||
    policiesQuery.isPending ||
    rateChangesQuery.isPending
  ) {
    return <CertificateDetailSkeleton />;
  }

  const certRateById = new Map(
    (rateChangesQuery.data ?? []).map((change) => [`${change.effectiveOn}:${change.rateBps}`, change]),
  );
  const banks = banksQuery.data ?? [];
  const bankById = new Map(banks.map((bank) => [bank.id, bank]));
  const bank = cert.bankId ? bankById.get(cert.bankId) : null;
  const savedBankIds = new Set((myBanksQuery.data ?? []).map((item) => item.id));
  const allRates = ratesQuery.data ?? [];
  const currentOffers = allRates.filter((rate) => rate.source !== HISTORICAL_RATE_SOURCE);
  const policies = policiesQuery.data ?? [];
  const offerPool =
    savedBankIds.size > 0 ? currentOffers.filter((offer) => savedBankIds.has(offer.bankId)) : currentOffers;
  const bankLabel = (bankId: string) => {
    const item = bankById.get(bankId);
    return item ? bankDisplayName(item, locale) : bankId;
  };
  const evaluation = evaluateCertSwitch(cert, allRates, offerPool, policies, now);
  const matured = cert.matureAt.getTime() <= now.getTime();
  const savedQuote =
    cert.redemptionRateBps !== null && cert.redemptionRateBps !== undefined
      ? `${formatPercentBps(cert.redemptionRateBps, locale)}${
          cert.redemptionQuotedAt ? ` · ${formatDate(cert.redemptionQuotedAt, locale)}` : ""
        }`
      : "—";

  const overviewItems = [
    { label: m.certs_col_amount(), value: formatMoney(cert.amount, cert.currency, 0, locale) },
    { label: m.certs_col_rate(), value: formatPercentBps(rateAt(cert, now), locale) },
    { label: m.certs_col_term(), value: formatTermMonths(cert.termMonths) },
    { label: m.cert_detail_payout(), value: formatPayout(cert.payout) ?? cert.payout },
    { label: m.cert_detail_started(), value: formatDate(cert.startedAt, locale) },
    { label: m.certs_col_matures(), value: formatDate(cert.matureAt, locale) },
    { label: m.certs_col_bank(), value: bank ? bankDisplayName(bank, locale) : m.common_no_bank() },
    { label: m.certs_col_renewable(), value: cert.renewable ? m.common_yes() : m.common_no() },
    { label: m.cert_detail_quote(), value: savedQuote },
  ];

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          {bank && <BankLogo bank={bank} className="size-12" />}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-2xl font-bold" title={cert.name}>
                {shortCertificateName(cert.name)}
              </h1>
              <Badge variant={matured ? "secondary" : "default"} className="h-5 px-1.5 text-[10px]">
                {matured ? m.certs_status_matured() : m.certs_status_active()}
              </Badge>
              <SwitchTagBadge evaluation={evaluation} />
            </div>
            <p className="text-muted-foreground mt-1 text-sm" title={cert.name}>
              {bank ? bankDisplayName(bank, locale) : m.common_no_bank()} · {cert.name}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" nativeButton={false} render={<Link to="/certificates" />}>
            <ArrowLeftIcon data-icon="inline-start" />
            {m.cert_detail_back()}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
            <PencilIcon data-icon="inline-start" />
            {m.common_edit()}
          </Button>
          <Button variant="destructive" size="sm" onClick={() => setDeleteOpen(true)}>
            <Trash2Icon data-icon="inline-start" />
            {m.common_delete()}
          </Button>
        </div>
      </div>

      {deleteCert.isError && (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>{m.certs_delete_failed()}</AlertTitle>
          <AlertDescription>
            {deleteCert.error instanceof Error ? deleteCert.error.message : m.certs_delete_failed()}
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{m.cert_detail_overview()}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {overviewItems.map((item) => (
            <div key={item.label} className="flex flex-col gap-1">
              <div className="text-muted-foreground text-xs">{item.label}</div>
              <div className="font-semibold tabular-nums">{item.value}</div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{m.rate_history_title()}</CardTitle>
          <CardDescription>{m.rate_history_desc()}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="text-muted-foreground text-xs">
            {m.rate_history_base({
              rate: formatPercentBps(cert.rateBps, locale),
              date: formatDate(cert.startedAt, locale),
            })}
          </div>
          {(cert.rateChanges ?? []).length > 0 ? (
            <ul className="mt-3 divide-y">
              {(cert.rateChanges ?? []).map((change) => {
                const row = certRateById.get(`${change.effectiveOn}:${change.rateBps}`);
                return (
                  <li
                    key={`${change.effectiveOn}-${change.rateBps}`}
                    className="flex items-center justify-between gap-3 py-2"
                  >
                    <div className="text-sm">
                      <span className="font-medium tabular-nums">{formatPercentBps(change.rateBps, locale)}</span>
                      <span className="text-muted-foreground">
                        {" "}
                        · {formatDate(new Date(`${change.effectiveOn}T00:00:00`), locale)}
                      </span>
                    </div>
                    {row && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={removeRateChange.isPending}
                        onClick={() => removeRateChange.mutate(row.id)}
                      >
                        <Trash2Icon data-icon="inline-start" />
                        {m.common_delete()}
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-muted-foreground mt-3 text-sm">{m.rate_history_empty()}</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <TrendingUpIcon className="text-muted-foreground" />
            {m.redeem_dialog_title()}
          </CardTitle>
          <CardDescription>{m.cert_detail_switch_desc()}</CardDescription>
        </CardHeader>
        <CardContent>
          <CertificateSwitchPanel
            cert={cert}
            allRates={allRates}
            currentOffers={currentOffers}
            policies={policies}
            savedBankIds={savedBankIds}
            bankLabel={bankLabel}
            now={now}
          />
        </CardContent>
      </Card>

      <Dialog
        open={editOpen}
        onOpenChange={(open) => {
          if (!open) {
            setEditOpen(false);
          }
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{m.certs_edit_title()}</DialogTitle>
            <DialogDescription>{m.certs_edit_desc()}</DialogDescription>
          </DialogHeader>
          {editOpen && <CertForm key={cert.id} cert={cert} onDone={() => setEditOpen(false)} embedded />}
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={deleteOpen}
        onOpenChange={(open) => {
          if (!open && deleteCert.isPending) {
            return;
          }
          setDeleteOpen(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{m.certs_delete_title()}</AlertDialogTitle>
            <AlertDialogDescription>{m.certs_delete_confirm({ name: cert.name })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={deleteCert.isPending}
              onClick={() => setDeleteOpen(false)}
            >
              {m.common_cancel()}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteCert.isPending}
              onClick={() => deleteCert.mutate(cert.id)}
            >
              {deleteCert.isPending && <Spinner data-icon="inline-start" />}
              {m.common_delete()}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
