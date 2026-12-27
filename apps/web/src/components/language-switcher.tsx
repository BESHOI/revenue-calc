import { Tabs, TabsList, TabsTrigger } from "@revenue-calc/ui/components/tabs";
import { AlignLeftIcon, AlignRightIcon } from "lucide-react";

import { m } from "@/paraglide/messages";
import { getLocale, locales, setLocale } from "@/paraglide/runtime";

const localeLabel = { ar: () => m.language_arabic(), en: () => m.language_english() } as const;
const localeIcon = { ar: AlignRightIcon, en: AlignLeftIcon } as const;

export default function LanguageSwitcher() {
  // No reactive state needed: `setLocale()` performs a full document
  // navigation, so the next document renders with the new locale.
  const current = getLocale();

  return (
    <Tabs
      value={current}
      onValueChange={(value) => {
        const next = locales.find((locale) => locale === value);
        if (next) {
          void setLocale(next);
        }
      }}
    >
      <TabsList aria-label={m.language_label()}>
        {locales.map((locale) => {
          const Icon = localeIcon[locale];

          return (
            <TabsTrigger key={locale} value={locale}>
              <Icon />
              {localeLabel[locale]()}
            </TabsTrigger>
          );
        })}
      </TabsList>
    </Tabs>
  );
}
