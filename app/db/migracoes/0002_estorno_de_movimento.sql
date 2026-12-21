ALTER TABLE "movimentos_estoque" ADD COLUMN "estorno_de" bigint;--> statement-breakpoint
ALTER TABLE "movimentos_estoque" ADD CONSTRAINT "movimentos_estoque_estorno_de_movimentos_estoque_id_fk" FOREIGN KEY ("estorno_de") REFERENCES "public"."movimentos_estoque"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "movimentos_estorno_idx" ON "movimentos_estoque" USING btree ("estorno_de");--> statement-breakpoint
CREATE INDEX "movimentos_acabado_idx" ON "movimentos_estoque" USING btree ("acabado_id");