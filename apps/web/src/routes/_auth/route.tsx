import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@revenue-calc/ui/components/breadcrumb";
import { Separator } from "@revenue-calc/ui/components/separator";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@revenue-calc/ui/components/sidebar";
import { useQuery } from "@tanstack/react-query";
import { Link, Outlet, createFileRoute, useLocation } from "@tanstack/react-router";

import { AppSidebar } from "@/components/app-sidebar";
import { getUser } from "@/functions/get-user";
import { bankDisplayName } from "@/lib/bank-names";
import { redirectTo } from "@/lib/redirect";
import { m } from "@/paraglide/messages";
import { getLocale } from "@/paraglide/runtime";
import { orpc } from "@/utils/orpc";

export const Route = createFileRoute("/_auth")({
  component: AuthLayout,
  beforeLoad: async () => {
    const data = await getUser();
    if (!data.session?.user) {
      redirectTo({ to: "/login" });
    }
    if (!data.session.user.onboardedAt) {
      redirectTo({ to: "/onboarding" });
    }
    return { session: { data: data.session } };
  },
});

function AuthLayout() {
  const { session } = Route.useRouteContext();
  const { pathname } = useLocation();
  const locale = getLocale();
  const bankId = pathname.match(/^\/banks\/([^/]+)$/)?.[1];
  const isImport = pathname.startsWith("/import");
  const banksQuery = useQuery({ ...orpc.banks.list.queryOptions(), enabled: bankId !== null && bankId !== undefined });
  const bank = banksQuery.data?.find((item) => item.id === bankId);
  const bankName = bank ? bankDisplayName(bank, locale) : undefined;
  const pageTitle = pathname.startsWith("/settings")
    ? m.common_settings()
    : pathname.startsWith("/certificates")
      ? m.nav_certificates()
      : pathname.startsWith("/import")
        ? m.import_title()
        : pathname.startsWith("/offers")
          ? m.nav_offers()
          : pathname.startsWith("/activity")
            ? m.nav_activity()
            : pathname.startsWith("/feedback")
              ? m.nav_feedback()
              : pathname.startsWith("/legal")
                ? m.nav_legal()
                : pathname.startsWith("/banks")
                  ? m.nav_banks()
                  : m.dashboard_title();

  return (
    <SidebarProvider>
      <AppSidebar user={session.data?.user ?? null} />
      <SidebarInset>
        <header className="flex h-16 shrink-0 items-center border-b transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-12">
          <div className="flex w-full items-center gap-2 px-4 sm:px-6">
            <SidebarTrigger className="-ms-1" />
            <Separator orientation="vertical" className="me-2 data-vertical:h-4 data-vertical:self-auto" />
            <Breadcrumb>
              <BreadcrumbList>
                <BreadcrumbItem className="hidden md:block">
                  <BreadcrumbLink render={<Link to="/dashboard" />}>{m.app_title()}</BreadcrumbLink>
                </BreadcrumbItem>
                <BreadcrumbSeparator className="hidden md:block" />
                {bankName ? (
                  <>
                    <BreadcrumbItem>
                      <BreadcrumbLink render={<Link to="/banks" activeOptions={{ exact: true }} />}>
                        {m.nav_banks()}
                      </BreadcrumbLink>
                    </BreadcrumbItem>
                    <BreadcrumbSeparator />
                    <BreadcrumbItem>
                      <BreadcrumbPage>{bankName}</BreadcrumbPage>
                    </BreadcrumbItem>
                  </>
                ) : isImport ? (
                  <>
                    <BreadcrumbItem>
                      <BreadcrumbLink render={<Link to="/certificates" />}>{m.nav_certificates()}</BreadcrumbLink>
                    </BreadcrumbItem>
                    <BreadcrumbSeparator />
                    <BreadcrumbItem>
                      <BreadcrumbPage>{pageTitle}</BreadcrumbPage>
                    </BreadcrumbItem>
                  </>
                ) : (
                  <BreadcrumbItem>
                    <BreadcrumbPage>{pageTitle}</BreadcrumbPage>
                  </BreadcrumbItem>
                )}
              </BreadcrumbList>
            </Breadcrumb>
          </div>
        </header>
        <div className="flex flex-1 flex-col">
          <div className="flex w-full flex-col gap-6 px-4 py-6 sm:px-6">
            <Outlet />
          </div>
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
