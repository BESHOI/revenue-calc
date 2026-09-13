import { Link } from "@tanstack/react-router";

import { m } from "@/paraglide/messages";

import LanguageSwitcher from "./language-switcher";
import UserMenu from "./user-menu";

export default function Header() {
  // Canonical paths: the router `rewrite` maps them to localized URLs.
  const links = [
    { to: "/", label: m.nav_home() },
    { to: "/dashboard", label: m.dashboard_title() },
  ] as const;

  return (
    <div>
      <div className="flex flex-row items-center justify-between px-2 py-1">
        <nav className="flex gap-4 text-lg">
          {links.map(({ to, label }) => {
            return (
              <Link key={to} to={to}>
                {label}
              </Link>
            );
          })}
        </nav>
        <div className="flex items-center gap-2">
          <LanguageSwitcher />
          <UserMenu />
        </div>
      </div>
      <hr />
    </div>
  );
}
