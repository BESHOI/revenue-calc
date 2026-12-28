import { Alert, AlertDescription, AlertTitle } from "@revenue-calc/ui/components/alert";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@revenue-calc/ui/components/alert-dialog";
import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentMedia,
  AttachmentTitle,
} from "@revenue-calc/ui/components/attachment";
import { Button, buttonVariants } from "@revenue-calc/ui/components/button";
import { Calendar } from "@revenue-calc/ui/components/calendar";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@revenue-calc/ui/components/card";
import { Checkbox } from "@revenue-calc/ui/components/checkbox";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@revenue-calc/ui/components/combobox";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@revenue-calc/ui/components/empty";
import { Field, FieldGroup, FieldLabel } from "@revenue-calc/ui/components/field";
import { Input } from "@revenue-calc/ui/components/input";
import { Popover, PopoverContent, PopoverTrigger } from "@revenue-calc/ui/components/popover";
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
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { AlertCircleIcon, CalendarIcon, FileTextIcon, FileWarningIcon, UploadIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { parseStatementFile } from "@/functions/parse-statement";
import { bankDisplayName } from "@/lib/bank-names";
import type { ImportStartDateRule } from "@/lib/break-switch";
import { effectiveImportStartDate } from "@/lib/break-switch";
import type { CertPayout, UpcomingPayout } from "@/lib/cert-metrics";
import { addDays, egpToPiastres, formatPiastres, localDateKey, upcomingPayouts } from "@/lib/cert-metrics";
import { formatIsoDate } from "@/lib/date";
import { shortCertificateName } from "@/lib/format";
import { historicalOffers } from "@/lib/historical-offers";
import { findHistoricalTerm } from "@/lib/historical-term";
import { duplicateKind } from "@/lib/import-duplicates";
import { MAX_PDF_BYTES, MAX_PDF_MB } from "@/lib/import-limits";
import type { ParsedPayoutCandidate, ParsedStatement, StatementCurrency } from "@/lib/statement-parser";
import { parsePayoutCandidates, statementCurrencies } from "@/lib/statement-parser";
import { m } from "@/paraglide/messages";
import { getLocale, getTextDirection } from "@/paraglide/runtime";
import { client, orpc } from "@/utils/orpc";

export const Route = createFileRoute("/_auth/import")({
  component: RouteComponent,
});

type PreviewCert = {
  include: boolean;
  name: string;
  amount: number;
  currency: StatementCurrency;
  startedAt: string;
  statementStartedAt: string;
  startDateEdited: boolean;
  rollover: boolean;
  ratePercent: string;
  termMonths: string;
  payout: CertPayout;
  renewable: boolean;
  termAuto: boolean;
  warnings: Array<string>;
};

type TermOffer = {
  bankId: string;
  currency: string;
  minAmount: number | null;
  rateBps: number;
  termMonths: number;
};

function formatFileSize(bytes: number) {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`;
}

function readBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(m.import_read_failed()));
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.readAsDataURL(file);
  });
}

function parseDateValue(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) {
    return undefined;
  }

  const date = new Date(year, month - 1, day);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

function formatDateValue(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function DatePickerCell({
  value,
  onChange,
  invalid,
}: {
  value: string;
  onChange: (value: string) => void;
  invalid: boolean;
}) {
  const [open, setOpen] = useState(false);
  const locale = getLocale();
  const dir = getTextDirection();

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="outline"
            data-empty={!value}
            className="data-[empty=true]:text-muted-foreground h-8 w-40 justify-start px-2.5 text-start font-normal"
            aria-label={m.import_date()}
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
          selected={parseDateValue(value)}
          defaultMonth={parseDateValue(value)}
          captionLayout="dropdown"
          className="[--cell-size:--spacing(9)]"
          locale={locale === "ar" ? arEG : enGB}
          dir={dir}
          onSelect={(date) => {
            if (!date) {
              return;
            }
            onChange(formatDateValue(date));
            setOpen(false);
          }}
          onDayClick={() => setOpen(false)}
          required
        />
      </PopoverContent>
    </Popover>
  );
}

function warningLabel(warning: string) {
  if (warning === "Rate not found") {
    return m.import_rate_missing();
  }
  if (warning === "Term not found") {
    return m.import_term_missing();
  }
  if (warning === "Rate inferred from previous certificate") {
    return m.import_rate_inferred();
  }
  if (warning === "Term inferred from previous certificate") {
    return m.import_term_inferred();
  }
  return warning;
}

function withMissingWarnings(warnings: Array<string>, cert: Pick<PreviewCert, "ratePercent" | "termMonths">) {
  const next = warnings.filter((warning) => warning !== "Rate not found" && warning !== "Term not found");
  if (!cert.ratePercent.trim()) {
    next.push("Rate not found");
  }
  if (!cert.termMonths.trim()) {
    next.push("Term not found");
  }
  return next;
}

function fillTerms(certs: Array<PreviewCert>, bankId: string, offers: Array<TermOffer>, recomputeAuto = false) {
  return certs.map((cert) => {
    const cleared =
      recomputeAuto && cert.termAuto
        ? {
            ...cert,
            termMonths: "",
            termAuto: false,
            warnings: cert.warnings.filter((warning) => warning !== "Term inferred from previous certificate"),
          }
        : cert;
    const next = { ...cleared, warnings: withMissingWarnings(cleared.warnings, cleared) };
    if (!bankId || next.termMonths || !next.ratePercent) {
      return next;
    }

    const rateBps = Math.round(Number(next.ratePercent) * 100);
    const terms = [
      ...new Set(
        offers.flatMap((offer) =>
          offer.bankId === bankId &&
          offer.currency === next.currency &&
          (offer.minAmount === null || offer.minAmount === undefined || offer.minAmount <= next.amount) &&
          Math.abs(offer.rateBps - rateBps) <= 25
            ? [offer.termMonths]
            : [],
        ),
      ),
    ];
    const term =
      terms.length === 1
        ? terms[0]
        : findHistoricalTerm(historicalOffers, bankId, next.currency, rateBps, next.startedAt, next.rollover);
    if (term === null || term === undefined) {
      return next;
    }

    const filled = { ...next, termMonths: String(term), termAuto: true };
    const warnings =
      filled.rollover && !filled.warnings.includes("Term inferred from previous certificate")
        ? [...filled.warnings, "Term inferred from previous certificate"]
        : filled.warnings;
    return { ...filled, warnings: withMissingWarnings(warnings, filled) };
  });
}

function applyBankStartDates(
  certs: Array<PreviewCert>,
  rule?: ImportStartDateRule | null,
  holidays?: ReadonlySet<string>,
) {
  return certs.map((cert) =>
    cert.startDateEdited
      ? cert
      : { ...cert, startedAt: effectiveImportStartDate(cert.statementStartedAt, rule, holidays) },
  );
}

function isValidCert(cert: PreviewCert) {
  const rate = Number(cert.ratePercent);
  const term = Number(cert.termMonths);
  const startedAt = cert.startedAt ? new Date(`${cert.startedAt}T00:00:00.000Z`) : null;

  return (
    cert.amount >= 1000 &&
    Number.isFinite(rate) &&
    rate >= 0 &&
    rate <= 100 &&
    Number.isInteger(term) &&
    term >= 1 &&
    term <= 600 &&
    cert.name.trim().length <= 120 &&
    startedAt !== null &&
    startedAt !== undefined &&
    !Number.isNaN(startedAt.getTime())
  );
}

function certificateIdMatches(name: string, statementId: string | null) {
  if (!statementId) {
    return false;
  }
  const trimmed = name.trim();
  if (trimmed.includes(statementId)) {
    return true;
  }
  const suffix = trimmed.match(/(\d+)$/)?.[1];
  return Boolean(suffix) && statementId.endsWith(suffix ?? "");
}

function matchPayoutCandidates(
  candidates: Array<ParsedPayoutCandidate>,
  payouts: Array<UpcomingPayout>,
  certs: Array<{ id: string; name: string }>,
  currency: StatementCurrency,
) {
  const options = candidates
    .flatMap((candidate, index) => {
      const candidateDate = new Date(`${candidate.date}T00:00:00`);
      const creditPiastres = egpToPiastres(candidate.amount);
      const matchingCertIds = candidate.certificateId
        ? new Set(certs.flatMap((cert) => (certificateIdMatches(cert.name, candidate.certificateId) ? [cert.id] : [])))
        : new Set<string>();
      const pool =
        matchingCertIds.size > 0 ? payouts.filter((payout) => payout.id && matchingCertIds.has(payout.id)) : payouts;

      return pool.flatMap((payout) => {
        if (!payout.id || payout.kind !== candidate.kind || payout.currency !== currency) {
          return [];
        }
        const dateDiff = Math.abs(payout.date.getTime() - candidateDate.getTime()) / 86_400_000;
        const amountDiff = Math.abs(payout.amountPiastres - creditPiastres);
        const valid =
          dateDiff <= 15 && (candidate.kind === "maturity" || amountDiff <= Math.max(500, creditPiastres * 0.05));
        return valid
          ? [
              {
                index,
                payout,
                dateDiff,
                amountDiff,
                idMatch: matchingCertIds.has(payout.id),
                score: amountDiff * 100 + dateDiff,
              },
            ]
          : [];
      });
    })
    .sort(
      (left, right) =>
        Number(right.idMatch) - Number(left.idMatch) || left.score - right.score || left.index - right.index,
    );

  const used = new Set<string>();
  const matches = new Map<number, (typeof options)[number]>();
  for (const option of options) {
    if (matches.has(option.index) || !option.payout.id) {
      continue;
    }
    const key = `${option.payout.id}:${localDateKey(option.payout.date)}:${option.payout.kind}`;
    if (used.has(key)) {
      continue;
    }
    used.add(key);
    matches.set(option.index, option);
  }
  return matches;
}

function RouteComponent() {
  const navigate = useNavigate();
  const locale = getLocale();
  const queryClient = useQueryClient();
  const banksQuery = useQuery(orpc.userBanks.list.queryOptions());
  const certsQuery = useQuery(orpc.certs.list.queryOptions());
  const ratesQuery = useQuery(orpc.certRates.list.queryOptions({ input: { includeHistorical: true } }));
  const holidaysQuery = useQuery(orpc.bankHolidays.list.queryOptions());
  const [file, setFile] = useState<File | null>(null);
  const [parsed, setParsed] = useState<ParsedStatement | null>(null);
  const [preview, setPreview] = useState<Array<PreviewCert>>([]);
  const [bankId, setBankId] = useState("");
  const [currency, setCurrency] = useState<StatementCurrency>("EGP");
  const [isParsing, setIsParsing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [excludedCandidates, setExcludedCandidates] = useState<Set<number>>(new Set());

  const banks = banksQuery.data ?? [];
  const holidays = new Set((holidaysQuery.data ?? []).map((holiday) => holiday.date));
  const selectedBank = banks.find((bank) => bank.id === bankId) ?? null;
  const existingCerts = certsQuery.data ?? [];
  const duplicateFor = (cert: { name: string; amount: number; currency: string; startedAt: string }) =>
    duplicateKind(cert, existingCerts);

  const createMany = useMutation({
    mutationFn: (inputs: Parameters<typeof client.certs.createMany>[0]) => client.certs.createMany(inputs),
    onSuccess: async (result) => {
      toast.success(
        `${m.import_success({ count: result.created.length })}${
          result.skipped > 0 ? `, ${m.import_duplicate_skipped({ count: result.skipped })}` : ""
        }`,
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: orpc.certs.key() }),
        queryClient.invalidateQueries({ queryKey: orpc.activity.key() }),
      ]);
      setConfirmOpen(false);
      void navigate({ to: "/certificates" });
    },
    onError: (mutationError) => toast.error(mutationError instanceof Error ? mutationError.message : m.import_failed()),
  });

  const recordPayouts = useMutation({
    mutationFn: (inputs: Parameters<typeof client.payouts.markMany>[0]) => client.payouts.markMany(inputs),
    onSuccess: async (result) => {
      toast.success(m.import_payouts_success({ count: result.created.length }));
      setExcludedCandidates(new Set(payoutCandidates.map((_, index) => index)));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: orpc.payouts.key() }),
        queryClient.invalidateQueries({ queryKey: orpc.activity.key() }),
      ]);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : m.import_payouts_failed()),
  });

  const payoutCandidates = parsed ? parsePayoutCandidates(parsed.rows) : [];
  const bankById = new Map(banks.map((bank) => [bank.id, bank]));
  const payoutCerts = existingCerts.map((cert) => ({
    ...cert,
    payoutDateRule: cert.bankId ? (bankById.get(cert.bankId)?.payoutDateRule ?? null) : null,
  }));
  const scheduledForMatch: Array<UpcomingPayout> = (() => {
    if (!parsed || payoutCandidates.length === 0 || payoutCerts.length === 0) {
      return [];
    }
    const keys = payoutCandidates.map((candidate) => candidate.date).sort();
    const from = addDays(new Date(`${keys[0]}T00:00:00`), -30);
    const to = addDays(new Date(`${keys.at(-1)}T00:00:00`), 31);
    const matchedCerts = bankId ? payoutCerts.filter((cert) => cert.bankId === bankId) : payoutCerts;
    return upcomingPayouts(matchedCerts, from, to, holidays);
  })();
  const candidateMatches = matchPayoutCandidates(payoutCandidates, scheduledForMatch, existingCerts, currency);
  const candidateRows = payoutCandidates.map((candidate, index) => {
    const creditPiastres = egpToPiastres(candidate.amount);
    const match = candidateMatches.get(index);
    const matchedCert = match?.payout.id ? existingCerts.find((cert) => cert.id === match.payout.id) : null;
    const actualPiastres =
      candidate.kind === "maturity" && matchedCert && creditPiastres > matchedCert.amount * 100
        ? creditPiastres - matchedCert.amount * 100
        : creditPiastres;
    const selected = Boolean(match?.payout.id) && !excludedCandidates.has(index);
    return { candidate, index, match, actualPiastres, selected };
  });
  const selectedCandidates = candidateRows.filter((row) => row.selected && row.match?.payout.id);

  const recordSelectedPayouts = () => {
    recordPayouts.mutate(
      selectedCandidates.flatMap((row) => {
        const match = row.match;
        if (!match?.payout.id) {
          return [];
        }
        return [
          {
            certId: match.payout.id,
            dueOn: localDateKey(match.payout.date),
            kind: row.candidate.kind,
            amountPiastres: row.actualPiastres,
            receivedOn: row.candidate.date,
          },
        ];
      }),
    );
  };

  const updatePreview = (index: number, patch: Partial<PreviewCert>) => {
    setPreview((current) =>
      current.map((cert, certIndex) => {
        if (certIndex !== index) {
          return cert;
        }
        const next = { ...cert, ...patch };
        if (patch.startedAt !== undefined) {
          next.startDateEdited = true;
        }
        if (patch.termMonths !== undefined) {
          next.termAuto = false;
        }
        if (patch.ratePercent !== undefined && next.termAuto) {
          next.termMonths = "";
          next.termAuto = false;
        }
        const editedWarnings = next.warnings.filter(
          (warning) =>
            !(patch.ratePercent !== undefined && warning === "Rate inferred from previous certificate") &&
            !(patch.termMonths !== undefined && warning === "Term inferred from previous certificate"),
        );
        const checked = { ...next, warnings: withMissingWarnings(editedWarnings, next) };
        const filled =
          patch.ratePercent !== undefined
            ? (fillTerms([checked], bankId, ratesQuery.data ?? [])[0] ?? checked)
            : checked;
        return duplicateKind(filled, existingCerts) === "exact" ? { ...filled, include: false } : filled;
      }),
    );
  };

  const handleFile = async (nextFile: File | undefined) => {
    if (!nextFile) {
      return;
    }
    const fileName = nextFile.name.toLowerCase();
    if (!fileName.endsWith(".pdf") && !fileName.endsWith(".csv")) {
      if (import.meta.env.DEV) {
        console.warn("[import] unsupported file", { name: nextFile.name, type: nextFile.type });
      }
      toast.error(m.import_upload_pdf());
      return;
    }
    if (nextFile.size === 0) {
      if (import.meta.env.DEV) {
        console.warn("[import] empty file", { name: nextFile.name });
      }
      toast.error(m.import_empty_file());
      return;
    }
    if (nextFile.size > MAX_PDF_BYTES) {
      if (import.meta.env.DEV) {
        console.warn("[import] file too large", { name: nextFile.name, size: nextFile.size });
      }
      toast.error(m.import_too_large({ mb: MAX_PDF_MB }));
      return;
    }

    if (import.meta.env.DEV) {
      console.info("[import] selected file", { name: nextFile.name, size: nextFile.size, type: nextFile.type });
    }

    setFile(nextFile);
    setParsed(null);
    setPreview([]);
    setError(null);
    setExcludedCandidates(new Set());
    setIsParsing(true);

    try {
      const data = await readBase64(nextFile);
      const result = await parseStatementFile({ data: { fileName: nextFile.name, data } });
      const hint = `${nextFile.name} ${result.bankHint ?? ""}`.toLowerCase();
      const matchedBank = banks.find(
        (bank) =>
          hint.includes(bank.name.toLowerCase()) ||
          hint.includes(bankDisplayName(bank, "ar").toLowerCase()) ||
          hint.includes(bank.shortName.toLowerCase()) ||
          (bank.previousName ? hint.includes(bank.previousName.toLowerCase()) : false),
      );

      setParsed(result);
      setExcludedCandidates(new Set());
      setCurrency(result.currency);
      const offers = ratesQuery.data ?? [];
      const nextBank =
        matchedBank ?? banks.find((bank) => bank.id === bankId) ?? (banks.length === 1 ? (banks[0] ?? null) : null);
      const nextBankId = nextBank?.id ?? "";
      setBankId(nextBankId);
      const mapped = result.certificates.map((cert) => {
        const startedAt = effectiveImportStartDate(cert.startedAt, nextBank?.importStartDateRule, holidays);
        return {
          include: duplicateFor({ ...cert, startedAt }) === null,
          name: cert.name,
          amount: cert.amount,
          currency: cert.currency,
          startedAt,
          statementStartedAt: cert.startedAt,
          startDateEdited: false,
          rollover: cert.row.credit !== null && cert.row.credit !== undefined,
          ratePercent: cert.rateBps === null || cert.rateBps === undefined ? "" : String(cert.rateBps / 100),
          termMonths: cert.termMonths === null || cert.termMonths === undefined ? "" : String(cert.termMonths),
          payout: cert.payout ?? "monthly",
          renewable: true,
          termAuto: false,
          warnings: cert.warnings,
        };
      });
      setPreview(fillTerms(mapped, nextBankId, offers));

      if (import.meta.env.DEV) {
        console.info("[import] parsed statement", {
          rows: result.rows.length,
          certificates: result.certificates.length,
          currency: result.currency,
          period: result.period,
        });
      }
    } catch (parseError) {
      if (import.meta.env.DEV) {
        console.error("[import] parse failed", parseError);
      }
      const message = locale === "ar" || !(parseError instanceof Error) ? m.import_read_failed() : parseError.message;
      setError(message);
      toast.error(message);
    } finally {
      setIsParsing(false);
    }
  };

  const clearFile = () => {
    setFile(null);
    setParsed(null);
    setPreview([]);
    setError(null);
    setExcludedCandidates(new Set());
  };

  const selected = preview.filter((cert) => cert.include);
  const invalidSelected = selected.filter((cert) => !isValidCert(cert));
  const canImport =
    bankId.length > 0 &&
    selected.length > 0 &&
    selected.length <= 200 &&
    invalidSelected.length === 0 &&
    !createMany.isPending;

  const handleImport = () => setConfirmOpen(true);

  const importSelected = () => {
    const inputs = selected.map((cert) => ({
      name: cert.name.trim() || undefined,
      amount: cert.amount,
      currency: cert.currency,
      startedAt: new Date(`${cert.startedAt}T00:00:00.000Z`),
      termMonths: Number(cert.termMonths),
      rateBps: Math.round(Number(cert.ratePercent) * 100),
      bankId,
      payout: cert.payout,
      renewable: cert.renewable,
    }));

    createMany.mutate(inputs);
  };

  return (
    <>
      <div>
        <h1 className="text-2xl font-bold">{m.import_title()}</h1>
        <p className="text-muted-foreground text-sm">{m.import_desc()}</p>
      </div>

      {createMany.isError && (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>{m.import_failed()}</AlertTitle>
          <AlertDescription>
            {createMany.error instanceof Error ? createMany.error.message : m.import_failed()}
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{m.import_pdf_title()}</CardTitle>
          <CardDescription>{m.import_pdf_desc({ mb: MAX_PDF_MB })}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <FieldGroup className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="import-file">{m.import_file()}</FieldLabel>
              <div className="flex flex-wrap items-center gap-2">
                <label
                  className={cn(
                    buttonVariants({ variant: "outline" }),
                    "focus-within:ring-ring/50 cursor-pointer focus-within:ring-1",
                    isParsing && "pointer-events-none opacity-50",
                  )}
                >
                  <UploadIcon />
                  {file ? m.import_replace() : m.import_choose_pdf()}
                  <input
                    id="import-file"
                    type="file"
                    accept=".pdf,.csv,application/pdf,text/csv"
                    className="sr-only"
                    disabled={isParsing}
                    aria-label={m.import_file()}
                    onChange={(event) => {
                      void handleFile(event.target.files?.[0]);
                      event.target.value = "";
                    }}
                  />
                </label>
                <span className="text-muted-foreground text-xs">{m.import_pdf_limit({ mb: MAX_PDF_MB })}</span>
              </div>
              {file && (
                <Attachment state={error ? "error" : isParsing ? "processing" : "done"} className="mt-1 w-full">
                  <AttachmentMedia>{error ? <FileWarningIcon /> : <FileTextIcon />}</AttachmentMedia>
                  <AttachmentContent>
                    <AttachmentTitle>{file.name}</AttachmentTitle>
                    <AttachmentDescription>
                      {error ??
                        `${formatFileSize(file.size)} · ${isParsing ? m.import_reading_short() : m.import_file()}`}
                    </AttachmentDescription>
                  </AttachmentContent>
                  <AttachmentActions>
                    <AttachmentAction
                      type="button"
                      aria-label={`${m.import_remove_file()} ${file.name}`}
                      title={m.import_remove_file()}
                      disabled={isParsing}
                      onClick={clearFile}
                    >
                      <XIcon />
                    </AttachmentAction>
                  </AttachmentActions>
                </Attachment>
              )}
            </Field>

            <Field>
              <FieldLabel htmlFor="import-bank">{m.import_bank()}</FieldLabel>
              {banksQuery.isPending ? (
                <Skeleton className="h-8 w-full" />
              ) : (
                <Combobox
                  items={banks}
                  value={selectedBank}
                  onValueChange={(bank) => {
                    const nextBankId = bank?.id ?? "";
                    setBankId(nextBankId);
                    setPreview((current) =>
                      fillTerms(
                        applyBankStartDates(current, bank?.importStartDateRule, holidays),
                        nextBankId,
                        ratesQuery.data ?? [],
                        true,
                      ),
                    );
                  }}
                  isItemEqualToValue={(item, value) => item.id === value.id}
                  itemToStringLabel={(bank) => bankDisplayName(bank, locale)}
                >
                  <ComboboxInput id="import-bank" placeholder={m.import_search_banks()} showClear className="w-full" />
                  <ComboboxContent>
                    <ComboboxEmpty>{m.import_no_banks()}</ComboboxEmpty>
                    <ComboboxList>
                      {(bank: (typeof banks)[number]) => (
                        <ComboboxItem key={bank.id} value={bank}>
                          {bankDisplayName(bank, locale)}
                        </ComboboxItem>
                      )}
                    </ComboboxList>
                  </ComboboxContent>
                </Combobox>
              )}
              {preview.length > 0 && !bankId && (
                <span className="text-xs text-amber-600">{m.import_select_bank_tip()}</span>
              )}
            </Field>

            <Field>
              <FieldLabel htmlFor="import-currency">{m.import_currency()}</FieldLabel>
              <Combobox
                items={[...statementCurrencies]}
                value={currency}
                onValueChange={(value) => {
                  if (!value) {
                    return;
                  }
                  setCurrency(value);
                  setPreview((current) =>
                    fillTerms(
                      current.map((cert) => ({ ...cert, currency: value })),
                      bankId,
                      ratesQuery.data ?? [],
                      true,
                    ),
                  );
                }}
              >
                <ComboboxInput id="import-currency" placeholder={m.import_search_currencies()} className="w-full" />
                <ComboboxContent>
                  <ComboboxEmpty>{m.import_no_currencies()}</ComboboxEmpty>
                  <ComboboxList>
                    {(item: StatementCurrency) => (
                      <ComboboxItem key={item} value={item}>
                        {item}
                      </ComboboxItem>
                    )}
                  </ComboboxList>
                </ComboboxContent>
              </Combobox>
            </Field>
          </FieldGroup>

          <p className="text-muted-foreground text-xs">
            {m.import_sample()}{" "}
            <a
              href="/sample-statement.pdf"
              download
              className="text-foreground underline underline-offset-4 hover:no-underline"
            >
              {m.import_sample_link()}
            </a>
          </p>
          <p className="text-muted-foreground text-xs">{m.import_upload_tip()}</p>

          {isParsing && <p className="text-muted-foreground text-sm">{m.import_reading({ file: file?.name ?? "" })}</p>}
          {error && (
            <Alert variant="destructive">
              <AlertCircleIcon />
              <AlertTitle>{m.import_read_failed()}</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {parsed && (
            <p className="text-muted-foreground text-sm">
              {parsed.period
                ? `${m.import_period({
                    from: formatIsoDate(parsed.period.from),
                    to: formatIsoDate(parsed.period.to),
                  })} `
                : ""}
              {m.import_found({ rows: parsed.rows.length, certs: parsed.certificates.length })}
            </p>
          )}
          {parsed && preview.length > 0 && selectedBank?.importStartDateRule === "next_business_day" && (
            <p className="text-muted-foreground text-xs">{m.import_start_date_note()}</p>
          )}
        </CardContent>
      </Card>

      {parsed && preview.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>{m.import_detected_title()}</CardTitle>
            <CardDescription>{m.import_detected_desc()}</CardDescription>
          </CardHeader>
          <CardContent className="px-0">
            <Table className="min-w-[980px]">
              <TableCaption className="sr-only">{m.import_detected_title()}</TableCaption>
              <TableHeader className="bg-muted/40 [&_th]:text-muted-foreground">
                <TableRow>
                  <TableHead scope="col" className="w-10">
                    {m.import_include()}
                  </TableHead>
                  <TableHead scope="col">{m.import_certificate()}</TableHead>
                  <TableHead scope="col">{m.import_date()}</TableHead>
                  <TableHead scope="col" className="text-right">
                    {m.import_amount()}
                  </TableHead>
                  <TableHead scope="col">{m.import_rate()}</TableHead>
                  <TableHead scope="col">{m.import_term()}</TableHead>
                  <TableHead scope="col">{m.certs_col_renewable()}</TableHead>
                  <TableHead scope="col">{m.import_status()}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {preview.map((cert, index) => {
                  const valid = isValidCert(cert);
                  const duplicate = duplicateFor(cert);
                  const blocking = cert.warnings.some(
                    (warning) => warning === "Rate not found" || warning === "Term not found",
                  );
                  return (
                    <TableRow key={`${cert.startedAt}-${cert.amount}-${index}`}>
                      <TableCell>
                        <Checkbox
                          checked={cert.include}
                          disabled={duplicate === "exact"}
                          onCheckedChange={(checked) => updatePreview(index, { include: checked === true })}
                          aria-label={m.import_include()}
                        />
                      </TableCell>
                      <TableCell className="min-w-56">
                        <Input
                          value={cert.name}
                          onChange={(event) => updatePreview(index, { name: event.target.value })}
                          aria-label={m.import_certificate()}
                        />
                      </TableCell>
                      <TableCell>
                        <DatePickerCell
                          value={cert.startedAt}
                          onChange={(startedAt) => updatePreview(index, { startedAt })}
                          invalid={cert.include && !valid}
                        />
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap tabular-nums">
                        {cert.amount.toLocaleString()} {cert.currency}
                      </TableCell>
                      <TableCell>
                        <Input
                          type="number"
                          min={0}
                          max={100}
                          step={0.01}
                          value={cert.ratePercent}
                          onChange={(event) => updatePreview(index, { ratePercent: event.target.value })}
                          aria-label={m.import_rate()}
                          className="w-24"
                          aria-invalid={cert.include && !valid}
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          type="number"
                          min={1}
                          max={600}
                          step={1}
                          value={cert.termMonths}
                          onChange={(event) => updatePreview(index, { termMonths: event.target.value })}
                          aria-label={m.import_term()}
                          className="w-24"
                          aria-invalid={cert.include && !valid}
                        />
                      </TableCell>
                      <TableCell>
                        <Checkbox
                          checked={cert.renewable}
                          onCheckedChange={(checked) => updatePreview(index, { renewable: checked === true })}
                          aria-label={m.certs_col_renewable()}
                        />
                      </TableCell>
                      <TableCell className="text-xs">
                        {duplicate === "exact" && (
                          <span className="flex flex-col text-amber-600">
                            {m.import_duplicate()}
                            <span className="text-muted-foreground text-[10px]">{m.import_duplicate_hint()}</span>
                          </span>
                        )}
                        {duplicate === "possible" && (
                          <span className="text-amber-600">{m.import_possible_duplicate()}</span>
                        )}
                        {!duplicate && cert.warnings.length > 0 && (
                          <span className={blocking ? "text-destructive" : "text-amber-600"}>
                            {cert.warnings.map(warningLabel).join(", ")}
                          </span>
                        )}
                        {!duplicate && cert.warnings.length === 0 && valid && (
                          <span className="text-muted-foreground">{m.import_ready()}</span>
                        )}
                        {!duplicate && cert.warnings.length === 0 && !valid && (
                          <span className="text-destructive">{m.import_check_row()}</span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
          <CardFooter className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-muted-foreground text-sm">
              {m.import_selected({ count: selected.length })}
              {invalidSelected.length > 0 ? ` ${m.import_need_rate({ count: invalidSelected.length })}` : ""}
              {selected.length > 200 ? ` ${m.import_limit()}` : ""}
            </p>
            <Button type="button" disabled={!canImport} onClick={handleImport}>
              <UploadIcon />
              {createMany.isPending ? m.import_importing() : m.import_submit({ count: selected.length })}
            </Button>
          </CardFooter>
        </Card>
      ) : parsed ? (
        <Card>
          <CardContent className="pt-6">
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <FileTextIcon />
                </EmptyMedia>
                <EmptyTitle>{m.import_none_title()}</EmptyTitle>
                <EmptyDescription>{m.import_none_desc({ count: parsed.rows.length })}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          </CardContent>
        </Card>
      ) : null}

      {parsed && payoutCandidates.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{m.import_payouts_title()}</CardTitle>
            <CardDescription>{m.import_payouts_desc()}</CardDescription>
          </CardHeader>
          <CardContent className="px-0">
            <Table className="min-w-[840px]">
              <TableCaption className="sr-only">{m.import_payouts_title()}</TableCaption>
              <TableHeader className="bg-muted/40 [&_th]:text-muted-foreground">
                <TableRow>
                  <TableHead scope="col" className="w-10">
                    {m.import_include()}
                  </TableHead>
                  <TableHead scope="col">{m.import_date()}</TableHead>
                  <TableHead scope="col">{m.import_payouts_description()}</TableHead>
                  <TableHead scope="col">{m.import_certificate()}</TableHead>
                  <TableHead scope="col" className="text-right">
                    {m.import_amount()}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {candidateRows.map(({ candidate, index, match, actualPiastres, selected }) => (
                  <TableRow key={`${candidate.date}-${index}`}>
                    <TableCell>
                      <Checkbox
                        checked={selected}
                        disabled={!match?.payout.id}
                        onCheckedChange={(checked) =>
                          setExcludedCandidates((current) => {
                            const next = new Set(current);
                            if (checked === true) {
                              next.delete(index);
                            } else {
                              next.add(index);
                            }
                            return next;
                          })
                        }
                        aria-label={m.import_include()}
                      />
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{formatIsoDate(candidate.date)}</TableCell>
                    <TableCell className="max-w-64 truncate" title={candidate.description}>
                      {candidate.description}
                    </TableCell>
                    <TableCell>
                      {match?.payout.id ? (
                        <div>
                          <div className="font-medium">{shortCertificateName(match.payout.name)}</div>
                          <div className="text-muted-foreground text-xs">
                            {localDateKey(match.payout.date)} ·{" "}
                            {candidate.kind === "maturity" ? m.activity_maturity() : m.activity_interest()}
                          </div>
                        </div>
                      ) : (
                        <span className="text-muted-foreground text-xs">{m.import_payouts_no_match()}</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatPiastres(actualPiastres, currency, locale)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
          <CardFooter className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-muted-foreground text-sm">
              {m.import_payouts_selected({ count: selectedCandidates.length })}
            </p>
            <Button
              type="button"
              disabled={selectedCandidates.length === 0 || recordPayouts.isPending}
              onClick={recordSelectedPayouts}
            >
              {recordPayouts.isPending && <Spinner data-icon="inline-start" />}
              {m.import_payouts_submit({ count: selectedCandidates.length })}
            </Button>
          </CardFooter>
        </Card>
      )}

      <AlertDialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!open && createMany.isPending) {
            return;
          }
          setConfirmOpen(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{m.import_confirm_title()}</AlertDialogTitle>
            <AlertDialogDescription>{m.import_confirm_desc({ count: selected.length })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={createMany.isPending}
              onClick={() => setConfirmOpen(false)}
            >
              {m.common_cancel()}
            </Button>
            <Button type="button" disabled={createMany.isPending} onClick={importSelected}>
              {createMany.isPending && <Spinner data-icon="inline-start" />}
              {m.common_import()}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
