import { Outlet, createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_auth/banks")({
  component: BankLayout,
});

function BankLayout() {
  return <Outlet />;
}
