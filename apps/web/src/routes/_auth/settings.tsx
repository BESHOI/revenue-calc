import { Button } from "@revenue-calc/ui/components/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@revenue-calc/ui/components/field";
import { Input } from "@revenue-calc/ui/components/input";
import { useForm } from "@tanstack/react-form";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import * as z from "zod";

import { authClient } from "@/lib/auth-client";
import { m } from "@/paraglide/messages";

export const Route = createFileRoute("/_auth/settings")({
  component: RouteComponent,
});

function RouteComponent() {
  const { data: session, isPending, refetch } = authClient.useSession();

  const form = useForm({
    defaultValues: {
      name: session?.user.name ?? "",
    },
    validators: {
      onSubmit: z.object({
        name: z.string().min(2, m.auth_name_min()).max(50),
      }),
    },
    onSubmit: async ({ value }) => {
      const { error } = await authClient.updateUser({ name: value.name });
      if (error) toast.error(error.message || m.auth_failed_update());
      else {
        toast.success(m.auth_name_updated());
        await refetch();
      }
    },
  });

  if (isPending) return <div className="p-4">{m.common_loading()}</div>;
  if (!session) return <div className="p-4">{m.auth_not_authenticated()}</div>;

  return (
    <div className="mx-auto max-w-md p-6">
      <h1 className="mb-2 text-2xl font-bold">{m.settings_title()}</h1>
      <p className="text-muted-foreground mb-6 text-sm">{m.settings_description()}</p>

      <div className="mb-4 rounded-md border p-3 text-sm">
        <div>
          {m.common_email()}: {session.user.email}
        </div>
        <div className="text-muted-foreground">{m.settings_current_name({ name: session.user.name })}</div>
      </div>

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
                  <FieldLabel htmlFor={field.name}>{m.common_name()}</FieldLabel>
                  <Input
                    id={field.name}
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
    </div>
  );
}
