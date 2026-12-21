ALTER TABLE "fornecedores" ADD COLUMN "cnpj" text;--> statement-breakpoint
ALTER TABLE "fornecedores" ADD COLUMN "inscricao" text;--> statement-breakpoint
ALTER TABLE "fornecedores" ADD COLUMN "contato" text;--> statement-breakpoint
ALTER TABLE "fornecedores" ADD COLUMN "telefone" text;--> statement-breakpoint
ALTER TABLE "fornecedores" ADD COLUMN "email" text;--> statement-breakpoint
ALTER TABLE "fornecedores" ADD COLUMN "endereco" text;--> statement-breakpoint
ALTER TABLE "fornecedores" ADD COLUMN "cidade" text;--> statement-breakpoint
ALTER TABLE "fornecedores" ADD COLUMN "uf" text;--> statement-breakpoint
ALTER TABLE "fornecedores" ADD COLUMN "cep" text;--> statement-breakpoint
ALTER TABLE "fornecedores" ADD COLUMN "observacao" text;--> statement-breakpoint
ALTER TABLE "fornecedores" ADD COLUMN "ativo" boolean DEFAULT true NOT NULL;