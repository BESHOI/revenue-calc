CREATE TYPE "public"."payout_kind" AS ENUM('interest', 'maturity');--> statement-breakpoint
CREATE TABLE "cert_payouts" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"cert_id" text NOT NULL,
	"due_on" date NOT NULL,
	"received_at" timestamp DEFAULT now() NOT NULL,
	"amount" integer NOT NULL,
	"currency" "currency" NOT NULL,
	"kind" "payout_kind" NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "certs" ADD COLUMN "payout" "payout" DEFAULT 'monthly' NOT NULL;--> statement-breakpoint
ALTER TABLE "cert_payouts" ADD CONSTRAINT "cert_payouts_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cert_payouts" ADD CONSTRAINT "cert_payouts_cert_id_certs_id_fk" FOREIGN KEY ("cert_id") REFERENCES "public"."certs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cert_payouts_user_due_idx" ON "cert_payouts" USING btree ("user_id","due_on");--> statement-breakpoint
CREATE UNIQUE INDEX "cert_payouts_cert_due_kind_idx" ON "cert_payouts" USING btree ("cert_id","due_on","kind");