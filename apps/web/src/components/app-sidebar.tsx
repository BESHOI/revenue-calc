"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@revenue-calc/ui/components/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@revenue-calc/ui/components/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@revenue-calc/ui/components/sidebar";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import {
  Building2Icon,
  ChevronsUpDownIcon,
  FileTextIcon,
  HistoryIcon,
  LandmarkIcon,
  LayoutDashboardIcon,
  LogOutIcon,
  MessageSquareIcon,
  PercentIcon,
  ScaleIcon,
  SettingsIcon,
  ShieldCheckIcon,
} from "lucide-react";
import type { ComponentProps } from "react";
import { toast } from "sonner";

import LanguageSwitcher from "@/components/language-switcher";
import ThemeSwitcher from "@/components/theme-switcher";
import { authClient } from "@/lib/auth-client";
import { m } from "@/paraglide/messages";
import { getTextDirection } from "@/paraglide/runtime";

type SessionUser = {
  name: string;
  email: string;
  image?: string | null;
};

export function AppSidebar({ user, ...props }: ComponentProps<typeof Sidebar> & { user: SessionUser | null }) {
  const { pathname } = useLocation();
  const dir = getTextDirection();

  const navItems = [
    { title: m.dashboard_title(), to: "/dashboard" as const, icon: LayoutDashboardIcon },
    { title: m.nav_certificates(), to: "/certificates" as const, icon: FileTextIcon },
    { title: m.nav_offers(), to: "/offers" as const, icon: PercentIcon },
    { title: m.nav_forecast(), to: "/forecast" as const, icon: ScaleIcon },
    { title: m.nav_banks(), to: "/banks" as const, icon: Building2Icon },
    { title: m.nav_activity(), to: "/activity" as const, icon: HistoryIcon },
    { title: m.common_settings(), to: "/settings" as const, icon: SettingsIcon },
  ];

  return (
    <Sidebar collapsible="icon" dir={dir} side={dir === "rtl" ? "right" : "left"} {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" tooltip={m.app_title()} render={<Link to="/dashboard" />}>
              <div className="bg-sidebar-primary text-sidebar-primary-foreground flex aspect-square size-8 items-center justify-center rounded-lg">
                <LandmarkIcon className="size-4" />
              </div>
              <div className="grid flex-1 text-start text-sm leading-tight">
                <span className="truncate font-medium">{m.app_title()}</span>
                <span className="text-muted-foreground truncate text-xs">{m.sidebar_certificates()}</span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>{m.sidebar_navigation()}</SidebarGroupLabel>
          <SidebarMenu>
            {navItems.map((item) => (
              <SidebarMenuItem key={item.to}>
                <SidebarMenuButton
                  tooltip={item.title}
                  isActive={pathname.startsWith(item.to)}
                  render={<Link to={item.to} />}
                >
                  <item.icon />
                  <span>{item.title}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>{user && <NavUser user={user} />}</SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

function NavUser({ user }: { user: SessionUser }) {
  const { isMobile } = useSidebar();
  const navigate = useNavigate();
  const menuSide = isMobile ? "bottom" : getTextDirection() === "rtl" ? "left" : "right";
  const initials = user.name
    .split(" ")
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger render={<SidebarMenuButton size="lg" className="aria-expanded:bg-muted" />}>
            <Avatar>
              {user.image && <AvatarImage src={user.image} alt={user.name} />}
              <AvatarFallback>{initials}</AvatarFallback>
            </Avatar>
            <div className="grid flex-1 text-start text-sm leading-tight">
              <span className="truncate font-medium">{user.name}</span>
              <span className="truncate text-xs">{user.email}</span>
            </div>
            <ChevronsUpDownIcon className="ms-auto size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-72" side={menuSide} align="end" sideOffset={4}>
            <DropdownMenuGroup>
              <DropdownMenuLabel className="p-0 font-normal">
                <div className="flex items-center gap-2 px-1 py-1.5 text-start text-sm">
                  <Avatar>
                    {user.image && <AvatarImage src={user.image} alt={user.name} />}
                    <AvatarFallback>{initials}</AvatarFallback>
                  </Avatar>
                  <div className="grid flex-1 text-start text-sm leading-tight">
                    <span className="truncate font-medium">{user.name}</span>
                    <span className="truncate text-xs">{user.email}</span>
                  </div>
                </div>
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <div className="flex flex-col gap-3 p-2">
              <div className="flex flex-col gap-1.5">
                <span className="text-muted-foreground text-xs">{m.language_label()}</span>
                <LanguageSwitcher />
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-muted-foreground text-xs">{m.settings_theme()}</span>
                <ThemeSwitcher />
              </div>
            </div>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem onClick={() => void navigate({ to: "/feedback" })}>
                <MessageSquareIcon />
                {m.nav_feedback()}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => void navigate({ to: "/legal" })}>
                <ShieldCheckIcon />
                {m.nav_legal()}
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem onClick={() => void navigate({ to: "/settings" })}>
                <SettingsIcon />
                {m.common_settings()}
              </DropdownMenuItem>
              <DropdownMenuItem
                variant="destructive"
                onClick={() => {
                  void authClient
                    .signOut({
                      fetchOptions: {
                        onSuccess: () => {
                          void navigate({ to: "/" });
                        },
                        onError: () => {
                          toast.error(m.common_error());
                        },
                      },
                    })
                    .catch(() => {
                      toast.error(m.common_error());
                    });
                }}
              >
                <LogOutIcon />
                {m.auth_sign_out()}
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
