DROP INDEX "dojos_name_idx";--> statement-breakpoint
ALTER TABLE "dojos" ADD COLUMN "zip_code" varchar(8);--> statement-breakpoint
ALTER TABLE "dojos" ADD COLUMN "street" varchar(255);--> statement-breakpoint
ALTER TABLE "dojos" ADD COLUMN "number" varchar(20);--> statement-breakpoint
ALTER TABLE "dojos" ADD COLUMN "complement" varchar(255);--> statement-breakpoint
ALTER TABLE "dojos" ADD COLUMN "neighborhood" varchar(255);--> statement-breakpoint
ALTER TABLE "dojos" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "dojos_name_idx" ON "dojos" USING btree ("name") WHERE "dojos"."deleted_at" is null;