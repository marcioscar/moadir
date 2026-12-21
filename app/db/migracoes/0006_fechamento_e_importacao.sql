CREATE TABLE "fechamentos" (
	"encomenda_id" integer PRIMARY KEY NOT NULL,
	"data" date NOT NULL,
	"ano" integer NOT NULL,
	"semana" integer NOT NULL,
	"venda_centavos" bigint NOT NULL,
	"custo_centavos" bigint NOT NULL,
	"resultado_centavos" bigint NOT NULL,
	"estado_antes" smallint NOT NULL,
	"autor" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "legado_globais" (
	"global" text PRIMARY KEY NOT NULL,
	"conteudo" text NOT NULL,
	"registros" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "prejuizos_historico" DROP CONSTRAINT "prejuizos_historico_semana_prejuizos_semana_semana_fk";
--> statement-breakpoint
ALTER TABLE "prejuizos_historico" DROP CONSTRAINT "prejuizos_historico_semana_registro_pk";--> statement-breakpoint
ALTER TABLE "prejuizos_semana" DROP CONSTRAINT "prejuizos_semana_pkey";--> statement-breakpoint
ALTER TABLE "prejuizos_historico" ADD COLUMN "ano" integer;--> statement-breakpoint
ALTER TABLE "prejuizos_semana" ADD COLUMN "ano" integer;--> statement-breakpoint
UPDATE "prejuizos_historico" SET "ano" = extract(year FROM "data");--> statement-breakpoint
UPDATE "prejuizos_semana" s SET "ano" = coalesce(
	(SELECT max(h."ano") FROM "prejuizos_historico" h WHERE h."semana" = s."semana"),
	(SELECT max(h."ano") FROM "prejuizos_historico" h));--> statement-breakpoint
ALTER TABLE "prejuizos_historico" ALTER COLUMN "ano" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "prejuizos_semana" ALTER COLUMN "ano" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "prejuizos_historico" ADD CONSTRAINT "prejuizos_historico_ano_semana_registro_pk" PRIMARY KEY("ano","semana","registro");--> statement-breakpoint
ALTER TABLE "prejuizos_semana" ADD CONSTRAINT "prejuizos_semana_ano_semana_pk" PRIMARY KEY("ano","semana");--> statement-breakpoint
ALTER TABLE "importacoes" ADD COLUMN "dados_de" timestamp;--> statement-breakpoint
ALTER TABLE "fechamentos" ADD CONSTRAINT "fechamentos_encomenda_id_encomendas_id_fk" FOREIGN KEY ("encomenda_id") REFERENCES "public"."encomendas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fechamentos_semana_idx" ON "fechamentos" USING btree ("ano","semana");