CREATE TYPE "public"."payout" AS ENUM('monthly', 'quarterly', 'semiannually', 'annually', 'at_maturity', 'daily');--> statement-breakpoint
CREATE TYPE "public"."rate_type" AS ENUM('fixed', 'variable', 'tiered');--> statement-breakpoint
CREATE TABLE "cert_rates" (
	"id" text PRIMARY KEY NOT NULL,
	"bank_id" text NOT NULL,
	"product" text NOT NULL,
	"currency" "currency" NOT NULL,
	"term_months" integer NOT NULL,
	"payout" "payout",
	"rate_type" "rate_type" NOT NULL,
	"rate_bps" integer NOT NULL,
	"rate_y1_bps" integer,
	"rate_y2_bps" integer,
	"rate_y3_bps" integer,
	"min_amount" integer,
	"notes" text,
	"source" text,
	"source_url" text,
	"as_of" timestamp NOT NULL
);
--> statement-breakpoint
ALTER TABLE "banks" ADD COLUMN "short_name" text NOT NULL;--> statement-breakpoint
ALTER TABLE "banks" ADD COLUMN "active" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "cert_rates" ADD CONSTRAINT "cert_rates_bank_id_banks_id_fk" FOREIGN KEY ("bank_id") REFERENCES "public"."banks"("id") ON DELETE no action ON UPDATE no action;