import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@revenue-calc/ui/components/alert-dialog";
import { Button } from "@revenue-calc/ui/components/button";
import { Checkbox } from "@revenue-calc/ui/components/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@revenue-calc/ui/components/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@revenue-calc/ui/components/field";
import { Input } from "@revenue-calc/ui/components/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@revenue-calc/ui/components/select";
import { Spinner } from "@revenue-calc/ui/components/spinner";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { dateKey, localDateKey, rateBefore } from "@/lib/cert-metrics";
import { formatIsoDate } from "@/lib/date";
import { formatPercentBps } from "@/lib/format";
import { m } from "@/paraglide/messages";
import { getLocale } from "@/paraglide/runtime";
import { client, orpc } from "@/utils/orpc";

type RateChangeCert = {
  id: string;
  name: string;
  bankId: string | null;
  startedAt: Date;
  matureAt: Date;
  rateBps: number;
  rateChanges?: Array<{ effectiveOn: string; rateBps: number }>;
};

type BankOption = {
  id: string;
  name: string;
  shortName: string;
};

function parseRateBps(value: string) {
  const rate = Number(value);
  if (!value.trim() || !Number.isFinite(rate)) {
    return null;
  }
  return Math.round(rate * 100);
}

export function BulkRateChangeDialog({
  open,
  onClose,
  certs,
  banks,
  bankLabel,
  today,
}: {
  open: boolean;
  onClose: () => void;
  certs: Array<RateChangeCert>;
  banks: Array<BankOption>;
  bankLabel: (bankId: string) => string;
  today: Date;
}) {
  const locale = getLocale();
  const queryClient = useQueryClient();
  const [bankId, setBankId] = useState("");
  const [oldRate, setOldRate] = useState("");
  const [newRate, setNewRate] = useState("");
  const [effectiveOn, setEffectiveOn] = useState(localDateKey(today));
  const [note, setNote] = useState("");
  const [excludedIds, setExcludedIds] = useState<Set<string>>(new Set());
  const [confirmOpen, setConfirmOpen] = useState(false);

  const bankItems = banks.map((bank) => ({ value: bank.id, label: `${bank.shortName} · ${bank.name}` }));
  const oldRateBps = oldRate.trim() ? parseRateBps(oldRate) : null;
  const newRateBps = parseRateBps(newRate);
  const dateValid = /^\d{4}-\d{2}-\d{2}$/.test(effectiveOn);
  const matches = certs.filter((cert) => {
    if (!bankId || !dateValid || cert.bankId !== bankId) {
      return false;
    }
    const startKey = dateKey(cert.startedAt);
    const matureKey = dateKey(cert.matureAt);
    if (effectiveOn < startKey || effectiveOn >= matureKey) {
      return false;
    }
    if (oldRateBps !== null && oldRateBps !== undefined && rateBefore(cert, effectiveOn) !== oldRateBps) {
      return false;
    }
    return true;
  });
  const selected = matches.filter((cert) => !excludedIds.has(cert.id));
  const existingCount = selected.filter((cert) =>
    (cert.rateChanges ?? []).some((change) => change.effectiveOn === effectiveOn),
  ).length;
  const canSubmit = selected.length > 0 && newRateBps !== null && newRateBps !== undefined && dateValid;

  const apply = useMutation({
    mutationFn: (input: { certIds: Array<string>; effectiveOn: string; rateBps: number; note?: string | null }) =>
      client.certs.applyRateChange(input),
    onSuccess: async (result) => {
      toast.success(m.rate_change_success({ count: result.changed }));
      setConfirmOpen(false);
      setOldRate("");
      setNewRate("");
      setNote("");
      setExcludedIds(new Set());
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: orpc.certs.key() }),
        queryClient.invalidateQueries({ queryKey: orpc.activity.key() }),
      ]);
      onClose();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : m.rate_change_failed()),
  });

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next && !apply.isPending) {
            onClose();
          }
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{m.rate_change_title()}</DialogTitle>
            <DialogDescription>{m.rate_change_desc()}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <FieldGroup className="grid gap-3 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="rate-change-bank">{m.certs_filter_bank()}</FieldLabel>
                <Select
                  items={bankItems}
                  value={bankId}
                  onValueChange={(value) => {
                    if (!value) {
                      return;
                    }
                    setBankId(value);
                    setExcludedIds(new Set());
                  }}
                >
                  <SelectTrigger id="rate-change-bank" className="w-full">
                    <SelectValue placeholder={m.certs_filter_bank_placeholder()} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {banks.map((bank) => (
                        <SelectItem key={bank.id} value={bank.id}>
                          {bank.shortName} · {bank.name}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="rate-change-effective">{m.rate_change_effective()}</FieldLabel>
                <Input
                  id="rate-change-effective"
                  type="date"
                  value={effectiveOn}
                  onChange={(event) => {
                    setEffectiveOn(event.target.value);
                    setExcludedIds(new Set());
                  }}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="rate-change-old">{m.rate_change_old_rate()}</FieldLabel>
                <Input
                  id="rate-change-old"
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  value={oldRate}
                  onChange={(event) => {
                    setOldRate(event.target.value);
                    setExcludedIds(new Set());
                  }}
                  placeholder="20.5"
                />
                <FieldDescription>{m.rate_change_old_help()}</FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="rate-change-new">{m.rate_change_new_rate()}</FieldLabel>
                <Input
                  id="rate-change-new"
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  value={newRate}
                  onChange={(event) => setNewRate(event.target.value)}
                  placeholder="18"
                />
              </Field>
            </FieldGroup>
            <Field>
              <FieldLabel htmlFor="rate-change-note">{m.rate_change_note()}</FieldLabel>
              <Input
                id="rate-change-note"
                value={note}
                maxLength={240}
                onChange={(event) => setNote(event.target.value)}
              />
            </Field>
            <div className="rounded-md border p-3">
              <div className="text-sm font-medium">{m.rate_change_matches({ count: selected.length })}</div>
              {matches.length > 0 ? (
                <ul className="mt-2 max-h-56 divide-y overflow-y-auto">
                  {matches.map((cert) => (
                    <li key={cert.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                      <div className="flex min-w-0 items-center gap-2">
                        <Checkbox
                          checked={!excludedIds.has(cert.id)}
                          onCheckedChange={(checked) =>
                            setExcludedIds((current) => {
                              const next = new Set(current);
                              if (checked === true) {
                                next.delete(cert.id);
                              } else {
                                next.add(cert.id);
                              }
                              return next;
                            })
                          }
                          aria-label={cert.name}
                        />
                        <div className="min-w-0">
                          <div className="truncate font-medium">{cert.name}</div>
                          <div className="text-muted-foreground text-xs">
                            {bankLabel(bankId)} · {formatPercentBps(rateBefore(cert, effectiveOn), locale)} →{" "}
                            {newRateBps !== null && newRateBps !== undefined
                              ? formatPercentBps(newRateBps, locale)
                              : "—"}
                          </div>
                        </div>
                      </div>
                      <div className="text-muted-foreground text-xs">{formatIsoDate(effectiveOn)}</div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground mt-1 text-xs">{m.rate_change_no_matches()}</p>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={apply.isPending} onClick={onClose}>
              {m.common_cancel()}
            </Button>
            <Button type="button" disabled={!canSubmit || apply.isPending} onClick={() => setConfirmOpen(true)}>
              {m.rate_change_submit()}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={confirmOpen}
        onOpenChange={(next) => {
          if (!next && apply.isPending) {
            return;
          }
          setConfirmOpen(next);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{m.rate_change_confirm_title({ count: selected.length })}</AlertDialogTitle>
            <AlertDialogDescription>
              {m.rate_change_confirm_desc({
                from: oldRate.trim() ? `${oldRate}%` : "—",
                to: newRateBps !== null && newRateBps !== undefined ? `${newRateBps / 100}%` : "—",
                date: formatIsoDate(effectiveOn),
                count: selected.length,
              })}
              {existingCount > 0 && (
                <span className="text-destructive mt-2 block">
                  {m.rate_change_confirm_replace({ count: existingCount, date: formatIsoDate(effectiveOn) })}
                </span>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button type="button" variant="outline" disabled={apply.isPending} onClick={() => setConfirmOpen(false)}>
              {m.common_cancel()}
            </Button>
            <Button
              type="button"
              disabled={apply.isPending || newRateBps === null || newRateBps === undefined}
              onClick={() => {
                if (newRateBps === null || newRateBps === undefined) {
                  return;
                }
                apply.mutate({
                  certIds: selected.map((cert) => cert.id),
                  effectiveOn,
                  rateBps: newRateBps,
                  note: note.trim() || null,
                });
              }}
            >
              {apply.isPending && <Spinner data-icon="inline-start" />}
              {m.rate_change_confirm_yes()}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
