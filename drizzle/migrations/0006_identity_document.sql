ALTER TABLE "users" ADD COLUMN "document_key" varchar(500);--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "document_verified_at" timestamp with time zone;