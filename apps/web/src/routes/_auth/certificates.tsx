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
import { Calendar } from "@revenue-calc/ui/components/calendar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@revenue-calc/ui/components/card";
import { Checkbox } from "@revenue-calc/ui/components/checkbox";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@revenue-calc/ui/components/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@revenue-calc/ui/components/dropdown-menu";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@revenue-calc/ui/components/empty";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@revenue-calc/ui/components/field";
import { Input } from "@revenue-calc/ui/components/input";
import { InputGroup, InputGroupInput } from "@revenue-calc/ui/components/input-group";
import { Popover, PopoverContent, PopoverTrigger } from "@revenue-calc/ui/components/popover";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@revenue-calc/ui/components/select";
import { Skeleton } from "@revenue-calc/ui/components/skeleton";
import { Spinner } from "@revenue-calc/ui/components/spinner";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@revenue-calc/ui/components/table";
import { arEG, enGB } from "@revenue-calc/ui/lib/calendar-locale";
import { cn } from "@revenue-calc/ui/lib/utils";
import { revalidateLogic, useForm } from "@tanstack/react-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  AlertCircleIcon,
  CalendarIcon,
  DownloadIcon,
  FileTextIcon,
  MoreHorizontalIcon,
  PencilIcon,
  PlusIcon,
  PrinterIcon,
  SearchIcon,
  SlidersHorizontalIcon,
  Trash2Icon,
  UploadIcon,
  XIcon,
} from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";

import { SwitchTagBadge } from "@/components/break-switch-card";
import { BulkRateChangeDialog } from "@/components/bulk-rate-change-dialog";
import { CertForm } from "@/components/cert-form";
import { DataPagination } from "@/components/data-pagination";
import { RedemptionDialog } from "@/components/redemption-dialog";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { bankDisplayName } from "@/lib/bank-names";
import { HISTORICAL_RATE_SOURCE, evaluateCertSwitch, getSwitchTag } from "@/lib/break-switch";
import { downloadBase64, downloadFile } from "@/lib/cert-export";
import { localDateKey, rateAt, startOfMonth } from "@/lib/cert-metrics";
import { formatDate, formatIsoDate } from "@/lib/date";
import { formatTermMonths } from "@/lib/format";
import { PAGE_SIZE } from "@/lib/pagination";
import { statementCurrencies } from "@/lib/statement-parser";
import { useMidnight } from "@/lib/use-midnight";
import { m } from "@/paraglide/messages";
import { getLocale, getTextDirection } from "@/paraglide/runtime";
import { client, orpc } from "@/utils/orpc";

const switchFilterValues = ["all", "switchable", "switch", "estimate", "locked", "quote_needed"] as const;
type SwitchFilter = (typeof switchFilterValues)[number];

const certSearchSchema = z.object({
  switch: z.enum(switchFilterValues).optional().catch(undefined),
});

export const Route = createFileRoute("/_auth/certificates")({
  component: RouteComponent,
  validateSearch: certSearchSchema,
});

type Cert = NonNullable<Awaited<ReturnType<typeof client.certs.list>>>[number];
type Bank = NonNullable<Awaited<ReturnType<typeof client.banks.list>>>[number];
type Currency = (typeof statementCurrencies)[number];
type MaturityFilter = "all" | "next30" | "next90" | "thisYear";
type StatusFilter = "active" | "matured" | "all";
type RenewableFilter = "all" | "yes" | "no";

const exportReportSchema = z
  .object({
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, m.certs_export_invalid_range()),
    to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, m.certs_export_invalid_range()),
    format: z.enum(["csv", "pdf", "xlsx"]),
  })
  .refine((value) => value.from <= value.to, {
    message: m.certs_export_invalid_range(),
    path: ["to"],
  });

function parseIntegerFilter(value: string, min: number, max: number) {
  const number = Number(value);
  if (!value.trim() || !Number.isFinite(number)) {
    return undefined;
  }
  return Math.min(max, Math.max(min, Math.trunc(number)));
}

function parseRateFilter(value: string) {
  const number = Number(value);
  if (!value.trim() || !Number.isFinite(number)) {
    return undefined;
  }
  return Math.min(100, Math.max(0, number));
}

function parseDateInput(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) {
    return null;
  }
  const date = new Date(year, month - 1, day);
  return Number.isNaN(date.getTime()) ? null : date;
}

