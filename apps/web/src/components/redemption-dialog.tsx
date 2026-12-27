import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@revenue-calc/ui/components/dialog";

import { CertificateSwitchPanel } from "@/components/certificate-switch-panel";
import type { BreakSwitchCert, BreakSwitchOffer, RedemptionPolicyRecord } from "@/lib/break-switch";
import { m } from "@/paraglide/messages";

export function RedemptionDialog({
  cert,
  onClose,
  allRates,
  currentOffers,
  policies,
  savedBankIds,
  bankLabel,
  now,
}: {
  cert: BreakSwitchCert;
  onClose: () => void;
  allRates: Array<BreakSwitchOffer>;
  currentOffers: Array<BreakSwitchOffer>;
  policies: Array<RedemptionPolicyRecord>;
  savedBankIds: Set<string>;
  bankLabel: (bankId: string) => string;
  now: Date;
}) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{m.redeem_dialog_title()}</DialogTitle>
          <DialogDescription>{m.redeem_dialog_desc({ name: cert.name })}</DialogDescription>
        </DialogHeader>

        <CertificateSwitchPanel
          cert={cert}
          allRates={allRates}
          currentOffers={currentOffers}
          policies={policies}
          savedBankIds={savedBankIds}
          bankLabel={bankLabel}
          now={now}
          onSaved={onClose}
          onCancel={onClose}
        />
      </DialogContent>
    </Dialog>
  );
}
