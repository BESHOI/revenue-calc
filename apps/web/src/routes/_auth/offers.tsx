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
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  useComboboxAnchor,
} from "@revenue-calc/ui/components/combobox";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@revenue-calc/ui/components/empty";
import { Skeleton } from "@revenue-calc/ui/components/skeleton";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { PercentIcon } from "lucide-react";
import { useState } from "react";

import { DataPagination } from "@/components/data-pagination";
import { OffersTable } from "@/components/offers-table";
import { bankDisplayName } from "@/lib/bank-names";
import { formatOfferRate } from "@/lib/format";
import { compareOffers, bestFixedOffer, bestVariableOffer } from "@/lib/offer-score";
import { PAGE_SIZE } from "@/lib/pagination";
import { useInflationBps } from "@/lib/use-inflation-bps";
import { m } from "@/paraglide/messages";
import { getLocale } from "@/paraglide/runtime";
import { orpc } from "@/utils/orpc";

export const Route = createFileRoute("/_auth/offers")({
  component: RouteComponent,
});

function OffersTableSkeleton() {
  return (
    <div className="flex flex-col gap-3 px-4 py-2">
      {Array.from({ length: 6 }).map((_, index) => (
        <div key={index} className="flex items-center gap-3">
          <Skeleton className="h-4 flex-1" />
          <Skeleton className="hidden h-4 w-20 sm:block" />
          <Skeleton className="hidden h-4 w-16 md:block" />
          <Skeleton className="h-4 w-12" />
        </div>
      ))}
    </div>
  );
}

function RouteComponent() {
  const anchor = useComboboxAnchor();
  const locale = getLocale();
  const banksQuery = useQuery(orpc.banks.list.queryOptions());
  const ratesQuery = useQuery(orpc.certRates.list.queryOptions());
  const myBanksQuery = useQuery(orpc.userBanks.list.queryOptions());
  const inflationBps = useInflationBps();

  type Bank = NonNullable<typeof banksQuery.data>[number];

  const [selectedBanks, setSelectedBanks] = useState<Array<Bank> | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE);
  const loading = banksQuery.isPending || ratesQuery.isPending || myBanksQuery.isPending;
  const selected = selectedBanks ?? myBanksQuery.data ?? [];

  const activeBanks = (banksQuery.data ?? []).filter((bank) => bank.active);
  const bankById = new Map((banksQuery.data ?? []).map((bank) => [bank.id, bank]));
  const myBankIds = new Set((myBanksQuery.data ?? []).map((bank) => bank.id));
  const selectedIds = new Set(selected.map((bank) => bank.id));

  const visibleOffers = (ratesQuery.data ?? [])
    .filter((rate) => selectedIds.size === 0 || selectedIds.has(rate.bankId))
    .sort((left, right) => compareOffers(left, right, inflationBps));

  const bestFixed = bestFixedOffer(visibleOffers, inflationBps);
  const bestVariable = bestVariableOffer(visibleOffers, inflationBps);
  const bestFixedLabel = bestFixed ? formatOfferRate(bestFixed, locale) : "—";
  const bestVariableLabel = bestVariable ? formatOfferRate(bestVariable, locale) : "—";
  const totalPages = Math.max(1, Math.ceil(visibleOffers.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageOffers = visibleOffers.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <>
      <div>
        <h1 className="text-2xl font-bold">{m.offers_title()}</h1>
        <p className="text-muted-foreground text-sm">{m.offers_description()}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{m.common_banks()}</CardTitle>
          <CardDescription>{m.offers_banks_desc()}</CardDescription>
          <CardAction>
            <Button type="button" size="sm" variant="outline" nativeButton={false} render={<Link to="/banks" />}>
              {m.common_browse_banks()}
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {loading ? (
            <>
              <Skeleton className="h-8 w-full" />
              <div className="flex flex-wrap gap-2">
                <Skeleton className="h-7 w-24" />
                <Skeleton className="h-7 w-24" />
              </div>
            </>
          ) : (
            <>
              <Combobox
                multiple
                items={activeBanks}
                value={selected}
                onValueChange={(banks) => {
                  setSelectedBanks(banks);
                  setPage(1);
                }}
                isItemEqualToValue={(item, value) => item.id === value.id}
                itemToStringLabel={(bank) => bankDisplayName(bank, locale)}
              >
                <ComboboxChips ref={anchor} className="w-full">
                  {selected.map((bank) => (
                    <ComboboxChip key={bank.id}>{bankDisplayName(bank, locale)}</ComboboxChip>
                  ))}
                  <ComboboxChipsInput
                    placeholder={selected.length > 0 ? m.offers_add_another_bank() : m.offers_filter_by_bank()}
                    aria-label={m.offers_filter_by_bank()}
                  />
                </ComboboxChips>
                <ComboboxContent anchor={anchor}>
                  <ComboboxEmpty>{m.offers_no_banks_found()}</ComboboxEmpty>
                  <ComboboxList>
                    {(bank: Bank) => (
                      <ComboboxItem key={bank.id} value={bank}>
                        {bankDisplayName(bank, locale)}
                      </ComboboxItem>
                    )}
                  </ComboboxList>
                </ComboboxContent>
              </Combobox>

              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={selected.length === 0 ? "default" : "outline"}
                  onClick={() => {
                    setSelectedBanks([]);
                    setPage(1);
                  }}
                >
                  {m.common_all_banks()}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={myBankIds.size === 0}
                  onClick={() => {
                    setSelectedBanks(myBanksQuery.data ?? []);
                    setPage(1);
                  }}
                >
                  {m.common_my_banks()}
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{m.offers_certificate_offers()}</CardTitle>
          <CardDescription>
            {loading ? (
              <Skeleton className="h-3 w-40" />
            ) : visibleOffers.length > 0 ? (
              m.common_best_rate_split({
                count: visibleOffers.length,
                fixed: bestFixedLabel,
                variable: bestVariableLabel,
              })
            ) : (
              m.offers_no_match()
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          {loading ? (
            <OffersTableSkeleton />
          ) : visibleOffers.length > 0 ? (
            <>
              <OffersTable
                offers={pageOffers}
                bankById={bankById}
                bestFixedId={bestFixed?.id ?? null}
                bestVariableId={bestVariable?.id ?? null}
              />
              <div className="px-4 pt-4">
                <DataPagination
                  page={currentPage}
                  totalPages={totalPages}
                  pageSize={pageSize}
                  onPageChange={setPage}
                  onPageSizeChange={setPageSize}
                />
              </div>
            </>
          ) : (
            <div className="px-4">
              <Empty className="border">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <PercentIcon />
                  </EmptyMedia>
                  <EmptyTitle>{m.offers_empty_title()}</EmptyTitle>
                  <EmptyDescription>{m.offers_empty_desc()}</EmptyDescription>
                </EmptyHeader>
              </Empty>
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}