function DateField({
  id,
  label,
  value,
  onChange,
  invalid,
  errors,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  errors?: Array<{ message?: string } | undefined>;
}) {
  const [open, setOpen] = useState(false);
  const locale = getLocale();
  const dir = getTextDirection();
  const selected = parseDateInput(value) ?? undefined;

  return (
    <Field data-invalid={invalid}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button
              id={id}
              type="button"
              variant="outline"
              data-empty={!value}
              className="data-[empty=true]:text-muted-foreground h-8 w-full justify-start px-2.5 text-start font-normal"
              aria-invalid={invalid}
            />
          }
        >
          <CalendarIcon />
          {value ? formatIsoDate(value) : m.cert_form_pick_date()}
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar
            mode="single"
            selected={selected}
            defaultMonth={selected}
            captionLayout="dropdown"
            className="[--cell-size:--spacing(9)]"
            locale={locale === "ar" ? arEG : enGB}
            dir={dir}
            onSelect={(date) => {
              if (!date) {
                return;
              }
              onChange(localDateKey(date));
              setOpen(false);
            }}
            required
          />
        </PopoverContent>
      </Popover>
      <FieldError errors={errors} />
    </Field>
  );
}

function CertTableSkeleton() {
  return (
    <div className="flex flex-col gap-3 px-4 py-2">
      {Array.from({ length: 6 }).map((_, index) => (
        <div key={index} className="flex items-center gap-3">
          <Skeleton className="size-4" />
          <Skeleton className="h-4 flex-1" />
          <Skeleton className="hidden h-4 w-24 sm:block" />
          <Skeleton className="hidden h-4 w-16 md:block" />
          <Skeleton className="h-7 w-24" />
        </div>
      ))}
    </div>
  );
}

