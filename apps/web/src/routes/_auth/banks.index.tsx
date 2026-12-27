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
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@revenue-calc/ui/components/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@revenue-calc/ui/components/empty";
import { Input } from "@revenue-calc/ui/components/input";
import { Skeleton } from "@revenue-calc/ui/components/skeleton";
import { Spinner } from "@revenue-calc/ui/components/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@revenue-calc/ui/components/tabs";
import { cn } from "@revenue-calc/ui/lib/utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { AlertCircleIcon, ArrowRightIcon, BookmarkCheckIcon, BookmarkIcon, Building2Icon } from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
import { toast } from "sonner";

import { BankLogo } from "@/components/bank-logo";
import { bankDisplayName, bankSearchText } from "@/lib/bank-names";
import { formatOfferRate } from "@/lib/format";
import { bestFixedOffer, bestVariableOffer } from "@/lib/offer-score";
import type { ScoredOffer } from "@/lib/offer-score";
import { useInflationBps } from "@/lib/use-inflation-bps";
import { m } from "@/paraglide/messages";
import { getLocale } from "@/paraglide/runtime";
import { client, orpc } from "@/utils/orpc";

export const Route = createFileRoute("/_auth/banks/")({
  component: RouteComponent,
});

type BankCard = {
  id: string;
  name: string;
  shortName: string;
  previousName: string | null;
  foundedYear: number | null;
  type: "government" | "private";
};

type BankStats = {
  offers: number;
  bestFixed: ScoredOffer | null;
  bestVariable: ScoredOffer | null;
};

type BankGridProps = {
  banks: Array<BankCard>;
  myBankIds: Set<string>;
  statsByBank: Map<string, BankStats>;
  certCountByBank: Map<string, number>;
  pending: boolean;
  onToggle: (bank: BankCard, saved: boolean) => void;
};

function BankStat({ label, value, highlight }: { label: string; value: ReactNode; highlight?: boolean }) {
  return (
    <div className="px-3 py-2.5">
      <div className="text-muted-foreground text-[9px] font-medium tracking-wider uppercase">{label}</div>
      <div className={cn("mt-0.5 text-sm font-semibold tabular-nums", highlight && "text-primary")}>{value}</div>
    </div>
  );
}

function BankGridSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: 6 }).map((_, index) => (
        <Card key={index} size="sm">
          <CardHeader>
            <div className="flex items-start gap-3">
              <Skeleton className="size-10" />
              <div className="flex flex-1 flex-col gap-2">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-3 w-24" />
              </div>
              <Skeleton className="size-8" />
            </div>
          </CardHeader>
          <CardContent className="px-0">
            <div className="grid grid-cols-3 divide-x">
              {Array.from({ length: 3 }).map((_, statIndex) => (
                <div key={statIndex} className="flex flex-col gap-2 px-3 py-2.5">
                  <Skeleton className="h-2.5 w-12" />
                  <Skeleton className="h-4 w-16" />
                </div>
              ))}
            </div>
          </CardContent>
          <CardFooter className="justify-between">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-7 w-24" />
          </CardFooter>
        </Card>
      ))}
    </div>
  );
}

