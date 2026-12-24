import { cn } from "@revenue-calc/ui/lib/utils";

type BankLogoProps = {
  bank: { id: string; shortName: string };
  className?: string;
};

export function BankLogo({ bank, className }: BankLogoProps) {
  const words = bank.shortName.split(/\s+/);
  const initials = (words.length > 1 ? words.map((part) => part[0]).join("") : bank.shortName)
    .slice(0, 4)
    .toUpperCase();

  return (
    <span
      className={cn(
        "relative flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-white",
        className,
      )}
    >
      <span className="text-muted-foreground text-[10px] font-semibold">{initials}</span>
      <img
        src={`/bank-logos/${bank.id}.png`}
        alt=""
        className="absolute inset-0 size-full bg-white object-contain p-1"
        loading="lazy"
        onError={(event) => {
          event.currentTarget.style.display = "none";
        }}
      />
    </span>
  );
}
