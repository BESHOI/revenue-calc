import { Button } from "@revenue-calc/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@revenue-calc/ui/components/card";
import { Empty, EmptyHeader, EmptyTitle } from "@revenue-calc/ui/components/empty";
import { Field, FieldError, FieldGroup, FieldLabel } from "@revenue-calc/ui/components/field";
import { Input } from "@revenue-calc/ui/components/input";
import { Skeleton } from "@revenue-calc/ui/components/skeleton";
import { useForm } from "@tanstack/react-form";
import { createFileRoute, Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { z } from "zod";

import LanguageSwitcher from "@/components/language-switcher";
import ThemeSwitcher from "@/components/theme-switcher";
import { authClient } from "@/lib/auth-client";
import { m } from "@/paraglide/messages";

export const Route = createFileRoute("/_auth/settings")({
  component: RouteComponent,
});

function SettingsSkeleton() {
  return (
    <>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-4 w-64" />
      </div>
      <Card>
        <CardHeader>
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-3 w-56" />
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
        </CardContent>
      </Card>
      <Skeleton className="h-16 w-full" />
      <Card>
        <CardHeader>
          <Skeleton className="h-5 w-32" />
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
        </CardContent>
      </Card>
    </>
  );
}

function RouteComponent() {
  const { data: session, isPending, refetch } = authClient.useSession();

  const form = useForm({
    defaultValues: {
      name: session?.user.name ?? "",
    },
    validators: {
      onSubmit: z.object({
        name: z.string().min(2, m.auth_name_min()).max(50, m.auth_name_max()),
      }),
    },
    onSubmit: async ({ value }) => {
      const { error } = await authClient.updateUser({ name: value.name });
      if (error) {
        toast.error(error.message || m.auth_failed_update());
      } else {
        toast.success(m.auth_name_updated());
        await refetch();
      }
    },
  });

  if (isPending) {
    return <SettingsSkeleton />;
  }
  if (!session) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyTitle>{m.auth_not_authenticated()}</EmptyTitle>
        </EmptyHeader>
        <Button nativeButton={false} render={<Link to="/login" />}>
          {m.auth_sign_in()}
        </Button>
      </Empty>
    );
  }

  return (
    <>
      <div>
        <h1 className="text-2xl font-bold">{m.settings_title()}</h1>
        <p className="text-muted-foreground text-sm">{m.settings_description()}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{m.settings_appearance()}</CardTitle>
          <CardDescription>{m.settings_appearance_description()}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-medium">{m.language_label()}</span>
            <LanguageSwitcher />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-medium">{m.settings_theme()}</span>
            <ThemeSwitcher />
          </div>
        </CardContent>
      </Card>

      <div className="rounded-md border p-3 text-sm">
        <div>
          {m.common_email()}: {session.user.email}
        </div>
        <div className="text-muted-foreground">{m.settings_current_name({ name: session.user.name })}</div>
      </div>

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
                    placeholder={m.common_name()}
                  />
                  {isInvalid && <FieldError errors={field.state.meta.errors} />}
                </Field>
              );
            }}
          </form.Field>
        </FieldGroup>
        <div className="mt-4">
          <form.Subscribe selector={(s) => ({ canSubmit: s.canSubmit, isSubmitting: s.isSubmitting })}>
            {({ canSubmit, isSubmitting }) => (
              <Button type="submit" className="w-full" disabled={!canSubmit || isSubmitting}>
                {isSubmitting ? m.settings_saving() : m.settings_save()}
              </Button>
            )}
          </form.Subscribe>
        </div>
      </form>
    </>
  );
}
