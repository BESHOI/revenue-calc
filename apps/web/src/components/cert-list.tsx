import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@revenue-calc/ui/components/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@revenue-calc/ui/components/empty";
import { Separator } from "@revenue-calc/ui/components/separator";
import { Skeleton } from "@revenue-calc/ui/components/skeleton";
import { useQuery } from "@tanstack/react-query";

import { bankDisplayName } from "@/lib/bank-names";
import { rateAt } from "@/lib/cert-metrics";
import { formatDate } from "@/lib/date";
import { formatTermMonths } from "@/lib/format";
import { m } from "@/paraglide/messages";
import { getLocale } from "@/paraglide/runtime";
import { orpc } from "@/utils/orpc";

type CertListProps = {
  bankId?: string;
  showBank?: boolean;
};

export function CertList({ bankId, showBank = true }: CertListProps) {
  const locale = getLocale();
  const certs = useQuery(orpc.certs.list.queryOptions());
  const banks = useQuery(orpc.banks.list.queryOptions());

  const bankById = new Map((banks.data ?? []).map((bank) => [bank.id, bank]));
  const visibleCerts = bankId ? certs.data?.filter((cert) => cert.bankId === bankId) : certs.data;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{bankId ? m.cert_list_your_certs_bank() : m.cert_list_your_certs()}</CardTitle>
        <CardDescription>{bankId ? m.cert_list_bank_desc() : m.cert_list_desc()}</CardDescription>
      </CardHeader>
      <CardContent>
        {certs.isPending ? (
          <div className="flex flex-col gap-3">
            {Array.from({ length: 3 }).map((_, index) => (
              <div key={index} className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-3">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-3 w-24" />
                </div>
                <Skeleton className="h-3 w-56" />
              </div>
            ))}
          </div>
        ) : visibleCerts?.length ? (
          <div className="flex flex-col">
            {visibleCerts.map((cert, index) => {
              const bank = cert.bankId ? bankById.get(cert.bankId) : null;
              return (
                <div key={cert.id}>
                  {index > 0 && <Separator />}
                  <div className="flex flex-col gap-1 py-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-medium">{cert.name}</span>
                      <span className="text-muted-foreground text-xs tabular-nums">
                        {cert.amount.toLocaleString()} {cert.currency}
                      </span>
                    </div>
                    <div className="text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 text-xs">
                      {showBank && <span>{bank ? bankDisplayName(bank, locale) : m.common_no_bank()}</span>}
                      <span>{rateAt(cert, new Date()) / 100}%</span>
                      <span>{formatTermMonths(cert.termMonths)}</span>
                      <span>{m.cert_list_matures({ date: formatDate(cert.matureAt) })}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <Empty className="border">
            <EmptyHeader>
              <EmptyTitle>{bankId ? m.cert_list_no_certs_bank() : m.cert_list_no_certs()}</EmptyTitle>
              <EmptyDescription>{bankId ? m.cert_list_add_hint_bank() : m.cert_list_add_hint()}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </CardContent>
    </Card>
  );
}
