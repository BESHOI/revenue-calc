import { Button } from "@revenue-calc/ui/components/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@revenue-calc/ui/components/field";
import { Input } from "@revenue-calc/ui/components/input";
import { useForm } from "@tanstack/react-form";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";

import LanguageSwitcher from "@/components/language-switcher";
import SignUpForm from "@/components/sign-up-form";
import { authClient } from "@/lib/auth-client";
import { m } from "@/paraglide/messages";

export const Route = createFileRoute("/login")({
  component: RouteComponent,
});

function RouteComponent() {
  const [showSignIn, setShowSignIn] = useState(true);
  return (
    <main className="w-full px-4 py-6 sm:px-6">
      {showSignIn ? (
        <MagicOrPasswordForm onSwitchToSignUp={() => setShowSignIn(false)} />
      ) : (
        <SignUpForm onSwitchToSignIn={() => setShowSignIn(true)} />
      )}
      <div className="mx-auto mt-6 flex w-full max-w-md justify-center">
        <LanguageSwitcher />
      </div>
    </main>
  );
}

function MagicOrPasswordForm({ onSwitchToSignUp }: { onSwitchToSignUp: () => void }) {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"magic" | "password">("password");

  const form = useForm({
    defaultValues: { email: "", password: "" },
    validators: {
      onSubmit: z.object({ email: z.email(m.auth_invalid_email()), password: z.string() }).superRefine((val, ctx) => {
        if (mode === "password" && (!val.password || val.password.length < 8)) {
          ctx.addIssue({ code: "custom", message: m.auth_password_min(), path: ["password"] });
        }
      }),
    },
    onSubmit: async ({ value }) => {
      if (mode === "magic") {
        const derived = value.email
          .split("@")[0]
          .replaceAll(/[._-]+/g, " ")
          .replaceAll(/\b\w/g, (c) => c.toUpperCase())
          .trim();
        const { error } = await authClient.signIn.magicLink({
          email: value.email,
          name: derived,
          callbackURL: new URL("/dashboard", window.location.origin).toString(),
        });
        if (error) {
          toast.error(error.message || m.auth_failed_send());
        } else {
          toast.success(m.auth_check_email());
        }
      } else {
        await authClient.signIn.email(
          { email: value.email, password: value.password },
          {
            onSuccess: () => {
              toast.success(m.auth_sign_in_success());
              void navigate({ to: "/dashboard" });
            },
            onError: (err) => {
              toast.error(err.error.message || m.auth_sign_in_failed());
            },
          },
        );
      }
    },
  });

  return (
    <div className="mx-auto mt-10 w-full max-w-md">
      <h1 className="mb-2 text-center text-3xl font-bold">{m.auth_welcome_back()}</h1>
      <p className="text-muted-foreground mb-6 text-center text-sm">
        {mode === "magic" ? m.auth_enter_magic() : m.auth_enter_password()}
      </p>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          void form.handleSubmit();
        }}
      >
        <FieldGroup>
          <form.Field name="email">
            {(field) => {
              const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid;
              return (
                <Field data-invalid={isInvalid}>
                  <FieldLabel htmlFor={field.name}>{m.common_email()}</FieldLabel>
                  <Input
                    id={field.name}
                    name={field.name}
                    type="email"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                    aria-invalid={isInvalid}
                    placeholder="you@example.com"
                    autoComplete="email"
                  />
                  {isInvalid && <FieldError errors={field.state.meta.errors} />}
                </Field>
              );
            }}
          </form.Field>

          {mode === "password" && (
            <form.Field name="password">
              {(field) => {
                const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid;
                return (
                  <Field data-invalid={isInvalid}>
                    <FieldLabel htmlFor={field.name}>{m.common_password()}</FieldLabel>
                    <Input
                      id={field.name}
                      name={field.name}
                      type="password"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      aria-invalid={isInvalid}
                      autoComplete="current-password"
                    />
                    {isInvalid && <FieldError errors={field.state.meta.errors} />}
                  </Field>
                );
              }}
            </form.Field>
          )}
        </FieldGroup>

        <div className="mt-4 flex flex-col gap-2">
          <form.Subscribe selector={(s) => ({ canSubmit: s.canSubmit, isSubmitting: s.isSubmitting })}>
            {({ canSubmit, isSubmitting }) => (
              <Button type="submit" className="w-full" disabled={!canSubmit || isSubmitting}>
                {isSubmitting
                  ? mode === "magic"
                    ? m.auth_sending()
                    : m.auth_signing_in()
                  : mode === "magic"
                    ? m.auth_send_magic_link()
                    : m.auth_sign_in_password()}
              </Button>
            )}
          </form.Subscribe>
          <Button
            type="button"
            variant="link"
            className="w-full"
            onClick={() => setMode(mode === "magic" ? "password" : "magic")}
          >
            {mode === "magic" ? m.auth_use_password() : m.auth_use_magic()}
          </Button>
        </div>
      </form>

      <div className="mt-4 text-center">
        <Button variant="link" onClick={onSwitchToSignUp} className="text-indigo-600 hover:text-indigo-800">
          {m.auth_need_account()}
        </Button>
      </div>
    </div>
  );
}
