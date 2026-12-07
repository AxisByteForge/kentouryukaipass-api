CREATE TABLE "dojos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(255) NOT NULL,
	"city" varchar(255) NOT NULL,
	"is_headquarters" boolean DEFAULT false NOT NULL,
	"responsible_admin_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "dojo_id" uuid;--> statement-breakpoint
ALTER TABLE "admins" ADD COLUMN "role" varchar(20) DEFAULT 'sensei' NOT NULL;--> statement-breakpoint
ALTER TABLE "dojos" ADD CONSTRAINT "dojos_responsible_admin_id_admins_id_fk" FOREIGN KEY ("responsible_admin_id") REFERENCES "public"."admins"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "dojos_name_idx" ON "dojos" USING btree ("name");--> statement-breakpoint
CREATE INDEX "dojos_responsible_admin_idx" ON "dojos" USING btree ("responsible_admin_id");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_dojo_id_dojos_id_fk" FOREIGN KEY ("dojo_id") REFERENCES "public"."dojos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "users_dojo_id_idx" ON "users" USING btree ("dojo_id");