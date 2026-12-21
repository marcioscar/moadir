CREATE TABLE "auditoria" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "auditoria_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"quando" timestamp with time zone DEFAULT now() NOT NULL,
	"autor" text NOT NULL,
	"acao" text NOT NULL,
	"chave" text NOT NULL,
	"antes" jsonb,
	"depois" jsonb
);
--> statement-breakpoint
ALTER TABLE "guias" ALTER COLUMN "largura_mm" SET DATA TYPE numeric(9, 2);--> statement-breakpoint
ALTER TABLE "guias" ALTER COLUMN "comprimento_mm" SET DATA TYPE numeric(9, 2);--> statement-breakpoint
ALTER TABLE "guias" ALTER COLUMN "espessura" SET DATA TYPE numeric(9, 2);--> statement-breakpoint
ALTER TABLE "guias" ALTER COLUMN "largura_extrusao_mm" SET DATA TYPE numeric(9, 2);--> statement-breakpoint
CREATE INDEX "auditoria_chave_idx" ON "auditoria" USING btree ("acao","chave");--> statement-breakpoint
CREATE INDEX "auditoria_quando_idx" ON "auditoria" USING btree ("quando");