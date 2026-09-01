import { Button } from "@revenue-calc/ui/components/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@revenue-calc/ui/components/field";
import { Input } from "@revenue-calc/ui/components/input";
import { useForm } from "@tanstack/react-form";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import * as z from "zod";

import SignUpForm from "@/components/sign-up-form";
import { authClient } from "@/lib/auth-client";

export const Route = createFileRoute("/login")({
  component: RouteComponent,
});

function RouteComponent() {
  const [showSignIn, setShowSignIn] = useState(true);
  return showSignIn ? (
    <MagicOrPasswordForm onSwitchToSignUp={() => setShowSignIn(false)} />
  ) : (
    <SignUpForm onSwitchToSignIn={() => setShowSignIn(true)} />
  );
}

function MagicOrPasswordForm({ onSwitchToSignUp }: { onSwitchToSignUp: () => void }) {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"magic" | "password">("magic");

  const form = useForm({
    defaultValues: { email: "", password: "" },
    validators: {
      onSubmit: z.object({ email: z.email("Invalid email address"), password: z.string() }).superRefine((val, ctx) => {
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
        const { error } = await authClient.signIn.magicLink({
          email: value.email,
          name: derived,
          callbackURL: "/dashboard",
        });
        if (error) toast.error(error.message || "Failed to send link");
        else toast.success("Check email for magic link (or server log in dev)");
      } else {
        await authClient.signIn.email(
          { email: value.email, password: value.password! },
          {
            onSuccess: () => {
              toast.success("Sign in successful");
              navigate({ to: "/dashboard" });
            },
            onError: (err) => {
              toast.error(err.error.message || "Sign in failed");
            },
          },
        );
      }
    },
  });

  return (
    <div className="mx-auto mt-10 w-full max-w-md p-6">
      <h1 className="mb-2 text-center text-3xl font-bold">Welcome Back</h1>
      <p className="text-muted-foreground mb-6 text-center text-sm">
        {mode === "magic" ? "Enter email to get magic link" : "Enter email and password"}
      </p>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          form.handleSubmit();
        }}
      >
        <FieldGroup>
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
                      autoComplete="current-password"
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
                    : "Signing in..."
                  : mode === "magic"
                    ? "Send magic link"
                    : "Sign In with password"}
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
        <Button variant="link" onClick={onSwitchToSignUp} className="text-indigo-600 hover:text-indigo-800">
          Need an account? Sign Up
        </Button>
      </div>
    </div>
  );
}
