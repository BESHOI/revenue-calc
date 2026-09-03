import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";

import { getUser } from "@/functions/get-user";

export const Route = createFileRoute("/_auth")({
  component: AuthLayout,
  beforeLoad: async () => {
    const data = await getUser();
    if (!data?.user) {
      throw redirect({
        to: "/login",
      });
    }
    return { session: { data } };
  },
});

function AuthLayout() {
  return <Outlet />;
}
