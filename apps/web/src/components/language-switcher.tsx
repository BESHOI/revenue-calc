import { Button } from "@revenue-calc/ui/components/button";

import { m } from "@/paraglide/messages";
import { getLocale, locales, setLocale } from "@/paraglide/runtime";

const localeLabel = { ar: () => m.language_arabic(), en: () => m.language_english() } as const;

export default function LanguageSwitcher() {
  // No reactive state needed: `setLocale()` performs a full document
  // navigation, so the next document renders with the new locale.
  const current = getLocale();

  return (
    <div className="flex items-center gap-1" role="group" aria-label={m.language_label()}>
      {locales.map((locale) => (
        <Button
          key={locale}
          type="button"
          size="sm"
          variant={locale === current ? "default" : "outline"}
          onClick={() => setLocale(locale)}
          aria-pressed={locale === current}
        >
          {localeLabel[locale]()}
        </Button>
      ))}
    </div>
  );
}
