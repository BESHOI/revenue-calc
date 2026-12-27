import { Alert, AlertDescription, AlertTitle } from "@revenue-calc/ui/components/alert";
import { Button } from "@revenue-calc/ui/components/button";
import { Calendar } from "@revenue-calc/ui/components/calendar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@revenue-calc/ui/components/card";
import { Checkbox } from "@revenue-calc/ui/components/checkbox";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@revenue-calc/ui/components/combobox";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@revenue-calc/ui/components/field";
import { Input } from "@revenue-calc/ui/components/input";
import { Popover, PopoverContent, PopoverTrigger } from "@revenue-calc/ui/components/popover";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@revenue-calc/ui/components/select";
import { Spinner } from "@revenue-calc/ui/components/spinner";
import { arEG, enGB } from "@revenue-calc/ui/lib/calendar-locale";
import { revalidateLogic, useForm } from "@tanstack/react-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { AlertCircleIcon, CalendarIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";

import { bankDisplayName } from "@/lib/bank-names";
import { formatIsoDate } from "@/lib/date";
import { formatOfferRate, formatPayout, formatTermMonths } from "@/lib/format";
import { findMatchingRate } from "@/lib/offer-match";
import { compareOffers } from "@/lib/offer-score";
import { useInflationBps } from "@/lib/use-inflation-bps";
import { m } from "@/paraglide/messages";
import { getLocale, getTextDirection } from "@/paraglide/runtime";
import { client, orpc } from "@/utils/orpc";

const currencies = ["EGP", "USD", "EUR", "GBP", "AED", "SAR", "QAR"] as const;
const currencyItems: Array<(typeof currencies)[number]> = [...currencies];
const payoutValues = ["monthly", "quarterly", "semiannually", "annually", "at_maturity", "daily"] as const;
type Payout = (typeof payoutValues)[number];

type EditableCert = {
  id: string;
  name: string;
  bankId: string | null;
  amount: number;
  currency: (typeof currencies)[number];
  startedAt: Date;
  termMonths: number;
  rateBps: number;
  payout: Payout;
  renewable: boolean;
};

type CertFormProps = {
  cert?: EditableCert | null;
  onDone?: () => void;
  embedded?: boolean;
};

const today = () => new Date().toISOString().slice(0, 10);

const parseDate = (value: string) => {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
};

const formatDateValue = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const certFormSchema = z.object({
  bankId: z.string(),
  rateId: z.string(),
  name: z.string().trim().max(120, m.cert_err_name_long()),
  amount: z.number().int().min(1000, m.cert_err_amount_min()).max(2_147_483_647, m.cert_err_amount_max()),
  currency: z.enum(currencies),
  startedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, m.cert_err_start_date()),
  termMonths: z.number().int().min(1, m.cert_err_term_min()).max(600, m.cert_err_term_max()),
  ratePercent: z
    .number({ error: m.cert_err_rate_required() })
    .min(0, m.cert_err_rate_min())
    .max(100, m.cert_err_rate_max()),
  payout: z.enum(payoutValues),
  renewable: z.boolean(),
});

