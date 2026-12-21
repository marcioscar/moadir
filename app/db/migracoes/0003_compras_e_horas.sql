CREATE TABLE "apontamentos_hora" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "apontamentos_hora_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"encomenda_id" integer NOT NULL,
	"produto_id" integer NOT NULL,
	"inicio" timestamp with time zone NOT NULL,
	"fim" timestamp with time zone,
	"autor_inicio" text NOT NULL,
	"autor_fim" text,
	"horas" numeric(9, 2),
	"consumo_id" bigint,
	"cancelado" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "movimentos_estoque" ADD COLUMN "pedido_numero" integer;--> statement-breakpoint
ALTER TABLE "pedido_compra_itens" ADD COLUMN "valor_unitario" numeric(14, 4);--> statement-breakpoint
ALTER TABLE "pedidos_compra" ADD COLUMN "fornecedor_id" integer;--> statement-breakpoint
ALTER TABLE "pedidos_compra" ADD COLUMN "observacao" text;--> statement-breakpoint
ALTER TABLE "pedidos_compra" ADD COLUMN "encerrado" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "apontamentos_hora" ADD CONSTRAINT "apontamentos_hora_encomenda_id_encomendas_id_fk" FOREIGN KEY ("encomenda_id") REFERENCES "public"."encomendas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "apontamentos_hora" ADD CONSTRAINT "apontamentos_hora_produto_id_produtos_id_fk" FOREIGN KEY ("produto_id") REFERENCES "public"."produtos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "apontamentos_hora" ADD CONSTRAINT "apontamentos_hora_consumo_id_consumos_id_fk" FOREIGN KEY ("consumo_id") REFERENCES "public"."consumos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "apontamentos_aberto_idx" ON "apontamentos_hora" USING btree ("encomenda_id","produto_id") WHERE "apontamentos_hora"."fim" IS NULL;--> statement-breakpoint
CREATE INDEX "apontamentos_inicio_idx" ON "apontamentos_hora" USING btree ("inicio");--> statement-breakpoint
ALTER TABLE "movimentos_estoque" ADD CONSTRAINT "movimentos_estoque_pedido_numero_pedidos_compra_numero_fk" FOREIGN KEY ("pedido_numero") REFERENCES "public"."pedidos_compra"("numero") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedidos_compra" ADD CONSTRAINT "pedidos_compra_fornecedor_id_fornecedores_id_fk" FOREIGN KEY ("fornecedor_id") REFERENCES "public"."fornecedores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "movimentos_pedido_idx" ON "movimentos_estoque" USING btree ("pedido_numero");