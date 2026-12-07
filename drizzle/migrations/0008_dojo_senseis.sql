CREATE TABLE "dojo_senseis" (
	"dojo_id" uuid NOT NULL,
	"admin_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dojo_senseis_dojo_id_admin_id_pk" PRIMARY KEY("dojo_id","admin_id")
);
--> statement-breakpoint
ALTER TABLE "dojos" DROP CONSTRAINT "dojos_responsible_admin_id_admins_id_fk";
--> statement-breakpoint
DROP INDEX "dojos_responsible_admin_idx";--> statement-breakpoint
ALTER TABLE "dojo_senseis" ADD CONSTRAINT "dojo_senseis_dojo_id_dojos_id_fk" FOREIGN KEY ("dojo_id") REFERENCES "public"."dojos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dojo_senseis" ADD CONSTRAINT "dojo_senseis_admin_id_admins_id_fk" FOREIGN KEY ("admin_id") REFERENCES "public"."admins"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dojo_senseis_admin_idx" ON "dojo_senseis" USING btree ("admin_id");--> statement-breakpoint
-- Copia o responsável atual de cada dojo antes de apagar a coluna: ninguém perde acesso
INSERT INTO "dojo_senseis" ("dojo_id", "admin_id")
SELECT "id", "responsible_admin_id" FROM "dojos" WHERE "responsible_admin_id" IS NOT NULL
ON CONFLICT DO NOTHING;--> statement-breakpoint
ALTER TABLE "dojos" DROP COLUMN "responsible_admin_id";