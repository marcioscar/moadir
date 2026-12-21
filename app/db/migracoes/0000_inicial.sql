CREATE TABLE "clientes" (
	"id" integer PRIMARY KEY NOT NULL,
	"nome" text NOT NULL,
	"endereco" text,
	"bairro" text,
	"cidade" text,
	"cep" text,
	"uf" text,
	"cnpj" text,
	"inscricao" text,
	"telefone1" text,
	"telefone2" text,
	"nome_guerra" text,
	"legado1" text,
	"legado2" text
);
--> statement-breakpoint
CREATE TABLE "consumos" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "consumos_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"encomenda_numero" integer NOT NULL,
	"encomenda_id" integer,
	"sequencia" integer NOT NULL,
	"data" date NOT NULL,
	"operacao" smallint NOT NULL,
	"requisicao" text,
	"item_tipo" text NOT NULL,
	"item_numero" integer NOT NULL,
	"produto_id" integer,
	"unidade" text NOT NULL,
	"quantidade" numeric(15, 3) NOT NULL,
	"movimento_id" bigint,
	CONSTRAINT "consumos_operacao_valida" CHECK ("consumos"."operacao" BETWEEN 1 AND 6)
);
--> statement-breakpoint
CREATE TABLE "encomendas" (
	"id" integer PRIMARY KEY NOT NULL,
	"produto" text NOT NULL,
	"unidade" text NOT NULL,
	"cliente_id" integer NOT NULL,
	"data_pedido" date,
	"quantidade" numeric(15, 3) NOT NULL,
	"aceita_aprox" boolean NOT NULL,
	"embalagem" text,
	"custo_centavos" bigint DEFAULT 0 NOT NULL,
	"venda_centavos" bigint DEFAULT 0 NOT NULL,
	"orcado_centavos" bigint DEFAULT 0 NOT NULL,
	"local" text,
	"peso" numeric(12, 1),
	"origem" text,
	"classif_fiscal" text,
	"tributa_ipi" boolean DEFAULT false NOT NULL,
	"saldo_disponivel" numeric(15, 3) DEFAULT 0 NOT NULL,
	"saldo_reservado" numeric(15, 3) DEFAULT 0 NOT NULL,
	"comissao_pct" integer DEFAULT 0 NOT NULL,
	"dias_prazo" integer DEFAULT 0 NOT NULL,
	"icms_pct" integer DEFAULT 0 NOT NULL,
	"estado" smallint DEFAULT 0 NOT NULL,
	"legado" text,
	CONSTRAINT "encomendas_estado_valido" CHECK ("encomendas"."estado" BETWEEN 0 AND 9)
);
--> statement-breakpoint
CREATE TABLE "estoque_saldos_iniciais" (
	"item_tipo" text NOT NULL,
	"item_numero" integer NOT NULL,
	"quantidade" numeric(15, 3) NOT NULL,
	CONSTRAINT "estoque_saldos_iniciais_item_tipo_item_numero_pk" PRIMARY KEY("item_tipo","item_numero")
);
--> statement-breakpoint
CREATE TABLE "extrusora_cargas" (
	"extrusora_id" integer NOT NULL,
	"guia_numero" integer NOT NULL,
	"data" date,
	"quantidade_kg" numeric(15, 3) NOT NULL,
	"horas" numeric(10, 2) NOT NULL,
	"terminada" boolean DEFAULT false NOT NULL,
	CONSTRAINT "extrusora_cargas_extrusora_id_guia_numero_pk" PRIMARY KEY("extrusora_id","guia_numero")
);
--> statement-breakpoint
CREATE TABLE "extrusora_resinas" (
	"extrusora_id" integer NOT NULL,
	"resina" text NOT NULL,
	CONSTRAINT "extrusora_resinas_extrusora_id_resina_pk" PRIMARY KEY("extrusora_id","resina")
);
--> statement-breakpoint
CREATE TABLE "extrusoras" (
	"id" integer PRIMARY KEY NOT NULL,
	"largura_min" numeric(8, 2),
	"largura_max" numeric(8, 2),
	"kg_por_hora" numeric(8, 2),
	"refile_lateral" boolean DEFAULT false NOT NULL,
	"refile_central" boolean DEFAULT false NOT NULL,
	"corona" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fatores_semana" (
	"semana" text PRIMARY KEY NOT NULL,
	"fator" integer NOT NULL,
	CONSTRAINT "fatores_semana_formato" CHECK ("fatores_semana"."semana" ~ '^[0-9]{4}$')
);
--> statement-breakpoint
CREATE TABLE "fornecedores" (
	"id" integer PRIMARY KEY NOT NULL,
	"nome" text NOT NULL,
	"legado" text
);
--> statement-breakpoint
CREATE TABLE "grupos" (
	"grupo" integer NOT NULL,
	"classe" integer DEFAULT 0 NOT NULL,
	"familia" integer DEFAULT 0 NOT NULL,
	"nome" text NOT NULL,
	CONSTRAINT "grupos_grupo_classe_familia_pk" PRIMARY KEY("grupo","classe","familia")
);
--> statement-breakpoint
CREATE TABLE "guia_itens" (
	"guia_numero" integer NOT NULL,
	"papel" text NOT NULL,
	"produto_numero" integer NOT NULL,
	"produto_id" integer,
	"peso_gramas" bigint NOT NULL,
	CONSTRAINT "guia_itens_guia_numero_papel_pk" PRIMARY KEY("guia_numero","papel"),
	CONSTRAINT "guia_itens_papel_valido" CHECK ("guia_itens"."papel" IN ('pigmento','polietileno','mistura'))
);
--> statement-breakpoint
CREATE TABLE "guias" (
	"numero" integer PRIMARY KEY NOT NULL,
	"encomenda_id" integer,
	"cliente_numero" integer,
	"cliente_id" integer,
	"data_pedido" date,
	"data_entrega" date,
	"quantidade_bruta" bigint NOT NULL,
	"largura_mm" integer,
	"comprimento_mm" integer,
	"espessura" integer,
	"metros" integer,
	"largura_extrusao_mm" integer,
	"sanfona_tipo" text,
	"sanfona_mm" integer,
	"cintados" integer,
	"pacotes" integer,
	"solda" text,
	"impresso" boolean DEFAULT false NOT NULL,
	"vias" smallint,
	"refile" text,
	"tratamento" text,
	"requisicao" integer,
	"legado" text
);
--> statement-breakpoint
CREATE TABLE "importacao_ocorrencias" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "importacao_ocorrencias_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"importacao_id" bigint NOT NULL,
	"rejeitado" boolean NOT NULL,
	"tabela" text NOT NULL,
	"motivo" text NOT NULL,
	"chave" text NOT NULL,
	"valor" text
);
--> statement-breakpoint
CREATE TABLE "importacoes" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "importacoes_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"arquivo" text NOT NULL,
	"sha256" text NOT NULL,
	"extraido_em" text,
	"importado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"resumo" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "movimentos_estoque" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "movimentos_estoque_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"data" date NOT NULL,
	"operacao" smallint NOT NULL,
	"documento" text NOT NULL,
	"documento_numero" text,
	"item_tipo" text NOT NULL,
	"item_numero" integer NOT NULL,
	"produto_id" integer,
	"imediato_codigo" text,
	"acabado_id" integer,
	"quantidade" numeric(15, 3) NOT NULL,
	"encomenda_numero" integer,
	"encomenda_id" integer,
	"do_reservado" boolean DEFAULT false NOT NULL,
	"valor_centavos" bigint,
	"custo_centavos" bigint,
	"ipi_centavos" bigint,
	"fornecedor_id" integer,
	"legado_dia" integer,
	"legado_operacao" text,
	"legado_seq" integer,
	CONSTRAINT "movimentos_operacao_valida" CHECK ("movimentos_estoque"."operacao" BETWEEN 1 AND 6),
	CONSTRAINT "movimentos_item_valido" CHECK ("movimentos_estoque"."item_tipo" IN ('P','U','E')),
	CONSTRAINT "movimentos_vinculo_coerente" CHECK (("movimentos_estoque"."produto_id" IS NULL OR "movimentos_estoque"."item_tipo" = 'P') AND ("movimentos_estoque"."imediato_codigo" IS NULL OR "movimentos_estoque"."item_tipo" = 'U') AND ("movimentos_estoque"."acabado_id" IS NULL OR "movimentos_estoque"."item_tipo" = 'E'))
);
--> statement-breakpoint
CREATE TABLE "parametros" (
	"chave" text PRIMARY KEY NOT NULL,
	"valor" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pedido_compra_itens" (
	"pedido_numero" integer NOT NULL,
	"produto_numero" integer NOT NULL,
	"produto_id" integer,
	"fornecedor_id" integer,
	"quantidade" numeric(15, 3) NOT NULL,
	CONSTRAINT "pedido_compra_itens_pedido_numero_produto_numero_pk" PRIMARY KEY("pedido_numero","produto_numero")
);
--> statement-breakpoint
CREATE TABLE "pedidos_compra" (
	"numero" integer PRIMARY KEY NOT NULL,
	"data_pedido" date,
	"data_entrega" date
);
--> statement-breakpoint
CREATE TABLE "prejuizos_historico" (
	"semana" integer NOT NULL,
	"registro" integer NOT NULL,
	"data" date NOT NULL,
	"encomenda_numero" integer NOT NULL,
	"cliente_numero" integer NOT NULL,
	"cliente_id" integer,
	"descricao" text,
	"valor_centavos" bigint NOT NULL,
	CONSTRAINT "prejuizos_historico_semana_registro_pk" PRIMARY KEY("semana","registro")
);
--> statement-breakpoint
CREATE TABLE "prejuizos_semana" (
	"semana" integer PRIMARY KEY NOT NULL,
	"guias" integer NOT NULL,
	"total_centavos" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "produto_fornecedores" (
	"produto_id" integer NOT NULL,
	"fornecedor_id" integer NOT NULL,
	"ultima_compra" date,
	CONSTRAINT "produto_fornecedores_produto_id_fornecedor_id_pk" PRIMARY KEY("produto_id","fornecedor_id")
);
--> statement-breakpoint
CREATE TABLE "produtos" (
	"id" integer PRIMARY KEY NOT NULL,
	"descricao" text NOT NULL,
	"unidade" text NOT NULL,
	"grupo" integer,
	"classe" integer,
	"familia" integer,
	"ponto_minimo" numeric(15, 3),
	"ponto_pedido" numeric(15, 3),
	"ponto_maximo" numeric(15, 3),
	"embalagem" text,
	"indice_custo" integer DEFAULT 0 NOT NULL,
	"indice_venda" integer DEFAULT 0 NOT NULL,
	"faixa_desconto" integer,
	"local" text,
	"peso" numeric(12, 1),
	"origem" text,
	"classif_fiscal" text,
	"tributa_ipi" boolean DEFAULT false NOT NULL,
	"saldo_disponivel" numeric(15, 3) DEFAULT 0 NOT NULL,
	"saldo_reservado" numeric(15, 3) DEFAULT 0 NOT NULL,
	"ultimo_fornecedor_id" integer,
	"legado" text
);
--> statement-breakpoint
CREATE TABLE "produtos_imediatos" (
	"codigo" text PRIMARY KEY NOT NULL,
	"descricao" text NOT NULL,
	"unidade" text NOT NULL,
	"referencia" text,
	"data_cadastro" date,
	"embalagem" text,
	"custo_centavos" bigint,
	"venda_centavos" bigint,
	"local" text,
	"saldo_disponivel" numeric(15, 3) DEFAULT 0 NOT NULL,
	"saldo_reservado" numeric(15, 3) DEFAULT 0 NOT NULL,
	"legado" text
);
--> statement-breakpoint
CREATE TABLE "unidades" (
	"codigo" text PRIMARY KEY NOT NULL,
	"casas" smallint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "usuarios" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"nome" text NOT NULL,
	"role" text NOT NULL,
	"password_hash" text NOT NULL,
	"salt" text NOT NULL,
	"trocar_senha" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "usuarios_role_valido" CHECK ("usuarios"."role" IN ('admin','gerente','operador'))
);
--> statement-breakpoint
ALTER TABLE "consumos" ADD CONSTRAINT "consumos_encomenda_id_encomendas_id_fk" FOREIGN KEY ("encomenda_id") REFERENCES "public"."encomendas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consumos" ADD CONSTRAINT "consumos_produto_id_produtos_id_fk" FOREIGN KEY ("produto_id") REFERENCES "public"."produtos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consumos" ADD CONSTRAINT "consumos_unidade_unidades_codigo_fk" FOREIGN KEY ("unidade") REFERENCES "public"."unidades"("codigo") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consumos" ADD CONSTRAINT "consumos_movimento_id_movimentos_estoque_id_fk" FOREIGN KEY ("movimento_id") REFERENCES "public"."movimentos_estoque"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "encomendas" ADD CONSTRAINT "encomendas_unidade_unidades_codigo_fk" FOREIGN KEY ("unidade") REFERENCES "public"."unidades"("codigo") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "encomendas" ADD CONSTRAINT "encomendas_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "extrusora_cargas" ADD CONSTRAINT "extrusora_cargas_extrusora_id_extrusoras_id_fk" FOREIGN KEY ("extrusora_id") REFERENCES "public"."extrusoras"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "extrusora_resinas" ADD CONSTRAINT "extrusora_resinas_extrusora_id_extrusoras_id_fk" FOREIGN KEY ("extrusora_id") REFERENCES "public"."extrusoras"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guia_itens" ADD CONSTRAINT "guia_itens_guia_numero_guias_numero_fk" FOREIGN KEY ("guia_numero") REFERENCES "public"."guias"("numero") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guia_itens" ADD CONSTRAINT "guia_itens_produto_id_produtos_id_fk" FOREIGN KEY ("produto_id") REFERENCES "public"."produtos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guias" ADD CONSTRAINT "guias_encomenda_id_encomendas_id_fk" FOREIGN KEY ("encomenda_id") REFERENCES "public"."encomendas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guias" ADD CONSTRAINT "guias_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "importacao_ocorrencias" ADD CONSTRAINT "importacao_ocorrencias_importacao_id_importacoes_id_fk" FOREIGN KEY ("importacao_id") REFERENCES "public"."importacoes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimentos_estoque" ADD CONSTRAINT "movimentos_estoque_produto_id_produtos_id_fk" FOREIGN KEY ("produto_id") REFERENCES "public"."produtos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimentos_estoque" ADD CONSTRAINT "movimentos_estoque_imediato_codigo_produtos_imediatos_codigo_fk" FOREIGN KEY ("imediato_codigo") REFERENCES "public"."produtos_imediatos"("codigo") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimentos_estoque" ADD CONSTRAINT "movimentos_estoque_acabado_id_encomendas_id_fk" FOREIGN KEY ("acabado_id") REFERENCES "public"."encomendas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimentos_estoque" ADD CONSTRAINT "movimentos_estoque_encomenda_id_encomendas_id_fk" FOREIGN KEY ("encomenda_id") REFERENCES "public"."encomendas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimentos_estoque" ADD CONSTRAINT "movimentos_estoque_fornecedor_id_fornecedores_id_fk" FOREIGN KEY ("fornecedor_id") REFERENCES "public"."fornecedores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedido_compra_itens" ADD CONSTRAINT "pedido_compra_itens_pedido_numero_pedidos_compra_numero_fk" FOREIGN KEY ("pedido_numero") REFERENCES "public"."pedidos_compra"("numero") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedido_compra_itens" ADD CONSTRAINT "pedido_compra_itens_produto_id_produtos_id_fk" FOREIGN KEY ("produto_id") REFERENCES "public"."produtos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedido_compra_itens" ADD CONSTRAINT "pedido_compra_itens_fornecedor_id_fornecedores_id_fk" FOREIGN KEY ("fornecedor_id") REFERENCES "public"."fornecedores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prejuizos_historico" ADD CONSTRAINT "prejuizos_historico_semana_prejuizos_semana_semana_fk" FOREIGN KEY ("semana") REFERENCES "public"."prejuizos_semana"("semana") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prejuizos_historico" ADD CONSTRAINT "prejuizos_historico_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "produto_fornecedores" ADD CONSTRAINT "produto_fornecedores_produto_id_produtos_id_fk" FOREIGN KEY ("produto_id") REFERENCES "public"."produtos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "produto_fornecedores" ADD CONSTRAINT "produto_fornecedores_fornecedor_id_fornecedores_id_fk" FOREIGN KEY ("fornecedor_id") REFERENCES "public"."fornecedores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "produtos" ADD CONSTRAINT "produtos_unidade_unidades_codigo_fk" FOREIGN KEY ("unidade") REFERENCES "public"."unidades"("codigo") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "produtos" ADD CONSTRAINT "produtos_ultimo_fornecedor_id_fornecedores_id_fk" FOREIGN KEY ("ultimo_fornecedor_id") REFERENCES "public"."fornecedores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "produtos_imediatos" ADD CONSTRAINT "produtos_imediatos_unidade_unidades_codigo_fk" FOREIGN KEY ("unidade") REFERENCES "public"."unidades"("codigo") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "clientes_nome_idx" ON "clientes" USING btree ("nome");--> statement-breakpoint
CREATE UNIQUE INDEX "consumos_numero_seq_idx" ON "consumos" USING btree ("encomenda_numero","sequencia");--> statement-breakpoint
CREATE INDEX "consumos_encomenda_idx" ON "consumos" USING btree ("encomenda_id");--> statement-breakpoint
CREATE INDEX "consumos_produto_idx" ON "consumos" USING btree ("produto_id");--> statement-breakpoint
CREATE INDEX "encomendas_cliente_idx" ON "encomendas" USING btree ("cliente_id");--> statement-breakpoint
CREATE INDEX "encomendas_estado_idx" ON "encomendas" USING btree ("estado");--> statement-breakpoint
CREATE INDEX "encomendas_data_idx" ON "encomendas" USING btree ("data_pedido");--> statement-breakpoint
CREATE UNIQUE INDEX "guias_encomenda_idx" ON "guias" USING btree ("encomenda_id");--> statement-breakpoint
CREATE INDEX "ocorrencias_motivo_idx" ON "importacao_ocorrencias" USING btree ("importacao_id","tabela","motivo");--> statement-breakpoint
CREATE UNIQUE INDEX "movimentos_legado_idx" ON "movimentos_estoque" USING btree ("legado_dia","legado_operacao","legado_seq");--> statement-breakpoint
CREATE INDEX "movimentos_item_idx" ON "movimentos_estoque" USING btree ("item_tipo","item_numero","data");--> statement-breakpoint
CREATE INDEX "movimentos_data_idx" ON "movimentos_estoque" USING btree ("data");--> statement-breakpoint
CREATE INDEX "movimentos_encomenda_idx" ON "movimentos_estoque" USING btree ("encomenda_id");--> statement-breakpoint
CREATE INDEX "prejuizos_data_idx" ON "prejuizos_historico" USING btree ("data");--> statement-breakpoint
CREATE UNIQUE INDEX "usuarios_email_idx" ON "usuarios" USING btree (lower("email"));