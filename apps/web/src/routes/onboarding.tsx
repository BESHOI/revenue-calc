import { Alert, AlertDescription, AlertTitle } from "@revenue-calc/ui/components/alert";
import { Button } from "@revenue-calc/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@revenue-calc/ui/components/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@revenue-calc/ui/components/empty";
import { Input } from "@revenue-calc/ui/components/input";
import { Skeleton } from "@revenue-calc/ui/components/skeleton";
import { cn } from "@revenue-calc/ui/lib/utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { AlertCircleIcon, CheckIcon, FileUpIcon, LayoutDashboardIcon, SearchIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { BankLogo } from "@/components/bank-logo";
import { getUser } from "@/functions/get-user";
import { bankDisplayName, bankSearchText } from "@/lib/bank-names";
import { redirectTo } from "@/lib/redirect";
import { m } from "@/paraglide/messages";
import { getLocale } from "@/paraglide/runtime";
import { client, orpc } from "@/utils/orpc";

export const Route = createFileRoute("/onboarding")({
  component: RouteComponent,
  beforeLoad: async () => {
    const data = await getUser();
    if (!data.session?.user) {
      redirectTo({ to: "/login" });
    }
    if (data.session.user.onboardedAt) {
      redirectTo({ to: "/dashboard" });
    }
  },
});

function RouteComponent() {
  const navigate = useNavigate();
  const locale = getLocale();
  const queryClient = useQueryClient();
  const banksQuery = useQuery(orpc.banks.list.queryOptions());
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [step, setStep] = useState<"banks" | "next">("banks");

  const saveBanks = useMutation({
    mutationFn: (bankIds: Array<string>) => Promise.all(bankIds.map((bankId) => client.userBanks.add({ bankId }))),
    onSuccess: async (_, bankIds) => {
      toast.success(m.onboard_banks_saved({ count: bankIds.length }));
      await queryClient.invalidateQueries({ queryKey: orpc.userBanks.list.queryKey(), refetchType: "all" });
      setStep("next");
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : m.common_could_not_save_bank()),
  });

  const query = search.trim().toLowerCase();
  const visibleBanks = (banksQuery.data ?? []).filter(
    (bank) => bank.active && (!query || bankSearchText(bank).includes(query)),
  );

  const toggleBank = (bankId: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(bankId)) {
        next.delete(bankId);
      } else {
        next.add(bankId);
      }
      return next;
    });
  };

  if (step === "next") {
    return (
      <main className="flex min-h-dvh items-center justify-center px-4 py-10 sm:px-6">
        <div className="w-full max-w-2xl">
          <p className="text-muted-foreground text-xs font-medium tracking-wider uppercase">
            {m.onboard_setup_complete()}
          </p>
          <h1 className="mt-2 text-2xl font-bold sm:text-3xl">{m.onboard_how_start()}</h1>
          <p className="text-muted-foreground mt-2 text-sm">{m.onboard_banks_saved({ count: selected.size })}</p>

          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <FileUpIcon className="text-muted-foreground" />
                  {m.onboard_import_title()}
                </CardTitle>
                <CardDescription>{m.onboard_import_desc()}</CardDescription>
              </CardHeader>
              <CardContent>
                <Button className="w-full" onClick={() => void navigate({ to: "/import" })}>
                  {m.onboard_import_button()}
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <LayoutDashboardIcon className="text-muted-foreground" />
                  {m.onboard_skip_title()}
                </CardTitle>
                <CardDescription>{m.onboard_skip_desc()}</CardDescription>
              </CardHeader>
              <CardContent>
                <Button
                  className="w-full"
                  variant="outline"
                  onClick={() => void navigate({ to: "/dashboard", replace: true })}
                >
                  {m.onboard_go_dashboard()}
                </Button>
              </CardContent>
            </Card>
          </div>

          <p className="text-muted-foreground mt-4 text-xs">{m.onboard_import_later()}</p>
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-dvh flex-col">
      <header className="border-b px-4 py-8 sm:px-6">
        <div className="mx-auto w-full max-w-5xl">
          <p className="text-muted-foreground text-xs font-medium tracking-wider uppercase">{m.onboard_welcome()}</p>
          <h1 className="mt-2 text-2xl font-bold sm:text-3xl">{m.onboard_title()}</h1>
          <p className="text-muted-foreground mt-2 max-w-2xl text-sm">{m.onboard_desc()}</p>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6">
        <div className="relative max-w-md">
          <SearchIcon className="text-muted-foreground pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={m.onboard_search()}
            className="ps-9"
            aria-label={m.onboard_search()}
          />
        </div>

        {banksQuery.isPending ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="flex items-start justify-between gap-3 border p-4">
                <div className="flex min-w-0 items-start gap-3">
                  <Skeleton className="size-10" />
                  <div className="flex flex-col gap-2">
                    <Skeleton className="h-4 w-32" />
                    <Skeleton className="h-3 w-24" />
                  </div>
                </div>
                <Skeleton className="size-5" />
              </div>
            ))}
          </div>
        ) : visibleBanks.length > 0 ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visibleBanks.map((bank) => {
              const isSelected = selected.has(bank.id);

              return (
                <button
                  key={bank.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => toggleBank(bank.id)}
                  className={cn(
                    "hover:bg-muted/40 focus-visible:ring-ring flex items-start justify-between gap-3 border p-4 text-start transition-colors focus-visible:ring-2 focus-visible:outline-none",
                    isSelected && "border-primary bg-primary/5",
                  )}
                >
                  <span className="flex min-w-0 items-start gap-3">
                    <BankLogo bank={bank} />
                    <span className="min-w-0">
                      <span className="block font-medium">{bankDisplayName(bank, locale)}</span>
                      <span className="text-muted-foreground mt-1 block text-xs">
                        {bank.shortName} · {bank.type === "government" ? m.common_government() : m.common_private()}
                      </span>
                    </span>
                  </span>
                  <span
                    className={cn(
                      "flex size-5 shrink-0 items-center justify-center border transition-colors",
                      isSelected ? "border-primary bg-primary text-primary-foreground" : "border-input",
                    )}
                  >
                    {isSelected && <CheckIcon className="size-3.5" />}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <SearchIcon />
              </EmptyMedia>
              <EmptyTitle>{m.onboard_no_match({ search })}</EmptyTitle>
              <EmptyDescription>{m.common_try_different_search()}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </div>

      <footer className="bg-background/95 sticky bottom-0 border-t px-4 py-4 backdrop-blur sm:px-6">
        {saveBanks.isError && (
          <div className="mx-auto mb-3 w-full max-w-5xl">
            <Alert variant="destructive">
              <AlertCircleIcon />
              <AlertTitle>{m.common_could_not_save_bank()}</AlertTitle>
              <AlertDescription>
                {saveBanks.error instanceof Error ? saveBanks.error.message : m.common_could_not_save_bank()}
              </AlertDescription>
            </Alert>
          </div>
        )}
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3">
          <p className="text-muted-foreground text-sm">{m.onboard_selected_count({ count: selected.size })}</p>
          <Button
            type="button"
            disabled={selected.size === 0 || saveBanks.isPending}
            onClick={() => saveBanks.mutate([...selected])}
          >
            {saveBanks.isPending ? m.onboard_saving() : m.onboard_continue()}
          </Button>
        </div>
      </footer>
    </main>
  );
}
