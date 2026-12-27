import { Alert, AlertDescription, AlertTitle } from "@revenue-calc/ui/components/alert";
import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentMedia,
  AttachmentTitle,
} from "@revenue-calc/ui/components/attachment";
import { Button, buttonVariants } from "@revenue-calc/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@revenue-calc/ui/components/card";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@revenue-calc/ui/components/field";
import { Textarea } from "@revenue-calc/ui/components/textarea";
import { ToggleGroup, ToggleGroupItem } from "@revenue-calc/ui/components/toggle-group";
import { cn } from "@revenue-calc/ui/lib/utils";
import { revalidateLogic, useForm } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { AlertCircleIcon, FileTextIcon, MessageSquareIcon, PaperclipIcon, StarIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";

import { m } from "@/paraglide/messages";
import { client } from "@/utils/orpc";

export const Route = createFileRoute("/_auth/feedback")({
  component: RouteComponent,
});

const categories = ["bug", "data", "feature", "other"] as const;
const attachmentTypes = ["image/png", "image/jpeg", "image/webp", "application/pdf"] as const;
const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024;

const feedbackSchema = z.object({
  category: z.enum(categories),
  message: z.string().trim().min(10, m.feedback_message_required()).max(5000),
  rating: z.number().int().min(1).max(5).nullable(),
  attachment: z
    .object({
      name: z.string().min(1),
      type: z.enum(attachmentTypes),
      data: z.string().min(1),
    })
    .nullable(),
});

type FeedbackValues = z.infer<typeof feedbackSchema>;

const defaultValues: FeedbackValues = {
  category: "bug",
  message: "",
  rating: null,
  attachment: null,
};

async function onFile(file: File | undefined, onChange: (value: FeedbackValues["attachment"]) => void) {
  if (!file) {
    return;
  }
  const type = attachmentTypes.find((candidate) => candidate === file.type);
  if (!type) {
    toast.error(m.feedback_attachment_type());
    return;
  }
  if (file.size === 0) {
    toast.error(m.feedback_attachment_empty());
    return;
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    toast.error(m.feedback_attachment_size());
    return;
  }

  let dataUrl: string;
  try {
    dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  } catch {
    toast.error(m.feedback_attachment_read_failed());
    return;
  }

  onChange({
    name: file.name,
    type,
    data: dataUrl.split(",")[1] ?? "",
  });
}

function RouteComponent() {
  const submit = useMutation({
    mutationFn: (value: FeedbackValues) =>
      client.feedback.create({
        category: value.category,
        message: value.message.trim(),
        rating: value.rating ?? undefined,
        attachmentName: value.attachment?.name,
        attachmentType: value.attachment?.type,
        attachmentData: value.attachment?.data,
      }),
    onSuccess: () => {
      toast.success(m.feedback_sent());
      form.reset();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : m.feedback_failed()),
  });

  const form = useForm({
    defaultValues,
    validationLogic: revalidateLogic({ mode: "submit", modeAfterSubmission: "change" }),
    validators: {
      onSubmit: feedbackSchema,
    },
    onSubmit: ({ value }) => {
      submit.mutate(value);
    },
  });

  const categoryOptions = [
    { value: "bug", label: m.feedback_category_bug() },
    { value: "data", label: m.feedback_category_data() },
    { value: "feature", label: m.feedback_category_feature() },
    { value: "other", label: m.feedback_category_other() },
  ] as const;

  return (
    <>
      <div>
        <h1 className="text-2xl font-bold">{m.feedback_title()}</h1>
        <p className="text-muted-foreground text-sm">{m.feedback_desc()}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <MessageSquareIcon className="text-muted-foreground" />
            {m.feedback_form()}
          </CardTitle>
          <CardDescription>{m.feedback_privacy_note()}</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              event.stopPropagation();
              void form.handleSubmit();
            }}
          >
            <FieldGroup>
              <form.Field name="category">
                {(field) => (
                  <FieldSet>
                    <FieldLegend variant="label">{m.feedback_category()}</FieldLegend>
                    <ToggleGroup
                      value={[field.state.value]}
                      onValueChange={(value) => {
                        const next = categories.find((category) => category === value[0]);
                        if (next) {
                          field.handleChange(next);
                        }
                      }}
                      variant="outline"
                    >
                      {categoryOptions.map((item) => (
                        <ToggleGroupItem key={item.value} value={item.value} size="sm">
                          {item.label}
                        </ToggleGroupItem>
                      ))}
                    </ToggleGroup>
                  </FieldSet>
                )}
              </form.Field>

              <form.Field name="message">
                {(field) => {
                  const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid;
                  return (
                    <Field data-invalid={isInvalid}>
                      <FieldLabel htmlFor={field.name}>{m.feedback_message()}</FieldLabel>
                      <Textarea
                        id={field.name}
                        name={field.name}
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={(event) => field.handleChange(event.target.value)}
                        placeholder={m.feedback_message_placeholder()}
                        aria-invalid={isInvalid}
                        rows={6}
                      />
                      {isInvalid && <FieldError errors={field.state.meta.errors} />}
                    </Field>
                  );
                }}
              </form.Field>

              <form.Field name="rating">
                {(field) => (
                  <FieldSet>
                    <FieldLegend variant="label">{m.feedback_rating()}</FieldLegend>
                    <ToggleGroup
                      value={
                        field.state.value === null || field.state.value === undefined ? [] : [String(field.state.value)]
                      }
                      onValueChange={(value) => {
                        const next = value[0];
                        field.handleChange(next ? Number(next) : null);
                      }}
                    >
                      {[1, 2, 3, 4, 5].map((value) => (
                        <ToggleGroupItem
                          key={value}
                          value={String(value)}
                          size="sm"
                          aria-label={m.feedback_rating_value({ count: value })}
                        >
                          <StarIcon
                            className={
                              field.state.value !== null &&
                              field.state.value !== undefined &&
                              value <= field.state.value
                                ? "fill-current"
                                : undefined
                            }
                          />
                        </ToggleGroupItem>
                      ))}
                    </ToggleGroup>
                  </FieldSet>
                )}
              </form.Field>

              <form.Field name="attachment">
                {(field) => {
                  const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid;
                  return (
                    <Field data-invalid={isInvalid}>
                      <FieldLabel htmlFor="feedback-attachment">{m.feedback_attachment()}</FieldLabel>
                      {field.state.value ? (
                        <Attachment state="done" className="w-full">
                          <AttachmentMedia>
                            <FileTextIcon />
                          </AttachmentMedia>
                          <AttachmentContent>
                            <AttachmentTitle>{field.state.value.name}</AttachmentTitle>
                            <AttachmentDescription>{m.feedback_attachment_selected()}</AttachmentDescription>
                          </AttachmentContent>
                          <AttachmentActions>
                            <AttachmentAction
                              aria-label={m.feedback_remove_file()}
                              onClick={() => field.handleChange(null)}
                            >
                              <XIcon />
                            </AttachmentAction>
                          </AttachmentActions>
                        </Attachment>
                      ) : (
                        <label
                          className={cn(
                            buttonVariants({ variant: "outline", size: "sm" }),
                            "focus-within:ring-ring/50 cursor-pointer focus-within:ring-1",
                          )}
                        >
                          <PaperclipIcon />
                          {m.feedback_choose_file()}
                          <input
                            id="feedback-attachment"
                            type="file"
                            accept={attachmentTypes.join(",")}
                            className="sr-only"
                            aria-invalid={isInvalid}
                            onBlur={field.handleBlur}
                            onChange={(event) => {
                              void onFile(event.target.files?.[0], field.handleChange);
                              event.target.value = "";
                            }}
                          />
                        </label>
                      )}
                      <FieldDescription>{m.feedback_attachment_help()}</FieldDescription>
                      {isInvalid && <FieldError errors={field.state.meta.errors} />}
                    </Field>
                  );
                }}
              </form.Field>

              {submit.isError && (
                <Alert variant="destructive">
                  <AlertCircleIcon />
                  <AlertTitle>{m.feedback_failed()}</AlertTitle>
                  <AlertDescription>
                    {submit.error instanceof Error ? submit.error.message : m.feedback_failed()}
                  </AlertDescription>
                </Alert>
              )}

              <div className="flex justify-end">
                <form.Subscribe selector={(state) => [state.canSubmit, state.values.message] as const}>
                  {([canSubmit, message]) => (
                    <Button type="submit" disabled={!canSubmit || message.trim().length < 10 || submit.isPending}>
                      {submit.isPending ? m.feedback_sending() : m.feedback_send()}
                    </Button>
                  )}
                </form.Subscribe>
              </div>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
    </>
  );
}