function BankGrid({ banks, myBankIds, statsByBank, certCountByBank, pending, onToggle }: BankGridProps) {
  const locale = getLocale();

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {banks.map((bank) => {
        const saved = myBankIds.has(bank.id);
        const stats = statsByBank.get(bank.id);
        const bestFixed = stats?.bestFixed ? formatOfferRate(stats.bestFixed, locale) : null;
        const bestVariable = stats?.bestVariable ? formatOfferRate(stats.bestVariable, locale) : null;
        const name = bankDisplayName(bank, locale);

        return (
          <Card
            key={bank.id}
            size="sm"
            className={cn(
              "transition-shadow",
              saved ? "ring-primary/30 hover:ring-primary/50" : "hover:ring-foreground/20",
            )}
          >
            <CardHeader>
              <div className="flex items-start gap-3">
                <BankLogo bank={bank} />
                <div className="min-w-0">
                  <CardTitle className="font-semibold">
                    <Link to="/banks/$bankId" params={{ bankId: bank.id }} className="hover:underline">
                      {name}
                    </Link>
                  </CardTitle>
                  <CardDescription className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <span>{bank.shortName}</span>
                    <span className="bg-muted text-foreground/70 px-1.5 py-0.5 text-[9px] font-medium tracking-wide uppercase">
                      {bank.type === "government" ? m.common_government() : m.common_private()}
                    </span>
                    {bank.foundedYear !== null && bank.foundedYear !== undefined && (
                      <span>{m.common_founded({ year: bank.foundedYear })}</span>
                    )}
                  </CardDescription>
                </div>
              </div>
              <CardAction>
                <Button
                  type="button"
                  size="icon-sm"
                  variant={saved ? "secondary" : "outline"}
                  className={saved ? "text-primary" : undefined}
                  aria-label={saved ? m.common_remove_bank_aria({ name }) : m.common_save_bank_aria({ name })}
                  title={saved ? m.common_remove_bank_aria({ name }) : m.common_save_bank_aria({ name })}
                  disabled={pending}
                  onClick={() => onToggle(bank, saved)}
                >
                  {saved ? <BookmarkCheckIcon /> : <BookmarkIcon />}
                </Button>
              </CardAction>
            </CardHeader>
            <CardContent className="px-0">
              <div className="bg-muted/20 grid grid-cols-3 divide-x">
                <BankStat label={m.common_offers()} value={stats?.offers ?? 0} />
                <BankStat
                  label={m.common_best_rate()}
                  highlight={
                    (bestFixed !== null && bestFixed !== undefined) ||
                    (bestVariable !== null && bestVariable !== undefined)
                  }
                  value={
                    <div className="flex flex-col gap-0.5 text-[11px] leading-tight">
                      {bestFixed && (
                        <div className="flex justify-between gap-1">
                          <span className="text-muted-foreground">{m.rate_type_fixed()}</span>
                          <span dir="ltr">{bestFixed}</span>
                        </div>
                      )}
                      {bestVariable && (
                        <div className="flex justify-between gap-1">
                          <span className="text-muted-foreground">{m.rate_type_variable()}</span>
                          <span dir="ltr">{bestVariable}</span>
                        </div>
                      )}
                      {!bestFixed && !bestVariable && (
                        <span className="text-muted-foreground">{m.common_no_offers()}</span>
                      )}
                    </div>
                  }
                />
                <BankStat label={m.common_my_certs()} value={certCountByBank.get(bank.id) ?? 0} />
              </div>
            </CardContent>
            <CardFooter className="justify-between">
              <span className="flex items-center gap-1.5 text-[10px] font-medium">
                <span className={cn("size-1.5 rounded-full", saved ? "bg-primary" : "bg-muted-foreground/40")} />
                {saved ? m.common_in_your_banks() : m.common_not_saved()}
              </span>
              <Button
                size="sm"
                variant="ghost"
                nativeButton={false}
                render={<Link to="/banks/$bankId" params={{ bankId: bank.id }} />}
              >
                {m.common_view_details()}
                <ArrowRightIcon className="rtl:rotate-180" />
              </Button>
            </CardFooter>
          </Card>
        );
      })}
    </div>
  );
}

