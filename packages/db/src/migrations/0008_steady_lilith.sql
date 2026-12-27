CREATE TYPE "public"."import_start_date_rule" AS ENUM('purchase_date', 'next_business_day');--> statement-breakpoint
CREATE TYPE "public"."redemption_confidence" AS ENUM('published', 'estimate');--> statement-breakpoint
CREATE TYPE "public"."redemption_method" AS ENUM('rate_cut_pp', 'profit_cut_pct', 'recalc_rate', 'upfront_fee_pct');--> statement-breakpoint
CREATE TABLE "redemption_policies" (
	"id" text PRIMARY KEY NOT NULL,
	"bank_id" text NOT NULL,
	"product_pattern" text,
	"currency" "currency",
	"term_months" integer,
	"payout" "payout",
	"rate_type" "rate_type",
	"effective_from" timestamp,
	"effective_to" timestamp,
	"lock_months" integer DEFAULT 6 NOT NULL,
	"method" "redemption_method" NOT NULL,
	"tiers" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"fixed_rate_bps" integer,
	"confidence" "redemption_confidence" NOT NULL,
	"source" text NOT NULL,
	"source_url" text,
	"as_of" timestamp NOT NULL,
	"priority" integer DEFAULT 0 NOT NULL,
	"notes" text
);
--> statement-breakpoint
ALTER TABLE "banks" ADD COLUMN "import_start_date_rule" "import_start_date_rule" DEFAULT 'purchase_date' NOT NULL;--> statement-breakpoint
ALTER TABLE "redemption_policies" ADD CONSTRAINT "redemption_policies_bank_id_banks_id_fk" FOREIGN KEY ("bank_id") REFERENCES "public"."banks"("id") ON DELETE cascade ON UPDATE no action;