import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@revenue-calc/ui/components/table";
import { cn } from "@revenue-calc/ui/lib/utils";

import { bankDisplayName } from "@/lib/bank-names";
import { formatDate } from "@/lib/date";
import { formatOfferRate, formatPayout, formatRateType, formatTermMonths } from "@/lib/format";
import { m } from "@/paraglide/messages";
import { getLocale } from "@/paraglide/runtime";

type Offer = {
  id: string;
  bankId: string;
  product: string;
  currency: string;
  termMonths: number;
  payout: string | null;
  rateType: string;
  rateBps: number;
  rateY1Bps: number | null;
  rateY2Bps: number | null;
  rateY3Bps: number | null;
  minAmount: number | null;
  asOf: Date;
};

type Bank = {
  id: string;
  name: string;
  shortName: string;
};

type OffersTableProps = {
  offers: Array<Offer>;
  bankById: ReadonlyMap<string, Bank>;
  bestFixedId: string | null;
  bestVariableId: string | null;
  showBank?: boolean;
};

export function OffersTable({ offers, bankById, bestFixedId, bestVariableId, showBank = true }: OffersTableProps) {
  const locale = getLocale();

  return (
    <Table className={cn(showBank ? "min-w-[560px]" : "min-w-[480px]")}>
      <TableCaption className="sr-only">
        {showBank ? m.offers_table_caption() : m.offers_table_caption_bank()}
      </TableCaption>
      <TableHeader className="bg-muted/40 [&_th]:text-muted-foreground">
        <TableRow>
          {showBank && <TableHead scope="col">{m.offers_table_bank()}</TableHead>}
          <TableHead scope="col">{m.offers_table_offer()}</TableHead>
          <TableHead scope="col" className="text-right">
            {m.offers_table_rate()}
          </TableHead>
          <TableHead scope="col">{m.offers_table_term()}</TableHead>
          <TableHead scope="col" className="hidden sm:table-cell">
            {m.offers_table_currency()}
          </TableHead>
          <TableHead scope="col" className="hidden text-right lg:table-cell">
            {m.offers_table_min_amount()}
          </TableHead>
          <TableHead scope="col" className="hidden xl:table-cell">
            {m.offers_table_as_of()}
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {offers.map((offer) => {
          const bank = bankById.get(offer.bankId);
          const isBestFixed = offer.id === bestFixedId;
          const isBestVariable = offer.id === bestVariableId;
          const tiered =
            offer.rateY1Bps !== null &&
            offer.rateY1Bps !== undefined &&
            offer.rateY2Bps !== null &&
            offer.rateY2Bps !== undefined &&
            offer.rateY3Bps !== null &&
            offer.rateY3Bps !== undefined;

          return (
            <TableRow key={offer.id}>
              {showBank && (
                <TableCell>
                  <div className="font-medium">{bank ? bankDisplayName(bank, locale) : offer.bankId}</div>
                  {bank?.shortName && <div className="text-muted-foreground mt-0.5 text-[10px]">{bank.shortName}</div>}
                </TableCell>
              )}
              <TableCell className="whitespace-normal">
                <div className="max-w-[220px]">{offer.product}</div>
                <div className="text-muted-foreground mt-0.5 text-[10px]">
                  {formatRateType(offer.rateType)}
                  {offer.payout ? ` · ${formatPayout(offer.payout)}` : ""}
                </div>
              </TableCell>
              <TableCell className="text-right">
                <div className="flex items-center justify-end gap-2">
                  <div className="text-right">
                    <div className="text-sm font-semibold tabular-nums" dir="ltr">
                      {formatOfferRate(offer, locale)}
                    </div>
                    {tiered && <div className="text-muted-foreground text-[10px]">{m.offers_table_tiered_years()}</div>}
                  </div>
                  {isBestFixed && (
                    <span className="bg-primary/10 text-primary px-1.5 py-0.5 text-[10px] font-medium">
                      {m.offers_table_best_fixed()}
                    </span>
                  )}
                  {isBestVariable && (
                    <span className="bg-secondary text-secondary-foreground px-1.5 py-0.5 text-[10px] font-medium">
                      {m.offers_table_best_variable()}
                    </span>
                  )}
                </div>
              </TableCell>
              <TableCell className="whitespace-nowrap">{formatTermMonths(offer.termMonths)}</TableCell>
              <TableCell className="hidden sm:table-cell">{offer.currency}</TableCell>
              <TableCell className="hidden text-right tabular-nums lg:table-cell">
                {offer.minAmount !== null && offer.minAmount !== undefined ? offer.minAmount.toLocaleString() : "—"}
              </TableCell>
              <TableCell className="text-muted-foreground hidden whitespace-nowrap xl:table-cell">
                <time dateTime={offer.asOf.toISOString()}>{formatDate(offer.asOf)}</time>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
