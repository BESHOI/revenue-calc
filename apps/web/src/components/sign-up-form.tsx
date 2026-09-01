import { Button } from "@revenue-calc/ui/components/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@revenue-calc/ui/components/field";
import { Input } from "@revenue-calc/ui/components/input";
import { useForm } from "@tanstack/react-form";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import * as z from "zod";

import { authClient } from "@/lib/auth-client";

import Loader from "./loader";

export default function SignUpForm({ onSwitchToSignIn }: { onSwitchToSignIn: () => void }) {
  const navigate = useNavigate({ from: "/" });
  const { isPending } = authClient.useSession();
  const [mode, setMode] = useState<"magic" | "password">("magic");

  const form = useForm({
    defaultValues: { name: "", email: "", password: "" },
    validators: {
      onSubmit: z
        .object({
          name: z.string().min(2, "Name must be at least 2 characters"),
          email: z.email("Invalid email address"),
          password: z.string(),
        })
        .superRefine((val, ctx) => {
          if (mode === "password" && (!val.password || val.password.length < 8)) {
            ctx.addIssue({ code: "custom", message: "Password must be at least 8 characters", path: ["password"] });
          }
        }),
    },
    onSubmit: async ({ value }) => {
      if (mode === "magic") {
        const derived = value.email
          .split("@")[0]
          .replace(/[._-]+/g, " ")
          .replace(/\b\w/g, (c) => c.toUpperCase())
          .trim();
        const nameToSend = value.name?.trim() || derived;
        const { error } = await authClient.signIn.magicLink({
          email: value.email,
          name: nameToSend,
          callbackURL: "/dashboard",
        });
        if (error) toast.error(error.message || "Failed to send link");
        else toast.success("Check email for magic link (or server log in dev)");
      } else {
        await authClient.signUp.email(
          { email: value.email, password: value.password!, name: value.name },
          {
            onSuccess: () => {
              navigate({ to: "/dashboard" });
              toast.success("Sign up successful");
            },
            onError: (error) => {
              toast.error(error.error.message || error.error.statusText);
            },
          },
        );
      }
    },
  });

  if (isPending) return <Loader />;

  return (
    <div className="mx-auto mt-10 w-full max-w-md p-6">
      <h1 className="mb-6 text-center text-3xl font-bold">Create Account</h1>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          form.handleSubmit();
        }}
      >
        <FieldGroup>
          <form.Field name="name">
            {(field) => {
              const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid;
              return (
                <Field data-invalid={isInvalid}>
                  <FieldLabel htmlFor={field.name}>Name</FieldLabel>
                  <Input
                    id={field.name}
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                    aria-invalid={isInvalid}
                    placeholder="John Doe"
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
                  <FieldLabel htmlFor={field.name}>Email</FieldLabel>
                  <Input
                    id={field.name}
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
                    <FieldLabel htmlFor={field.name}>Password</FieldLabel>
                    <Input
                      id={field.name}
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

        <div className="mt-4 space-y-2">
          <form.Subscribe selector={(s) => ({ canSubmit: s.canSubmit, isSubmitting: s.isSubmitting })}>
            {({ canSubmit, isSubmitting }) => (
              <Button type="submit" className="w-full" disabled={!canSubmit || isSubmitting}>
                {isSubmitting
                  ? mode === "magic"
                    ? "Sending..."
                    : "Submitting..."
                  : mode === "magic"
                    ? "Send magic link"
                    : "Sign Up"}
              </Button>
            )}
          </form.Subscribe>
          <Button
            type="button"
            variant="link"
            className="w-full"
            onClick={() => setMode(mode === "magic" ? "password" : "magic")}
          >
            {mode === "magic" ? "Use password instead" : "Use magic link instead"}
          </Button>
        </div>
      </form>

      <div className="mt-4 text-center">
        <Button variant="link" onClick={onSwitchToSignIn} className="text-indigo-600 hover:text-indigo-800">
          Already have an account? Sign In
        </Button>
      </div>
    </div>
  );
}
