import { Button } from "@revenue-calc/ui/components/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@revenue-calc/ui/components/field";
import { Input } from "@revenue-calc/ui/components/input";
import { useForm } from "@tanstack/react-form";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";

import { authClient } from "@/lib/auth-client";
import { m } from "@/paraglide/messages";

import Loader from "./loader";

export default function SignUpForm({ onSwitchToSignIn }: { onSwitchToSignIn: () => void }) {
  const navigate = useNavigate({ from: "/" });
  const { isPending } = authClient.useSession();
  const [mode, setMode] = useState<"magic" | "password">("password");

  const form = useForm({
    defaultValues: { name: "", email: "", password: "" },
    validators: {
      onSubmit: z
        .object({
          name: z.string().min(2, m.auth_name_min()),
          email: z.email(m.auth_invalid_email()),
          password: z.string(),
        })
        .superRefine((val, ctx) => {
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
        const nameToSend = value.name?.trim() || derived;
        const { error } = await authClient.signIn.magicLink({
          email: value.email,
          name: nameToSend,
          callbackURL: new URL("/dashboard", window.location.origin).toString(),
        });
        if (error) {
          toast.error(error.message || m.auth_failed_send());
        } else {
          toast.success(m.auth_check_email());
        }
      } else {
        await authClient.signUp.email(
          { email: value.email, password: value.password, name: value.name },
          {
            onSuccess: () => {
              void navigate({ to: "/dashboard" });
              toast.success(m.auth_sign_up_success());
            },
            onError: (error) => {
              toast.error(error.error.message || m.auth_sign_up_failed());
            },
          },
        );
      }
    },
  });

  if (isPending) {
    return <Loader />;
  }

  return (
    <div className="mx-auto mt-10 w-full max-w-md">
      <h1 className="mb-6 text-center text-3xl font-bold">{m.auth_create_account()}</h1>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          void form.handleSubmit();
        }}
      >
        <FieldGroup>
          <form.Field name="name">
            {(field) => {
              const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid;
              return (
                <Field data-invalid={isInvalid}>
                  <FieldLabel htmlFor={field.name}>{m.common_name()}</FieldLabel>
                  <Input
                    id={field.name}
                    name={field.name}
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                    aria-invalid={isInvalid}
                    placeholder={m.auth_name_placeholder()}
                    autoComplete="name"
                  />
                  {isInvalid && <FieldError errors={field.state.meta.errors} />}
                </Field>
              );
            }}
          </form.Field>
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
                      autoComplete="new-password"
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
                    : m.common_submitting()
                  : mode === "magic"
                    ? m.auth_send_magic_link()
                    : m.auth_sign_up()}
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
        <Button variant="link" onClick={onSwitchToSignIn} className="text-indigo-600 hover:text-indigo-800">
          {m.auth_have_account()}
        </Button>
      </div>
    </div>
  );
}