function RouteComponent() {
  const { switch: initialSwitchFilter } = Route.useSearch();
  const locale = getLocale();
  const now = useMidnight();
  const queryClient = useQueryClient();
  const bankAnchor = useComboboxAnchor();
  const currencyAnchor = useComboboxAnchor();
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 500);
  const appliedSearch = search.trim() ? debouncedSearch : "";
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selectedBanks, setSelectedBanks] = useState<Array<Bank>>([]);
  const [currencies, setCurrencies] = useState<Array<Currency>>([]);
  const [maturity, setMaturity] = useState<MaturityFilter>("all");
  const [status, setStatus] = useState<StatusFilter>("active");
  const [renewable, setRenewable] = useState<RenewableFilter>("all");
  const [switchFilter, setSwitchFilter] = useState<SwitchFilter>(initialSwitchFilter ?? "all");
  const [amountMin, setAmountMin] = useState("");
  const [amountMax, setAmountMax] = useState("");
  const [rateMin, setRateMin] = useState("");
  const [rateMax, setRateMax] = useState("");
  const [termMin, setTermMin] = useState("");
  const [termMax, setTermMax] = useState("");

  const filterCount = [
    selectedBanks.length > 0,
    currencies.length > 0,
    maturity !== "all",
    status !== "active",
    renewable !== "all",
    switchFilter !== "all",
    Boolean(amountMin.trim() || amountMax.trim()),
    Boolean(rateMin.trim() || rateMax.trim()),
    Boolean(termMin.trim() || termMax.trim()),
  ].filter(Boolean).length;
  const hasFilters = search.trim().length > 0 || filterCount > 0;

  const filters = {
    bankIds: selectedBanks.length > 0 ? selectedBanks.map((bank) => bank.id) : undefined,
    currencies: currencies.length > 0 ? currencies : undefined,
    maturity: maturity === "all" ? undefined : maturity,
    status: status === "all" ? undefined : status,
    renewable: renewable === "all" ? undefined : renewable === "yes",
    amountMin: parseIntegerFilter(amountMin, 0, 2_147_483_647),
    amountMax: parseIntegerFilter(amountMax, 0, 2_147_483_647),
    rateMin: parseRateFilter(rateMin),
    rateMax: parseRateFilter(rateMax),
    termMinMonths: parseIntegerFilter(termMin, 1, 600),
    termMaxMonths: parseIntegerFilter(termMax, 1, 600),
  };

  const certsQuery = useQuery(
    orpc.certs.list.queryOptions({
      input: {
        search: appliedSearch.trim() || undefined,
        filters: filterCount > 0 ? filters : undefined,
      },
    }),
  );
  const rateChangeCertsQuery = useQuery(orpc.certs.list.queryOptions());
  const banksQuery = useQuery(orpc.banks.list.queryOptions());
  const myBanksQuery = useQuery(orpc.userBanks.list.queryOptions());
  const ratesQuery = useQuery(orpc.certRates.list.queryOptions({ input: { includeHistorical: true } }));
  const policiesQuery = useQuery(orpc.redemptionPolicies.list.queryOptions());

  const [formOpen, setFormOpen] = useState(false);
  const [rateChangeOpen, setRateChangeOpen] = useState(false);
  const [switchTarget, setSwitchTarget] = useState<Cert | null>(null);
  const [formVersion, setFormVersion] = useState(0);
  const [editingCert, setEditingCert] = useState<Cert | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Cert | null>(null);
  const [selectedIds, setSelectedIds] = useState<Array<string>>([]);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [pdfPreview, setPdfPreview] = useState<string | null>(null);
  const [pdfReady, setPdfReady] = useState(false);
  const pdfFrameRef = useRef<HTMLIFrameElement>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE);

  const resetPage = () => {
    setPage(1);
    setSelectedIds([]);
  };

  const clearFilters = () => {
    setSearch("");
    setSelectedBanks([]);
    setCurrencies([]);
    setMaturity("all");
    setStatus("active");
    setRenewable("all");
    setSwitchFilter("all");
    setAmountMin("");
    setAmountMax("");
    setRateMin("");
    setRateMax("");
    setTermMin("");
    setTermMax("");
    setPageSize(PAGE_SIZE);
    resetPage();
  };

  const banks = banksQuery.data ?? [];
  const bankById = new Map(banks.map((bank) => [bank.id, bank]));
  const savedBankIds = new Set((myBanksQuery.data ?? []).map((bank) => bank.id));
  const allRates = ratesQuery.data ?? [];
  const currentOffers = allRates.filter((rate) => rate.source !== HISTORICAL_RATE_SOURCE);
  const bankLabel = (bankId: string) => {
    const bank = bankById.get(bankId);
    return bank ? bankDisplayName(bank, locale) : bankId;
  };
  const maturityOptions = [
    { value: "all", label: m.certs_filter_maturity_all() },
    { value: "next30", label: m.certs_filter_next_30() },
    { value: "next90", label: m.certs_filter_next_90() },
    { value: "thisYear", label: m.certs_filter_this_year() },
  ] as const;
  const statusOptions = [
    { value: "active", label: m.certs_filter_status_active() },
    { value: "matured", label: m.certs_filter_status_matured() },
    { value: "all", label: m.certs_filter_status_all() },
  ] as const;
  const renewableOptions = [
    { value: "all", label: m.certs_filter_any() },
    { value: "yes", label: m.common_yes() },
    { value: "no", label: m.common_no() },
  ] as const;
  const switchOptions = [
    { value: "all", label: m.certs_filter_switch_all() },
    { value: "switchable", label: m.certs_filter_switch_switchable() },
    { value: "switch", label: m.switch_status_switch() },
    { value: "estimate", label: m.switch_confidence_estimate() },
    { value: "locked", label: m.switch_status_locked() },
    { value: "quote_needed", label: m.switch_status_needs_quote() },
  ] as const;
  const policies = policiesQuery.data ?? [];
  const offerPool =
    savedBankIds.size > 0 ? currentOffers.filter((offer) => savedBankIds.has(offer.bankId)) : currentOffers;
  const allCerts = certsQuery.data ?? [];
  const evaluations = new Map(
    allCerts.map((cert) => [cert.id, evaluateCertSwitch(cert, allRates, offerPool, policies, now)]),
  );
  const loading =
    certsQuery.isPending ||
    rateChangeCertsQuery.isPending ||
    banksQuery.isPending ||
    myBanksQuery.isPending ||
    ratesQuery.isPending ||
    policiesQuery.isPending;
  const certs = [...allCerts]
    .sort((a, b) => a.matureAt.getTime() - b.matureAt.getTime())
    .filter((cert) => {
      if (switchFilter === "all") {
        return true;
      }
      const evaluation = evaluations.get(cert.id);
      if (!evaluation) {
        return false;
      }
      const tag = getSwitchTag(evaluation);
      if (switchFilter === "switchable") {
        return tag === "switch" || tag === "estimate";
      }
      return tag === switchFilter;
    });
  const totalsByCurrency = new Map<string, number>();
  for (const cert of certs) {
    totalsByCurrency.set(cert.currency, (totalsByCurrency.get(cert.currency) ?? 0) + cert.amount);
  }
  const totalLabel = [...totalsByCurrency.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([currency, amount]) => `${amount.toLocaleString()} ${currency}`)
    .join(" · ");
  const totalPages = Math.max(1, Math.ceil(certs.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageCerts = certs.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const selected = new Set(selectedIds);
  const pageCertIds = pageCerts.map((cert) => cert.id);
  const allSelected = pageCertIds.length > 0 && pageCertIds.every((id) => selected.has(id));
  const someSelected = pageCertIds.some((id) => selected.has(id));

  const openForm = (cert: Cert | null) => {
    setEditingCert(cert);
    setFormVersion((version) => version + 1);
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditingCert(null);
  };

  const deleteCert = useMutation({
    mutationFn: (id: string) => client.certs.remove({ id }),
    onSuccess: async (_, id) => {
      toast.success(m.certs_deleted());
      setDeleteTarget(null);
      setSelectedIds((current) => current.filter((selectedId) => selectedId !== id));
      if (editingCert?.id === id) {
        closeForm();
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: orpc.certs.key() }),
        queryClient.invalidateQueries({ queryKey: orpc.activity.key() }),
      ]);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : m.certs_delete_failed()),
  });

  const deleteMany = useMutation({
    mutationFn: (ids: Array<string>) => client.certs.removeMany({ ids }),
    onSuccess: async (result) => {
      toast.success(m.certs_bulk_deleted({ count: result.deleted }));
      setBulkDeleteOpen(false);
      if (editingCert && selectedIds.includes(editingCert.id)) {
        closeForm();
      }
      setSelectedIds([]);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: orpc.certs.key() }),
        queryClient.invalidateQueries({ queryKey: orpc.activity.key() }),
      ]);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : m.certs_bulk_delete_failed()),
  });

  const exportReport = useMutation({
    mutationFn: (values: z.infer<typeof exportReportSchema>) => client.reports.payouts(values),
    onSuccess: (result, values) => {
      if (values.format === "csv") {
        downloadFile(result.fileName, result.mimeType, result.content);
        toast.success(m.certs_export_ready());
      } else if (values.format === "xlsx") {
        downloadBase64(result.fileName, result.mimeType, result.content);
        toast.success(m.certs_export_ready());
      } else {
        setPdfReady(false);
        setPdfPreview(result.content);
      }
      setExportOpen(false);
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : "";
      toast.error(
        message.toLowerCase().includes("no payouts") ? m.certs_export_empty() : message || m.certs_export_failed(),
      );
    },
  });

  const exportForm = useForm({
    defaultValues: {
      from: localDateKey(startOfMonth(now)),
      to: localDateKey(now),
      format: "csv" as "csv" | "pdf" | "xlsx",
    },
    validationLogic: revalidateLogic({ mode: "submit", modeAfterSubmission: "change" }),
    validators: { onSubmit: exportReportSchema },
    onSubmit: ({ value }) => exportReport.mutate(value),
  });

  const openExport = () => {
    exportForm.reset();
    setExportOpen(true);
  };

  const printPdfPreview = () => {
    const win = pdfFrameRef.current?.contentWindow;
    if (!win || !pdfReady) {
      return;
    }
    win.focus();
    win.print();
  };

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{m.certs_title()}</h1>
          <p className="text-muted-foreground text-sm">{m.certs_description()}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={openExport}>
            <DownloadIcon data-icon="inline-start" />
            {m.certs_export()}
          </Button>
          <Button variant="outline" nativeButton={false} render={<Link to="/import" />}>
            <UploadIcon data-icon="inline-start" />
            {m.certs_import()}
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
      {deleteMany.isError && (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>{m.certs_bulk_delete_failed()}</AlertTitle>
          <AlertDescription>
            {deleteMany.error instanceof Error ? deleteMany.error.message : m.certs_bulk_delete_failed()}
          </AlertDescription>
        </Alert>
      )}

      <Dialog
        open={formOpen}
        onOpenChange={(open) => {
          if (!open) {
            closeForm();
          }
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editingCert ? m.certs_edit_title() : m.certs_new_title()}</DialogTitle>
            <DialogDescription>{editingCert ? m.certs_edit_desc() : m.certs_new_desc()}</DialogDescription>
          </DialogHeader>
          {formOpen && (
            <CertForm
              key={`${editingCert?.id ?? "new"}-${formVersion}`}
              cert={editingCert}
              onDone={closeForm}
              embedded
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={exportOpen}
        onOpenChange={(open) => {
          if (!open && exportReport.isPending) {
            return;
          }
          setExportOpen(open);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{m.certs_export_title()}</DialogTitle>
            <DialogDescription>{m.certs_export_desc()}</DialogDescription>
          </DialogHeader>
          <form
            noValidate
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              event.stopPropagation();
              void exportForm.handleSubmit();
            }}
          >
            <FieldGroup className="grid gap-4 sm:grid-cols-2">
              <exportForm.Field name="from">
                {(field) => {
                  const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid;
                  return (
                    <DateField
                      id="export-from"
                      label={m.certs_export_from()}
                      value={field.state.value}
                      onChange={field.handleChange}
                      invalid={isInvalid}
                      errors={field.state.meta.errors}
                    />
                  );
                }}
              </exportForm.Field>
              <exportForm.Field name="to">
                {(field) => {
                  const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid;
                  return (
                    <DateField
                      id="export-to"
                      label={m.certs_export_to()}
                      value={field.state.value}
                      onChange={field.handleChange}
                      invalid={isInvalid}
                      errors={field.state.meta.errors}
                    />
                  );
                }}
              </exportForm.Field>
            </FieldGroup>
            <exportForm.Field name="format">
              {(field) => (
                <Field>
                  <FieldLabel htmlFor="export-format">{m.certs_export_format()}</FieldLabel>
                  <Select
                    value={field.state.value}
                    onValueChange={(value) => {
                      if (!value) {
                        return;
                      }
                      field.handleChange(value);
                    }}
                  >
                    <SelectTrigger id="export-format" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        <SelectItem value="csv">{m.certs_export_csv()}</SelectItem>
                        <SelectItem value="xlsx">{m.certs_export_xlsx()}</SelectItem>
                        <SelectItem value="pdf">{m.certs_export_pdf()}</SelectItem>
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                  <FieldDescription>{m.certs_export_format_help()}</FieldDescription>
                </Field>
              )}
            </exportForm.Field>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={exportReport.isPending}
                onClick={() => setExportOpen(false)}
              >
                {m.common_cancel()}
              </Button>
              <Button type="submit" disabled={exportReport.isPending}>
                {exportReport.isPending && <Spinner data-icon="inline-start" />}
                {m.certs_export_submit()}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={pdfPreview !== null && pdfPreview !== undefined}
        onOpenChange={(open) => {
          if (!open) {
            setPdfPreview(null);
            setPdfReady(false);
          }
        }}
      >
        <DialogContent className="grid h-[90vh] max-h-[90vh] grid-rows-[auto_1fr_auto] sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>{m.certs_export_preview_title()}</DialogTitle>
            <DialogDescription>{m.certs_export_preview_desc()}</DialogDescription>
          </DialogHeader>
          <iframe
            ref={pdfFrameRef}
            title={m.certs_export_preview_title()}
            srcDoc={pdfPreview ?? ""}
            onLoad={() => setPdfReady(true)}
            className="h-full min-h-0 w-full border"
          />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setPdfPreview(null);
                setPdfReady(false);
              }}
            >
              {m.common_close()}
            </Button>
            <Button type="button" disabled={!pdfReady} onClick={printPdfPreview}>
              <PrinterIcon data-icon="inline-start" />
              {m.certs_export_print()}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Card>
        <CardHeader>
          <CardTitle>{m.certs_all()}</CardTitle>
          <CardDescription>
            {loading ? (
              <Skeleton className="h-3 w-40" />
            ) : certs.length > 0 ? (
              <>
                {totalLabel ? `${m.certs_total_summary({ total: totalLabel })} · ` : ""}
                {m.certs_count_summary({ count: certs.length })}
              </>
            ) : hasFilters ? (
              search.trim() ? (
                m.certs_no_search_results({ search: search.trim() })
              ) : (
                m.certs_no_filter_results()
              )
            ) : status === "active" ? (
              m.certs_no_active()
            ) : (
              m.certs_none()
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          <div className="flex flex-wrap items-center gap-2 px-4 pb-3">
            <InputGroup className="w-full sm:max-w-xs">
              <InputGroupInput
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  resetPage();
                }}
                placeholder={m.certs_search()}
                aria-label={m.certs_search()}
                maxLength={120}
              />
            </InputGroup>
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-expanded={filtersOpen}
              onClick={() => setFiltersOpen((open) => !open)}
            >
              <SlidersHorizontalIcon data-icon="inline-start" />
              {m.certs_filters()}
              {filterCount > 0 && (
                <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                  {filterCount}
                </Badge>
              )}
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setRateChangeOpen(true)}>
              {m.certs_change_rate()}
            </Button>
            <Button type="button" size="sm" onClick={() => openForm(null)}>
              <PlusIcon data-icon="inline-start" />
              {m.certs_add()}
            </Button>
            <div
              className={cn(
                "overflow-hidden transition-all duration-200",
                hasFilters ? "max-w-48 opacity-100" : "max-w-0 opacity-0",
              )}
            >
              <Button type="button" size="sm" variant="outline" disabled={!hasFilters} onClick={clearFilters}>
                <XIcon data-icon="inline-start" />
                {m.certs_clear_filters()}
              </Button>
            </div>
          </div>
          {filtersOpen && (
            <div className="px-4 pb-3">
              <div className="grid gap-3 border p-3 sm:grid-cols-2 lg:grid-cols-4">
                <Field>
                  <FieldLabel htmlFor="cert-filter-bank">{m.certs_filter_bank()}</FieldLabel>
                  <Combobox
                    multiple
                    items={banks}
                    value={selectedBanks}
                    onValueChange={(value) => {
                      setSelectedBanks(value);
                      resetPage();
                    }}
                    isItemEqualToValue={(item, value) => item.id === value.id}
                    itemToStringLabel={(bank) => bankDisplayName(bank, locale)}
                  >
                    <ComboboxChips ref={bankAnchor} className="w-full">
                      {selectedBanks.map((bank) => (
                        <ComboboxChip key={bank.id}>{bankDisplayName(bank, locale)}</ComboboxChip>
                      ))}
                      <ComboboxChipsInput
                        id="cert-filter-bank"
                        placeholder={m.certs_filter_bank_placeholder()}
                        aria-label={m.certs_filter_bank()}
                      />
                    </ComboboxChips>
                    <ComboboxContent anchor={bankAnchor}>
                      <ComboboxEmpty>{m.certs_filter_no_banks()}</ComboboxEmpty>
                      <ComboboxList>
                        {(bank: Bank) => (
                          <ComboboxItem key={bank.id} value={bank}>
                            {bankDisplayName(bank, locale)}
                          </ComboboxItem>
                        )}
                      </ComboboxList>
                    </ComboboxContent>
                  </Combobox>
                </Field>
                <Field>
                  <FieldLabel htmlFor="cert-filter-currency">{m.certs_filter_currency()}</FieldLabel>
                  <Combobox
                    multiple
                    items={statementCurrencies}
                    value={currencies}
                    onValueChange={(value) => {
                      setCurrencies(value);
                      resetPage();
                    }}
                  >
                    <ComboboxChips ref={currencyAnchor} className="w-full">
                      {currencies.map((currency) => (
                        <ComboboxChip key={currency}>{currency}</ComboboxChip>
                      ))}
                      <ComboboxChipsInput
                        id="cert-filter-currency"
                        placeholder={m.certs_filter_currency_placeholder()}
                        aria-label={m.certs_filter_currency()}
                      />
                    </ComboboxChips>
                    <ComboboxContent anchor={currencyAnchor}>
                      <ComboboxEmpty>{m.certs_filter_no_currencies()}</ComboboxEmpty>
                      <ComboboxList>
                        {(currency: Currency) => (
                          <ComboboxItem key={currency} value={currency}>
                            {currency}
                          </ComboboxItem>
                        )}
                      </ComboboxList>
                    </ComboboxContent>
                  </Combobox>
                </Field>
                <Field>
                  <FieldLabel htmlFor="cert-filter-status">{m.certs_filter_status()}</FieldLabel>
                  <Select
                    items={statusOptions}
                    value={status}
                    onValueChange={(value) => {
                      if (!value) {
                        return;
                      }
                      setStatus(value);
                      resetPage();
                    }}
                  >
                    <SelectTrigger id="cert-filter-status" size="sm" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {statusOptions.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
                <Field>
                  <FieldLabel htmlFor="cert-filter-switch">{m.certs_filter_switch()}</FieldLabel>
                  <Select
                    items={switchOptions}
                    value={switchFilter}
                    onValueChange={(value) => {
                      if (!value) {
                        return;
                      }
                      setSwitchFilter(value);
                      resetPage();
                    }}
                  >
                    <SelectTrigger id="cert-filter-switch" size="sm" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {switchOptions.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
                <Field>
                  <FieldLabel htmlFor="cert-filter-maturity">{m.certs_filter_maturity()}</FieldLabel>
                  <Select
                    items={maturityOptions}
                    value={maturity}
                    onValueChange={(value) => {
                      if (!value) {
                        return;
                      }
                      setMaturity(value);
                      resetPage();
                    }}
                  >
                    <SelectTrigger id="cert-filter-maturity" size="sm" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {maturityOptions.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
                <Field>
                  <FieldLabel htmlFor="cert-filter-renewable">{m.certs_filter_renewable()}</FieldLabel>
                  <Select
                    items={renewableOptions}
                    value={renewable}
                    onValueChange={(value) => {
                      if (!value) {
                        return;
                      }
                      setRenewable(value);
                      resetPage();
                    }}
                  >
                    <SelectTrigger id="cert-filter-renewable" size="sm" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {renewableOptions.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
                <Field>
                  <FieldLabel>{m.certs_filter_amount()}</FieldLabel>
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      name="amountMin"
                      type="number"
                      min={0}
                      placeholder={m.certs_filter_amount_min()}
                      aria-label={m.certs_filter_amount_min()}
                      value={amountMin}
                      onChange={(event) => {
                        setAmountMin(event.target.value);
                        resetPage();
                      }}
                    />
                    <Input
                      name="amountMax"
                      type="number"
                      min={0}
                      placeholder={m.certs_filter_amount_max()}
                      aria-label={m.certs_filter_amount_max()}
                      value={amountMax}
                      onChange={(event) => {
                        setAmountMax(event.target.value);
                        resetPage();
                      }}
                    />
                  </div>
                </Field>
                <Field>
                  <FieldLabel>{m.certs_filter_rate()}</FieldLabel>
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      name="rateMin"
                      type="number"
                      min={0}
                      max={100}
                      step="0.01"
                      placeholder={m.certs_filter_rate_min()}
                      aria-label={m.certs_filter_rate_min()}
                      value={rateMin}
                      onChange={(event) => {
                        setRateMin(event.target.value);
                        resetPage();
                      }}
                    />
                    <Input
                      name="rateMax"
                      type="number"
                      min={0}
                      max={100}
                      step="0.01"
                      placeholder={m.certs_filter_rate_max()}
                      aria-label={m.certs_filter_rate_max()}
                      value={rateMax}
                      onChange={(event) => {
                        setRateMax(event.target.value);
                        resetPage();
                      }}
                    />
                  </div>
                </Field>
                <Field>
                  <FieldLabel>{m.certs_filter_term()}</FieldLabel>
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      name="termMinMonths"
                      type="number"
                      min={1}
                      max={600}
                      placeholder={m.certs_filter_term_min()}
                      aria-label={m.certs_filter_term_min()}
                      value={termMin}
                      onChange={(event) => {
                        setTermMin(event.target.value);
                        resetPage();
                      }}
                    />
                    <Input
                      name="termMaxMonths"
                      type="number"
                      min={1}
                      max={600}
                      placeholder={m.certs_filter_term_max()}
                      aria-label={m.certs_filter_term_max()}
                      value={termMax}
                      onChange={(event) => {
                        setTermMax(event.target.value);
                        resetPage();
                      }}
                    />
                  </div>
                </Field>
              </div>
            </div>
          )}
          {selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 pb-3">
              <p className="text-muted-foreground text-sm">{m.certs_selected_count({ count: selectedIds.length })}</p>
              <Button
                type="button"
                size="sm"
                variant="destructive"
                disabled={deleteMany.isPending}
                onClick={() => setBulkDeleteOpen(true)}
              >
                {m.certs_delete_selected({ count: selectedIds.length })}
              </Button>
            </div>
          )}
          {loading ? (
            <CertTableSkeleton />
          ) : certs.length > 0 ? (
            <>
              <Table className="min-w-[1080px]">
                <TableCaption className="sr-only">{m.certs_table_caption()}</TableCaption>
                <TableHeader className="bg-muted/40 [&_th]:text-muted-foreground">
                  <TableRow>
                    <TableHead scope="col" className="w-10">
                      <Checkbox
                        checked={allSelected}
                        indeterminate={someSelected && !allSelected}
                        onCheckedChange={(checked) => {
                          if (checked === true) {
                            setSelectedIds((current) => [...new Set([...current, ...pageCertIds])]);
                            return;
                          }
                          setSelectedIds((current) => current.filter((id) => !pageCertIds.includes(id)));
                        }}
                        aria-label={m.certs_select_all()}
                      />
                    </TableHead>
                    <TableHead scope="col">{m.certs_col_certificate()}</TableHead>
                    <TableHead scope="col">{m.certs_col_bank()}</TableHead>
                    <TableHead scope="col">{m.certs_col_status()}</TableHead>
                    <TableHead scope="col">{m.certs_col_switch()}</TableHead>
                    <TableHead scope="col">{m.certs_col_amount()}</TableHead>
                    <TableHead scope="col" className="text-right">
                      {m.certs_col_rate()}
                    </TableHead>
                    <TableHead scope="col">{m.certs_col_term()}</TableHead>
                    <TableHead scope="col" className="hidden md:table-cell">
                      {m.certs_col_matures()}
                    </TableHead>
                    <TableHead scope="col" className="hidden lg:table-cell">
                      {m.certs_col_renewable()}
                    </TableHead>
                    <TableHead scope="col">{m.certs_col_actions()}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pageCerts.map((cert) => {
                    const bank = cert.bankId ? bankById.get(cert.bankId) : null;
                    const evaluation = evaluations.get(cert.id);
                    return (
                      <TableRow key={cert.id}>
                        <TableCell>
                          <Checkbox
                            checked={selected.has(cert.id)}
                            onCheckedChange={(checked) =>
                              setSelectedIds((current) =>
                                checked === true
                                  ? [...current, cert.id]
                                  : current.filter((selectedId) => selectedId !== cert.id),
                              )
                            }
                            aria-label={m.certs_select_certificate({ name: cert.name })}
                          />
                        </TableCell>
                        <TableCell className="whitespace-normal">
                          <Link
                            to="/certificates/$certId"
                            params={{ certId: cert.id }}
                            className="font-medium hover:underline"
                          >
                            {cert.name}
                          </Link>
                        </TableCell>
                        <TableCell className="text-muted-foreground whitespace-nowrap">
                          {bank ? bankDisplayName(bank, locale) : m.common_no_bank()}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={cert.matureAt.getTime() <= now.getTime() ? "secondary" : "default"}
                            className="h-4 px-1.5 text-[10px]"
                          >
                            {cert.matureAt.getTime() <= now.getTime()
                              ? m.certs_status_matured()
                              : m.certs_status_active()}
                          </Badge>
                        </TableCell>
                        <TableCell>{evaluation && <SwitchTagBadge evaluation={evaluation} />}</TableCell>
                        <TableCell className="tabular-nums">
                          {cert.amount.toLocaleString()} {cert.currency}
                        </TableCell>
                        <TableCell className="text-right font-medium tabular-nums">
                          {rateAt(cert, now) / 100}%
                        </TableCell>
                        <TableCell className="whitespace-nowrap">{formatTermMonths(cert.termMonths)}</TableCell>
                        <TableCell className="text-muted-foreground hidden whitespace-nowrap md:table-cell">
                          <time dateTime={cert.matureAt.toISOString()}>{formatDate(cert.matureAt)}</time>
                        </TableCell>
                        <TableCell className="hidden lg:table-cell">
                          {cert.renewable ? m.common_yes() : m.common_no()}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Button type="button" size="sm" variant="ghost" onClick={() => setSwitchTarget(cert)}>
                              {m.certs_switch()}
                            </Button>
                            <DropdownMenu>
                              <DropdownMenuTrigger
                                render={
                                  <Button
                                    type="button"
                                    size="icon-sm"
                                    variant="ghost"
                                    aria-label={m.certs_col_actions()}
                                  />
                                }
                              >
                                <MoreHorizontalIcon />
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem onClick={() => openForm(cert)}>
                                  <PencilIcon />
                                  {m.common_edit()}
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  variant="destructive"
                                  disabled={deleteCert.isPending}
                                  onClick={() => setDeleteTarget(cert)}
                                >
                                  <Trash2Icon />
                                  {m.common_delete()}
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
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
          ) : hasFilters ? (
            <div className="px-4">
              <Empty className="border">
                <EmptyHeader>
                  <EmptyMedia variant="icon">{search.trim() ? <SearchIcon /> : <SlidersHorizontalIcon />}</EmptyMedia>
                  <EmptyTitle>
                    {search.trim() ? m.certs_no_search_results({ search: search.trim() }) : m.certs_no_filter_results()}
                  </EmptyTitle>
                  <EmptyDescription>{m.certs_no_results_desc()}</EmptyDescription>
                </EmptyHeader>
                <div className="flex flex-wrap justify-center gap-2">
                  <Button type="button" size="sm" onClick={() => openForm(null)}>
                    <PlusIcon data-icon="inline-start" />
                    {m.certs_add()}
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={clearFilters}>
                    <XIcon data-icon="inline-start" />
                    {m.certs_clear_filters()}
                  </Button>
                </div>
              </Empty>
            </div>
          ) : status === "active" ? (
            <div className="px-4">
              <Empty className="border">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <FileTextIcon />
                  </EmptyMedia>
                  <EmptyTitle>{m.certs_no_active()}</EmptyTitle>
                  <EmptyDescription>{m.certs_no_active_desc()}</EmptyDescription>
                </EmptyHeader>
                <div className="flex flex-wrap justify-center gap-2">
                  <Button type="button" size="sm" onClick={() => openForm(null)}>
                    <PlusIcon data-icon="inline-start" />
                    {m.certs_add()}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setStatus("matured");
                      resetPage();
                    }}
                  >
                    {m.certs_show_matured()}
                  </Button>
                </div>
              </Empty>
            </div>
          ) : (
            <div className="px-4">
              <Empty className="border">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <FileTextIcon />
                  </EmptyMedia>
                  <EmptyTitle>{m.certs_empty_title()}</EmptyTitle>
                  <EmptyDescription>{m.certs_empty_desc()}</EmptyDescription>
                </EmptyHeader>
                <Button type="button" size="sm" variant="outline" onClick={() => openForm(null)}>
                  <PlusIcon data-icon="inline-start" />
                  {m.certs_add()}
                </Button>
              </Empty>
            </div>
          )}
        </CardContent>
      </Card>

      <BulkRateChangeDialog
        open={rateChangeOpen}
        onClose={() => setRateChangeOpen(false)}
        certs={rateChangeCertsQuery.data ?? []}
        banks={banks}
        bankLabel={bankLabel}
        today={now}
      />

      {switchTarget && (
        <RedemptionDialog
          key={switchTarget.id}
          cert={switchTarget}
          onClose={() => setSwitchTarget(null)}
          allRates={allRates}
          currentOffers={currentOffers}
          policies={policiesQuery.data ?? []}
          savedBankIds={savedBankIds}
          bankLabel={bankLabel}
          now={now}
        />
      )}

      <AlertDialog
        open={deleteTarget !== null && deleteTarget !== undefined}
        onOpenChange={(open) => {
          if (!open && deleteCert.isPending) {
            return;
          }
          if (!open) {
            setDeleteTarget(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{m.certs_delete_title()}</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget ? m.certs_delete_confirm({ name: deleteTarget.name }) : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={deleteCert.isPending}
              onClick={() => setDeleteTarget(null)}
            >
              {m.common_cancel()}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteCert.isPending}
              onClick={() => {
                if (deleteTarget) {
                  deleteCert.mutate(deleteTarget.id);
                }
              }}
            >
              {deleteCert.isPending && <Spinner data-icon="inline-start" />}
              {m.common_delete()}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={bulkDeleteOpen}
        onOpenChange={(open) => {
          if (!open && deleteMany.isPending) {
            return;
          }
          setBulkDeleteOpen(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{m.certs_bulk_delete_title()}</AlertDialogTitle>
            <AlertDialogDescription>
              {m.certs_bulk_delete_confirm({ count: selectedIds.length })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={deleteMany.isPending}
              onClick={() => setBulkDeleteOpen(false)}
            >
              {m.common_cancel()}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteMany.isPending}
              onClick={() => {
                if (selectedIds.length > 0) {
                  deleteMany.mutate(selectedIds);
                }
              }}
            >
              {deleteMany.isPending && <Spinner data-icon="inline-start" />}
              {m.common_delete()}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
