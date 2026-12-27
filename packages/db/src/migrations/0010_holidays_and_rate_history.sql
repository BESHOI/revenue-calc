CREATE TABLE "bank_holidays" (
	"id" text PRIMARY KEY NOT NULL,
	"date" date NOT NULL,
	"name" text NOT NULL,
	"source_url" text,
	"updated_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE "cert_rate_changes" (
	"id" text PRIMARY KEY NOT NULL,
	"cert_id" text NOT NULL,
	"effective_on" date NOT NULL,
	"rate_bps" integer NOT NULL,
	"note" text,
	"source_url" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "cert_rate_changes" ADD CONSTRAINT "cert_rate_changes_cert_id_certs_id_fk" FOREIGN KEY ("cert_id") REFERENCES "public"."certs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "bank_holidays_date_idx" ON "bank_holidays" USING btree ("date");--> statement-breakpoint
CREATE UNIQUE INDEX "cert_rate_changes_cert_effective_idx" ON "cert_rate_changes" USING btree ("cert_id","effective_on");--> statement-breakpoint
ALTER TABLE "cert_payouts" RENAME COLUMN "amount" TO "amount_piastres";--> statement-breakpoint
UPDATE "cert_payouts" SET "amount_piastres" = "amount_piastres" * 100;
