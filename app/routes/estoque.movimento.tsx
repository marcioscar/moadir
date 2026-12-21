import { Form, Link } from "react-router";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Route } from "./+types/estoque.movimento";
import { movimentoDoDia } from "~/db/estoque.server";
import { hoje } from "~/db/hoje.server";
import { requireMinRole } from "~/lib/auth.server";
import { centavos, fmtData, fmtQtd } from "~/lib/formato";
import { sinalDoMovimento } from "~/regras/movimento.ts";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { Input } from "~/components/ui/input";

export const handle = { title: "Movimento do Dia" };

export function meta({}: Route.MetaArgs) {
  return [{ title: "Movimento do Dia — Empac" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  await requireMinRole(request, "gerente");
  const pedido = new URL(request.url).searchParams.get("data") ?? "";
  return movimentoDoDia(/^\d{4}-\d{2}-\d{2}$/.test(pedido) && !Number.isNaN(Date.parse(pedido)) ? pedido : hoje());
}

export default function MovimentoPage({ loaderData }: Route.ComponentProps) {
  const { data, movimentos, totais, anterior, proximo } = loaderData;
  return (
    <main className="mx-auto w-full min-w-0 max-w-5xl space-y-6 p-6 print:max-w-none print:p-0">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex-1">
          <h1 className="text-2xl font-semibold tracking-tight">Movimento de {fmtData(data)}</h1>
          <p className="text-sm text-muted-foreground">{movimentos.length} lançamento(s)</p>
        </div>
        <div className="flex items-center gap-2 print:hidden">
          {anterior && (
            <Button asChild variant="outline" size="sm"><Link to={`?data=${anterior}`}><ChevronLeft className="size-4" />{fmtData(anterior)}</Link></Button>
          )}
          {proximo && (
            <Button asChild variant="outline" size="sm"><Link to={`?data=${proximo}`}>{fmtData(proximo)}<ChevronRight className="size-4" /></Link></Button>
          )}
          <Form method="get" className="flex gap-1">
            <Input key={data} name="data" type="date" defaultValue={data} aria-label="Data" className="h-8 w-40" />
            <Button type="submit" variant="outline" size="sm">Ver</Button>
          </Form>
          <Button type="button" variant="outline" size="sm" onClick={() => window.print()}>Imprimir</Button>
        </div>
      </div>
      {totais.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {totais.map((t) => (
            <div key={t.nome} className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">{t.nome} ({t.lancamentos})</p>
              <p className="font-semibold tabular-nums">{centavos(t.valorCentavos)}</p>
            </div>
          ))}
        </div>
      )}
      <Card className="print:block print:ring-0">
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/50 text-muted-foreground">
              <tr>
                <th className="px-4 py-2 text-left font-medium">Movimento</th>
                <th className="px-4 py-2 text-left font-medium">Item</th>
                <th className="px-4 py-2 text-left font-medium">Referência</th>
                <th className="px-4 py-2 text-right font-medium">Quantidade</th>
                <th className="px-4 py-2 text-right font-medium">Valor</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {movimentos.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-6 text-center text-muted-foreground">Nada foi lançado neste dia.</td></tr>
              )}
              {movimentos.map((m) => (
                <tr key={m.id}>
                  <td className="px-4 py-2">{m.nome}</td>
                  <td className="px-4 py-2">{m.itemTipo === "P" ? `P${m.itemNumero} - ` : ""}{m.item}</td>
                  <td className="px-4 py-2 text-muted-foreground">
                    {m.itemTipo === "E" ? `Encomenda ${m.itemNumero}` : m.encomendaNumero ? `Encomenda ${m.encomendaNumero}` : [m.fornecedorNome && `${m.fornecedorNome} · ${m.documento} ${m.numero ?? ""}`, m.observacao].filter(Boolean).join(" · ") || "—"}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">{sinalDoMovimento(m.operacao) < 0 && "−"}{fmtQtd(m.quantidade)} {m.unidade}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{centavos(m.valorCentavos ?? 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </main>
  );
}
