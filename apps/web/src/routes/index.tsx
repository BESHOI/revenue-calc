import { createFileRoute } from "@tanstack/react-router";

import { redirectTo } from "@/lib/redirect";

export const Route = createFileRoute("/")({
  beforeLoad: () => {
    redirectTo({ to: "/dashboard" });
  },
});
