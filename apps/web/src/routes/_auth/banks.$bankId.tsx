import { Alert, AlertDescription, AlertTitle } from "@revenue-calc/ui/components/alert";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@revenue-calc/ui/components/alert-dialog";
import { Button } from "@revenue-calc/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@revenue-calc/ui/components/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@revenue-calc/ui/components/empty";
import { Skeleton } from "@revenue-calc/ui/components/skeleton";
import { Spinner } from "@revenue-calc/ui/components/spinner";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { AlertCircleIcon, BookmarkCheckIcon, BookmarkIcon, Building2Icon, PercentIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { BankLogo } from "@/components/bank-logo";
import { CertList } from "@/components/cert-list";
import { OffersTable } from "@/components/offers-table";
import { bankDisplayName } from "@/lib/bank-names";
import { formatOfferRate } from "@/lib/format";
import { compareOffers, bestFixedOffer, bestVariableOffer } from "@/lib/offer-score";
import { useInflationBps } from "@/lib/use-inflation-bps";
import { m } from "@/paraglide/messages";
import { getLocale } from "@/paraglide/runtime";
import { client, orpc } from "@/utils/orpc";

export const Route = createFileRoute("/_auth/banks/$bankId")({
  component: RouteComponent,
  loader: ({ context }) =>
    context.queryClient.query({ ...context.orpc.banks.list.queryOptions(), staleTime: "static" }),
});

function BankDetailSkeleton() {
  return (
    <>
      <div className="flex flex-wrap items-start gap-4">
        <Skeleton className="size-20" />
        <div className="flex flex-col gap-2">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-4 w-64" />
        </div>
        <Skeleton className="ms-auto h-8 w-28" />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {Array.from({ length: 3 }).map((_, index) => (
          <Card key={index} size="sm">
            <CardContent className="flex flex-col gap-2">
              <Skeleton className="h-2.5 w-24" />
              <Skeleton className="h-7 w-20" />
            </CardContent>
          </Card>
        ))}
      </div>
      <Card>
        <CardHeader>
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-3 w-56" />
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-12 w-full" />
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-3 w-56" />
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {Array.from({ length: 5 }).map((_, index) => (
            <Skeleton key={index} className="h-10 w-full" />
          ))}
        </CardContent>
      </Card>
    </>
  );
}

function RouteComponent() {
  const { bankId } = Route.useParams();
  const locale = getLocale();
  const queryClient = useQueryClient();
  const banksQuery = useQuery(orpc.banks.list.queryOptions());
  const ratesQuery = useQuery(orpc.certRates.list.queryOptions());
  const certsQuery = useQuery(orpc.certs.list.queryOptions());
  const myBanksQuery = useQuery(orpc.userBanks.list.queryOptions());
  const inflationBps = useInflationBps();
  const [removeOpen, setRemoveOpen] = useState(false);

  const addBank = useMutation({
    mutationFn: (id: string) => client.userBanks.add({ bankId: id }),
    onSuccess: async () => {
      toast.success(m.common_bank_saved());
      await queryClient.invalidateQueries({ queryKey: orpc.userBanks.list.queryKey(), refetchType: "all" });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : m.common_could_not_save_bank()),
  });

  const removeBank = useMutation({
    mutationFn: (id: string) => client.userBanks.remove({ bankId: id }),
    onSuccess: async (result) => {
      toast.success(
        result.deletedCertificates > 0
          ? m.banks_removed_with_certs({ count: result.deletedCertificates })
          : m.common_bank_removed(),
      );
      setRemoveOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: orpc.userBanks.list.queryKey(), refetchType: "all" }),
        queryClient.invalidateQueries({ queryKey: orpc.certs.key() }),
        queryClient.invalidateQueries({ queryKey: orpc.activity.key() }),
      ]);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : m.common_could_not_remove_bank()),
  });

  const bankById = new Map((banksQuery.data ?? []).map((bank) => [bank.id, bank]));
  const bank = bankById.get(bankId);
  const saved = myBanksQuery.data?.some((item) => item.id === bankId) ?? false;

  const bankOffers = (ratesQuery.data ?? [])
    .filter((offer) => offer.bankId === bankId)
    .sort((left, right) => compareOffers(left, right, inflationBps));

  const bestFixed = bestFixedOffer(bankOffers, inflationBps);
  const bestVariable = bestVariableOffer(bankOffers, inflationBps);
  const bestFixedLabel = bestFixed ? formatOfferRate(bestFixed, locale) : "—";
  const bestVariableLabel = bestVariable ? formatOfferRate(bestVariable, locale) : "—";
  const certCount = (certsQuery.data ?? []).filter((cert) => cert.bankId === bankId).length;
  const pending = addBank.isPending || removeBank.isPending;

  if (banksQuery.isPending) {
    return <BankDetailSkeleton />;
  }

  if (!bank) {
    return (
      <>
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Building2Icon />
            </EmptyMedia>
            <EmptyTitle>{m.common_bank_not_found()}</EmptyTitle>
            <EmptyDescription>{m.common_bank_not_found_desc()}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      </>
    );
  }

  if (ratesQuery.isPending || certsQuery.isPending || myBanksQuery.isPending) {
    return <BankDetailSkeleton />;
  }

  const name = bankDisplayName(bank, locale);

  return (
    <>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <BankLogo bank={bank} className="size-20" />
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold">{name}</h1>
                <span className="text-muted-foreground text-sm">{bank.shortName}</span>
              </div>
              <p className="text-muted-foreground text-sm">
                {bank.type === "government" ? m.common_government() : m.common_private()}
                {bank.foundedYear !== null && bank.foundedYear !== undefined
                  ? ` · ${m.common_founded({ year: bank.foundedYear })}`
                  : ` · ${m.common_founded_unknown()}`}
                {bank.previousName ? ` · ${m.common_formerly({ name: bank.previousName })}` : ""}
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant={saved ? "outline" : "default"}
            disabled={pending}
            onClick={() => (saved ? setRemoveOpen(true) : addBank.mutate(bank.id))}
          >
            {saved ? <BookmarkCheckIcon /> : <BookmarkIcon />}
            {saved ? m.common_saved() : m.common_save_bank()}
          </Button>
        </div>
      </div>

      {addBank.isError && (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>{m.common_could_not_save_bank()}</AlertTitle>
          <AlertDescription>
            {addBank.error instanceof Error ? addBank.error.message : m.common_could_not_save_bank()}
          </AlertDescription>
        </Alert>
      )}
      {removeBank.isError && (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>{m.common_could_not_remove_bank()}</AlertTitle>
          <AlertDescription>
            {removeBank.error instanceof Error ? removeBank.error.message : m.common_could_not_remove_bank()}
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <Card size="sm">
          <CardContent>
            <div className="text-muted-foreground text-[10px]">{m.bank_detail_current_offers()}</div>
            <div className="text-2xl font-semibold tabular-nums">{bankOffers.length}</div>
          </CardContent>
        </Card>
        <Card size="sm">
          <CardContent>
            <div className="text-muted-foreground text-[10px]">{m.bank_detail_best_rate()}</div>
            <div className="flex flex-col gap-0.5 text-sm font-semibold tabular-nums">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground text-[10px]">{m.rate_type_fixed()}</span>
                <span dir="ltr">{bestFixedLabel}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground text-[10px]">{m.rate_type_variable()}</span>
                <span dir="ltr">{bestVariableLabel}</span>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card size="sm">
          <CardContent>
            <div className="text-muted-foreground text-[10px]">{m.bank_detail_my_certs()}</div>
            <div className="text-2xl font-semibold tabular-nums">{certCount}</div>
          </CardContent>
        </Card>
      </div>

      <CertList bankId={bank.id} showBank={false} />

      <Card>
        <CardHeader>
          <CardTitle>{m.bank_detail_current_offers()}</CardTitle>
          <CardDescription>
            {bankOffers.length > 0
              ? m.common_best_rate_split({
                  count: bankOffers.length,
                  fixed: bestFixedLabel,
                  variable: bestVariableLabel,
                })
              : m.bank_detail_no_offers()}
          </CardDescription>
        </CardHeader>
        <CardContent className={bankOffers.length > 0 ? "px-0" : undefined}>
          {bankOffers.length > 0 ? (
            <OffersTable
              offers={bankOffers}
              bankById={bankById}
              bestFixedId={bestFixed?.id ?? null}
              bestVariableId={bestVariable?.id ?? null}
              showBank={false}
            />
          ) : (
            <Empty className="border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <PercentIcon />
                </EmptyMedia>
                <EmptyTitle>{m.bank_detail_no_offers_title()}</EmptyTitle>
                <EmptyDescription>{m.bank_detail_no_offers_desc()}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </CardContent>
      </Card>

      <AlertDialog
        open={removeOpen}
        onOpenChange={(open) => {
          if (!open && removeBank.isPending) {
            return;
          }
          setRemoveOpen(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{m.banks_remove_title()}</AlertDialogTitle>
            <AlertDialogDescription>
              {certCount > 0
                ? m.banks_remove_confirm_certs({ name, count: certCount })
                : m.banks_remove_confirm({ name })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={removeBank.isPending}
              onClick={() => setRemoveOpen(false)}
            >
              {m.common_cancel()}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={removeBank.isPending}
              onClick={() => removeBank.mutate(bank.id)}
            >
              {removeBank.isPending && <Spinner data-icon="inline-start" />}
              {m.common_remove()}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