function RouteComponent() {
  const queryClient = useQueryClient();
  const banksQuery = useQuery(orpc.banks.list.queryOptions());
  const ratesQuery = useQuery(orpc.certRates.list.queryOptions());
  const inflationBps = useInflationBps();
  const certsQuery = useQuery(orpc.certs.list.queryOptions());
  const myBanksQuery = useQuery(orpc.userBanks.list.queryOptions());

  const [tab, setTab] = useState("mine");
  const [search, setSearch] = useState("");
  const [removeTarget, setRemoveTarget] = useState<BankCard | null>(null);

  const addBank = useMutation({
    mutationFn: (bankId: string) => client.userBanks.add({ bankId }),
    onSuccess: async () => {
      toast.success(m.common_bank_saved());
      await queryClient.invalidateQueries({ queryKey: orpc.userBanks.list.queryKey(), refetchType: "all" });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : m.common_could_not_save_bank()),
  });

  const removeBank = useMutation({
    mutationFn: (bankId: string) => client.userBanks.remove({ bankId }),
    onSuccess: async (result) => {
      toast.success(
        result.deletedCertificates > 0
          ? m.banks_removed_with_certs({ count: result.deletedCertificates })
          : m.common_bank_removed(),
      );
      setRemoveTarget(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: orpc.userBanks.list.queryKey(), refetchType: "all" }),
        queryClient.invalidateQueries({ queryKey: orpc.certs.key() }),
        queryClient.invalidateQueries({ queryKey: orpc.activity.key() }),
      ]);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : m.common_could_not_remove_bank()),
  });

  const activeBanks = (banksQuery.data ?? []).filter((bank) => bank.active);
  const myBankIds = new Set((myBanksQuery.data ?? []).map((bank) => bank.id));
  const savedBanks = activeBanks.filter((bank) => myBankIds.has(bank.id));

  const offersByBank = new Map<string, NonNullable<typeof ratesQuery.data>>();
  for (const rate of ratesQuery.data ?? []) {
    const offers = offersByBank.get(rate.bankId) ?? [];
    offers.push(rate);
    offersByBank.set(rate.bankId, offers);
  }

  const statsByBank = new Map<string, BankStats>();
  for (const [bankId, offers] of offersByBank) {
    statsByBank.set(bankId, {
      offers: offers.length,
      bestFixed: bestFixedOffer(offers, inflationBps),
      bestVariable: bestVariableOffer(offers, inflationBps),
    });
  }

  const certCountByBank = new Map<string, number>();
  for (const cert of certsQuery.data ?? []) {
    if (cert.bankId) {
      certCountByBank.set(cert.bankId, (certCountByBank.get(cert.bankId) ?? 0) + 1);
    }
  }

  const query = search.trim().toLowerCase();
  const matchesSearch = (bank: BankCard) => !query || bankSearchText(bank).includes(query);

  const visibleAllBanks = activeBanks.filter(matchesSearch);
  const visibleSavedBanks = savedBanks.filter(matchesSearch);
  const loading = banksQuery.isPending || myBanksQuery.isPending || ratesQuery.isPending || certsQuery.isPending;
  const pending = addBank.isPending || removeBank.isPending;

  const toggleBank = (bank: BankCard, saved: boolean) => {
    if (saved) {
      setRemoveTarget(bank);
    } else {
      addBank.mutate(bank.id);
    }
  };

  return (
    <>
      <div>
        <h1 className="text-2xl font-bold">{m.banks_title()}</h1>
        <p className="text-muted-foreground text-sm">{m.banks_description()}</p>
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

      <Tabs value={tab} onValueChange={setTab} className="gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <TabsList>
            <TabsTrigger value="mine">{m.banks_my_banks_count({ count: savedBanks.length })}</TabsTrigger>
            <TabsTrigger value="all">{m.banks_all_banks_count({ count: activeBanks.length })}</TabsTrigger>
          </TabsList>
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={m.common_search_banks()}
            aria-label={m.common_search_banks()}
            className="sm:max-w-xs"
          />
        </div>

        <TabsContent value="all">
          {loading ? (
            <BankGridSkeleton />
          ) : visibleAllBanks.length > 0 ? (
            <BankGrid
              banks={visibleAllBanks}
              myBankIds={myBankIds}
              statsByBank={statsByBank}
              certCountByBank={certCountByBank}
              pending={pending}
              onToggle={toggleBank}
            />
          ) : (
            <Empty className="border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Building2Icon />
                </EmptyMedia>
                <EmptyTitle>{m.banks_no_banks_found()}</EmptyTitle>
                <EmptyDescription>{m.common_try_different_search()}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </TabsContent>

        <TabsContent value="mine">
          {loading ? (
            <BankGridSkeleton />
          ) : visibleSavedBanks.length > 0 ? (
            <BankGrid
              banks={visibleSavedBanks}
              myBankIds={myBankIds}
              statsByBank={statsByBank}
              certCountByBank={certCountByBank}
              pending={pending}
              onToggle={toggleBank}
            />
          ) : (
            <Empty className="border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <BookmarkIcon />
                </EmptyMedia>
                <EmptyTitle>{m.common_no_saved_banks()}</EmptyTitle>
                <EmptyDescription>
                  {savedBanks.length === 0 ? m.banks_save_hint() : m.banks_no_match_search()}
                </EmptyDescription>
              </EmptyHeader>
              {savedBanks.length === 0 && (
                <Button size="sm" variant="outline" onClick={() => setTab("all")}>
                  {m.common_browse_all_banks()}
                </Button>
              )}
            </Empty>
          )}
        </TabsContent>
      </Tabs>

      <AlertDialog
        open={removeTarget !== null && removeTarget !== undefined}
        onOpenChange={(open) => {
          if (!open && removeBank.isPending) {
            return;
          }
          if (!open) {
            setRemoveTarget(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{m.banks_remove_title()}</AlertDialogTitle>
            <AlertDialogDescription>
              {removeTarget
                ? (() => {
                    const name = bankDisplayName(removeTarget, getLocale());
                    const count = certCountByBank.get(removeTarget.id) ?? 0;
                    return count > 0 ? m.banks_remove_confirm_certs({ name, count }) : m.banks_remove_confirm({ name });
                  })()
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={removeBank.isPending}
              onClick={() => setRemoveTarget(null)}
            >
              {m.common_cancel()}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={removeBank.isPending}
              onClick={() => {
                if (removeTarget) {
                  removeBank.mutate(removeTarget.id);
                }
              }}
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
