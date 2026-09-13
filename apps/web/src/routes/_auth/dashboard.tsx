import { createFileRoute } from "@tanstack/react-router";

import { m } from "@/paraglide/messages";

export const Route = createFileRoute("/_auth/dashboard")({
  component: RouteComponent,
});

function RouteComponent() {
  const { session } = Route.useRouteContext();

  return (
    <div>
      <h1>{m.dashboard_title()}</h1>
      <p>{m.dashboard_welcome({ name: session.data?.user.name ?? "" })}</p>
    </div>
  );
}
