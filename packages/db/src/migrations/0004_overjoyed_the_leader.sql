ALTER TABLE "user" ADD COLUMN "onboarded_at" timestamp;
--> statement-breakpoint
UPDATE "user" SET "onboarded_at" = now() WHERE EXISTS (SELECT 1 FROM "user_banks" WHERE "user_banks"."user_id" = "user"."id");