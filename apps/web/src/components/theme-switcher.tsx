import { Tabs, TabsList, TabsTrigger } from "@revenue-calc/ui/components/tabs";
import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react";
import { useTheme } from "next-themes";

import { m } from "@/paraglide/messages";

const themes = ["system", "light", "dark"] as const;

const labels = {
  system: () => m.theme_system(),
  light: () => m.theme_light(),
  dark: () => m.theme_dark(),
} as const;

const icons = {
  system: MonitorIcon,
  light: SunIcon,
  dark: MoonIcon,
} as const;

export default function ThemeSwitcher() {
  const { theme, setTheme } = useTheme();

  return (
    <Tabs value={theme ?? "system"} onValueChange={setTheme}>
      <TabsList aria-label={m.settings_theme()}>
        {themes.map((option) => {
          const Icon = icons[option];

          return (
            <TabsTrigger key={option} value={option}>
              <Icon />
              {labels[option]()}
            </TabsTrigger>
          );
        })}
      </TabsList>
    </Tabs>
  );
}