export function CertForm({ cert, onDone, embedded = false }: CertFormProps) {
  const locale = getLocale();
  const dir = getTextDirection();
  const queryClient = useQueryClient();
  const banks = useQuery(orpc.banks.list.queryOptions());
  const rates = useQuery(orpc.certRates.list.queryOptions({ input: { includeHistorical: true } }));
  const myBanks = useQuery(orpc.userBanks.list.queryOptions());
  const inflationBps = useInflationBps();

  type Rate = NonNullable<typeof rates.data>[number];
  type OfferOption = Pick<Rate, "id" | "bankId" | "currency" | "termMonths" | "rateBps" | "product" | "payout"> & {
    rateType?: Rate["rateType"];
    rateY1Bps?: number | null;
    rateY2Bps?: number | null;
    rateY3Bps?: number | null;
  };

  const allBanks = banks.data ?? [];
  const savedBankIds = new Set((myBanks.data ?? []).map((bank) => bank.id));
  const bankOptions = allBanks.filter((bank) => savedBankIds.has(bank.id) || bank.id === cert?.bankId);
  const offerBankIds = new Set(savedBankIds);
  if (cert?.bankId) {
    offerBankIds.add(cert.bankId);
  }
  const currentOffer: OfferOption | null = cert
    ? {
        id: "current",
        bankId: cert.bankId ?? "",
        currency: cert.currency,
        termMonths: cert.termMonths,
        rateBps: cert.rateBps,
        product: m.cert_form_current_offer(),
        payout: cert.payout,
      }
    : null;
  const offerOptions: Array<OfferOption> = [
    ...(currentOffer ? [currentOffer] : []),
    ...(rates.data ?? [])
      .filter((rate) => offerBankIds.has(rate.bankId))
      .sort((left, right) => compareOffers(left, right, inflationBps)),
  ];
  const bankNames = new Map(allBanks.map((bank) => [bank.id, bankDisplayName(bank, locale)]));
  const rateTypeLabel = (rateType?: Rate["rateType"]) =>
    rateType === "fixed"
      ? m.rate_type_fixed()
      : rateType === "variable"
        ? m.rate_type_variable()
        : rateType === "tiered"
          ? m.rate_type_tiered()
          : null;
  const rateLabel = (rate: OfferOption) =>
    [
      bankNames.get(rate.bankId),
      rate.product,
      formatOfferRate(rate, locale),
      rateTypeLabel(rate.rateType),
      rate.payout ? formatPayout(rate.payout) : null,
    ]
      .filter(Boolean)
      .join(" · ");

  const isEditing = Boolean(cert);
  const payoutOptions = payoutValues.map((value) => ({ value, label: formatPayout(value) ?? value }));
  const [nameEdited, setNameEdited] = useState(isEditing);
  const [dateOpen, setDateOpen] = useState(false);
  const initialStartedAt = cert ? formatDateValue(cert.startedAt) : today();
  const generateName = (bankId: string, termMonths: number, startedAt: string) => {
    const bank = allBanks.find((item) => item.id === bankId);
    const label = bank?.shortName || bank?.name || m.certs_col_certificate();
    const term = formatTermMonths(termMonths);
    const month = new Intl.DateTimeFormat(getLocale(), {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${startedAt}T00:00:00.000Z`));

    return `${label} ${term} · ${month}`;
  };

  const initialRateId = cert ? (findMatchingRate(rates.data ?? [], cert)?.id ?? "current") : "";

  const form = useForm({
    defaultValues: {
      bankId: cert?.bankId ?? "",
      rateId: initialRateId,
      name: cert?.name ?? generateName("", 36, initialStartedAt),
      amount: cert?.amount,
      currency: cert?.currency ?? "EGP",
      startedAt: initialStartedAt,
      termMonths: cert?.termMonths ?? 36,
      ratePercent: cert ? cert.rateBps / 100 : undefined,
      payout: cert?.payout ?? "monthly",
      renewable: cert?.renewable ?? true,
    },
    validationLogic: revalidateLogic({ mode: "submit", modeAfterSubmission: "change" }),
    validators: {
      onSubmit: certFormSchema,
    },
    onSubmit: ({ value }) => {
      if (value.amount === undefined || value.ratePercent === undefined) {
        return;
      }

      saveCert.mutate({
        name: value.name.trim() || undefined,
        amount: value.amount,
        currency: value.currency,
        startedAt: new Date(`${value.startedAt}T00:00:00.000Z`),
        termMonths: value.termMonths,
        rateBps: Math.round(value.ratePercent * 100),
        bankId: value.bankId || null,
        payout: value.payout,
        renewable: value.renewable,
      });
    },
  });

  const saveCert = useMutation({
    mutationFn: (payload: Parameters<typeof client.certs.create>[0]) =>
      cert ? client.certs.update({ id: cert.id, ...payload }) : client.certs.create(payload),
    onSuccess: async () => {
      toast.success(isEditing ? m.certs_updated() : m.certs_created());

      if (!isEditing) {
        setNameEdited(false);
        setDateOpen(false);
        form.reset();
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: orpc.certs.key() }),
        queryClient.invalidateQueries({ queryKey: orpc.activity.key() }),
      ]);
      onDone?.();
    },
    onError: (error) =>
      toast.error(
        error instanceof Error ? error.message : isEditing ? m.certs_update_failed() : m.certs_create_failed(),
      ),
  });

  const clearSelectedRate = () => form.setFieldValue("rateId", "");
  const updateGeneratedName = (bankId: string, termMonths: number, startedAt: string) => {
    if (nameEdited || !Number.isFinite(termMonths) || termMonths < 1 || !startedAt) {
      return;
    }

    form.setFieldValue("name", generateName(bankId, termMonths, startedAt));
  };

  const formContent = (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        event.stopPropagation();
        void form.handleSubmit();
      }}
    >
      <FieldGroup>
        <form.Field name="rateId">
          {(field) => {
            const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid;
            return (
              <Field data-invalid={isInvalid}>
                <FieldLabel htmlFor={field.name}>{m.cert_form_rate()}</FieldLabel>
                <Combobox
                  items={offerOptions}
                  value={offerOptions.find((rate) => rate.id === field.state.value) ?? null}
                  onValueChange={(rate) => {
                    field.handleChange(rate?.id ?? "");
                    if (!rate) {
                      return;
                    }

                    form.setFieldValue("bankId", rate.bankId);
                    form.setFieldValue("currency", rate.currency);
                    form.setFieldValue("termMonths", rate.termMonths);
                    form.setFieldValue("ratePercent", rate.rateBps / 100);
                    form.setFieldValue("payout", rate.payout ?? "monthly");
                    updateGeneratedName(rate.bankId, rate.termMonths, form.getFieldValue("startedAt"));
                  }}
                  isItemEqualToValue={(item, value) => item.id === value.id}
                  itemToStringLabel={rateLabel}
                >
                  <ComboboxInput
                    id={field.name}
                    placeholder={m.cert_form_search_offers()}
                    showClear
                    aria-invalid={isInvalid}
                    className="w-full"
                  />
                  <ComboboxContent>
                    <ComboboxEmpty>{m.cert_form_no_offers()}</ComboboxEmpty>
                    <ComboboxList>
                      {(rate: OfferOption) => (
                        <ComboboxItem key={rate.id} value={rate}>
                          {rateLabel(rate)}
                        </ComboboxItem>
                      )}
                    </ComboboxList>
                  </ComboboxContent>
                </Combobox>
                <FieldDescription>{m.cert_form_offers_help()}</FieldDescription>
                {isInvalid && <FieldError errors={field.state.meta.errors} />}
              </Field>
            );
          }}
        </form.Field>

        <form.Subscribe selector={(state) => state.values.rateId}>
          {(rateId) =>
            rateId ? null : (
              <form.Field name="bankId">
                {(field) => {
                  const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid;
                  return (
                    <Field data-invalid={isInvalid}>
                      <FieldLabel htmlFor={field.name}>{m.cert_form_bank()}</FieldLabel>
                      <Combobox
                        items={bankOptions}
                        value={bankOptions.find((bank) => bank.id === field.state.value) ?? null}
                        onValueChange={(bank) => {
                          const bankId = bank?.id ?? "";
                          field.handleChange(bankId);
                          updateGeneratedName(
                            bankId,
                            form.getFieldValue("termMonths"),
                            form.getFieldValue("startedAt"),
                          );
                        }}
                        isItemEqualToValue={(item, value) => item.id === value.id}
                        itemToStringLabel={(bank) => bankDisplayName(bank, locale)}
                      >
                        <ComboboxInput
                          id={field.name}
                          placeholder={m.cert_form_search_banks()}
                          showClear
                          aria-invalid={isInvalid}
                          className="w-full"
                        />
                        <ComboboxContent>
                          <ComboboxEmpty>{m.cert_form_no_saved_banks()}</ComboboxEmpty>
                          <ComboboxList>
                            {(bank: (typeof bankOptions)[number]) => (
                              <ComboboxItem key={bank.id} value={bank}>
                                {bankDisplayName(bank, locale)}
                              </ComboboxItem>
                            )}
                          </ComboboxList>
                        </ComboboxContent>
                      </Combobox>
                      <FieldDescription className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span>{m.cert_form_bank_help()}</span>
                        <Link to="/banks" className="hover:text-foreground">
                          {m.cert_form_manage_banks()}
                        </Link>
                      </FieldDescription>
                      {isInvalid && <FieldError errors={field.state.meta.errors} />}
                    </Field>
                  );
                }}
              </form.Field>
            )
          }
        </form.Subscribe>

        <form.Field name="name">
          {(field) => {
            const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid;
            return (
              <Field data-invalid={isInvalid}>
                <FieldLabel htmlFor={field.name}>{m.cert_form_name()}</FieldLabel>
                <Input
                  id={field.name}
                  name={field.name}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(event) => {
                    setNameEdited(true);
                    field.handleChange(event.target.value);
                  }}
                  aria-invalid={isInvalid}
                  placeholder={m.cert_form_name_placeholder()}
                  autoComplete="off"
                />
                <FieldDescription>{m.cert_form_name_help()}</FieldDescription>
                {isInvalid && <FieldError errors={field.state.meta.errors} />}
              </Field>
            );
          }}
        </form.Field>

        <FieldGroup className="grid gap-4 sm:grid-cols-2">
          <form.Field name="amount">
            {(field) => {
              const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid;
              return (
                <Field data-invalid={isInvalid}>
                  <FieldLabel htmlFor={field.name}>{m.cert_form_amount()}</FieldLabel>
                  <Input
                    id={field.name}
                    name={field.name}
                    type="number"
                    min={1000}
                    step={1}
                    placeholder="1000"
                    value={field.state.value ?? ""}
                    onBlur={field.handleBlur}
                    onChange={(event) => {
                      const amount = event.target.valueAsNumber;
                      field.handleChange(Number.isNaN(amount) ? undefined : amount);
                    }}
                    aria-invalid={isInvalid}
                  />
                  {isInvalid && <FieldError errors={field.state.meta.errors} />}
                </Field>
              );
            }}
          </form.Field>

          <form.Field name="currency">
            {(field) => {
              const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid;
              return (
                <Field data-invalid={isInvalid}>
                  <FieldLabel htmlFor={field.name}>{m.cert_form_currency()}</FieldLabel>
                  <Combobox
                    items={currencyItems}
                    value={field.state.value}
                    onValueChange={(value) => {
                      if (!value) {
                        return;
                      }
                      field.handleChange(value);
                      clearSelectedRate();
                    }}
                  >
                    <ComboboxInput
                      id={field.name}
                      placeholder={m.cert_form_search_currencies()}
                      aria-invalid={isInvalid}
                      className="w-full"
                    />
                    <ComboboxContent>
                      <ComboboxEmpty>{m.cert_form_no_currencies()}</ComboboxEmpty>
                      <ComboboxList>
                        {(currency: (typeof currencies)[number]) => (
                          <ComboboxItem key={currency} value={currency}>
                            {currency}
                          </ComboboxItem>
                        )}
                      </ComboboxList>
                    </ComboboxContent>
                  </Combobox>
                  {isInvalid && <FieldError errors={field.state.meta.errors} />}
                </Field>
              );
            }}
          </form.Field>

          <form.Field name="startedAt">
            {(field) => {
              const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid;
              const selected = field.state.value ? parseDate(field.state.value) : undefined;
              return (
                <Field data-invalid={isInvalid}>
                  <FieldLabel htmlFor={field.name}>{m.cert_form_start_date()}</FieldLabel>
                  <Popover open={dateOpen} onOpenChange={setDateOpen}>
                    <PopoverTrigger
                      render={
                        <Button
                          id={field.name}
                          type="button"
                          variant="outline"
                          data-empty={!field.state.value}
                          className="data-[empty=true]:text-muted-foreground h-8 w-full justify-start px-2.5 text-start font-normal"
                          aria-invalid={isInvalid}
                        />
                      }
                    >
                      <CalendarIcon />
                      {field.state.value ? formatIsoDate(field.state.value) : m.cert_form_pick_date()}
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
                          const value = formatDateValue(date);
                          field.handleChange(value);
                          updateGeneratedName(form.getFieldValue("bankId"), form.getFieldValue("termMonths"), value);
                          setDateOpen(false);
                        }}
                        onDayClick={() => setDateOpen(false)}
                        required
                      />
                    </PopoverContent>
                  </Popover>
                  {isInvalid && <FieldError errors={field.state.meta.errors} />}
                </Field>
              );
            }}
          </form.Field>

          <form.Field name="termMonths">
            {(field) => {
              const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid;
              return (
                <Field data-invalid={isInvalid}>
                  <FieldLabel htmlFor={field.name}>{m.cert_form_term_years()}</FieldLabel>
                  <Input
                    id={field.name}
                    name={field.name}
                    type="number"
                    min={0.5}
                    max={50}
                    step={0.5}
                    value={Number.isNaN(field.state.value) ? "" : field.state.value / 12}
                    onBlur={field.handleBlur}
                    onChange={(event) => {
                      const years = event.target.valueAsNumber;
                      const months = Number.isNaN(years) ? Number.NaN : Math.round(years * 2) * 6;
                      field.handleChange(months);
                      clearSelectedRate();
                      updateGeneratedName(form.getFieldValue("bankId"), months, form.getFieldValue("startedAt"));
                    }}
                    aria-invalid={isInvalid}
                  />
                  <FieldDescription>{m.cert_form_term_help()}</FieldDescription>
                  {isInvalid && <FieldError errors={field.state.meta.errors} />}
                </Field>
              );
            }}
          </form.Field>

          <form.Field name="payout">
            {(field) => {
              const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid;
              return (
                <Field data-invalid={isInvalid}>
                  <FieldLabel htmlFor={field.name}>{m.cert_form_payout()}</FieldLabel>
                  <Select
                    items={payoutOptions}
                    value={field.state.value}
                    onValueChange={(value) => {
                      if (!value) {
                        return;
                      }
                      field.handleChange(value);
                    }}
                  >
                    <SelectTrigger id={field.name} className="w-full" aria-invalid={isInvalid}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {payoutOptions.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                  <FieldDescription>{m.cert_form_payout_help()}</FieldDescription>
                  {isInvalid && <FieldError errors={field.state.meta.errors} />}
                </Field>
              );
            }}
          </form.Field>

          <form.Field name="ratePercent">
            {(field) => {
              const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid;
              return (
                <Field data-invalid={isInvalid}>
                  <FieldLabel htmlFor={field.name}>{m.cert_form_rate_percent()}</FieldLabel>
                  <Input
                    id={field.name}
                    name={field.name}
                    type="number"
                    min={0}
                    max={100}
                    step={0.01}
                    placeholder="22"
                    value={field.state.value ?? ""}
                    onBlur={field.handleBlur}
                    onChange={(event) => {
                      const rate = event.target.valueAsNumber;
                      field.handleChange(Number.isNaN(rate) ? undefined : rate);
                      clearSelectedRate();
                    }}
                    aria-invalid={isInvalid}
                  />
                  <FieldDescription>{m.cert_form_rate_help()}</FieldDescription>
                  {isInvalid && <FieldError errors={field.state.meta.errors} />}
                </Field>
              );
            }}
          </form.Field>
        </FieldGroup>

        <form.Field name="renewable">
          {(field) => (
            <Field orientation="horizontal">
              <Checkbox
                id={field.name}
                name={field.name}
                checked={field.state.value}
                onCheckedChange={(checked) => field.handleChange(checked === true)}
              />
              <FieldContent>
                <FieldLabel htmlFor={field.name}>{m.cert_form_renewable()}</FieldLabel>
                <FieldDescription>{m.cert_form_renewable_help()}</FieldDescription>
              </FieldContent>
            </Field>
          )}
        </form.Field>
      </FieldGroup>

      {saveCert.isError && (
        <div className="mt-4">
          <Alert variant="destructive">
            <AlertCircleIcon />
            <AlertTitle>{isEditing ? m.certs_update_failed() : m.certs_create_failed()}</AlertTitle>
            <AlertDescription>
              {saveCert.error instanceof Error
                ? saveCert.error.message
                : isEditing
                  ? m.certs_update_failed()
                  : m.certs_create_failed()}
            </AlertDescription>
          </Alert>
        </div>
      )}

      <Field orientation="horizontal" className="mt-6 justify-end">
        <Button
          type="button"
          variant="outline"
          disabled={saveCert.isPending}
          onClick={() => {
            if (onDone) {
              onDone();
              return;
            }

            setNameEdited(false);
            setDateOpen(false);
            form.reset();
          }}
        >
          {onDone ? m.cert_form_cancel() : m.cert_form_reset()}
        </Button>
        <form.Subscribe selector={(state) => state.canSubmit}>
          {(canSubmit) => (
            <Button type="submit" disabled={!canSubmit || saveCert.isPending}>
              {saveCert.isPending && <Spinner data-icon="inline-start" />}
              {saveCert.isPending
                ? isEditing
                  ? m.cert_form_saving()
                  : m.cert_form_creating()
                : isEditing
                  ? m.cert_form_save_changes()
                  : m.cert_form_create()}
            </Button>
          )}
        </form.Subscribe>
      </Field>
    </form>
  );

  if (embedded) {
    return formContent;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{isEditing ? m.certs_edit_title() : m.certs_new_title()}</CardTitle>
        <CardDescription>{isEditing ? m.certs_edit_desc() : m.certs_new_desc()}</CardDescription>
      </CardHeader>
      <CardContent>{formContent}</CardContent>
    </Card>
  );
}
