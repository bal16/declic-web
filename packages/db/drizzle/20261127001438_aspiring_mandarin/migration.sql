CREATE TABLE "admin_audit_logs" (
	"id" text PRIMARY KEY,
	"admin_id" text,
	"action" varchar(100) NOT NULL,
	"target_type" varchar(50),
	"target_id" text,
	"payload" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "admin_audit_logs_action_created_at_idx" ON "admin_audit_logs" ("action","created_at");--> statement-breakpoint
CREATE INDEX "admin_audit_logs_target_id_created_at_idx" ON "admin_audit_logs" ("target_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "photo_derivatives_item_variant_unique" ON "photo_derivatives" ("photo_item_id","photo_variant");--> statement-breakpoint
ALTER TABLE "admin_audit_logs" ADD CONSTRAINT "admin_audit_logs_admin_id_user_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "user"("id") ON DELETE SET NULL;