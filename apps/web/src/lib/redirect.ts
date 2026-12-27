import { redirect } from "@tanstack/react-router";
import type { RedirectOptions } from "@tanstack/react-router";

export function redirectTo(options: RedirectOptions): never {
  redirect({ ...options, throw: true });
  throw new Error("Redirect was not thrown");
}
