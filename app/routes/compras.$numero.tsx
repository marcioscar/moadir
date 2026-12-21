import React from "react";
import { data, Form, Link, useNavigation } from "react-router";
import { ArrowLeft } from "lucide-react";
import type { Route } from "./+types/compras.$numero";
import { encerrarCompra, obterCompra, receberCompra } from "~/db/compras.server";
import { requireMinRole } from "~/lib/auth.server";
import { centavos, fmtData } from "~/lib/formato";
import { Aviso } from "~/components/aviso";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";

export const handle = { title: "Pedido de Compra" };

export function meta({ params }: Route.MetaArgs) {
  return [{ title: `Pedido de Compra ${params.numero} — Empac` }];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  await requireMinRole(request, "gerente");
  const compra = await obterCompra(Number(params.numero) || 0);
  if (!compra) throw data("Pedido não encontrado", { status: 404 });
  return compra;
}

export async function action({ request, params }: Route.ActionArgs) {
  const usuario = await requireMinRole(request, "gerente");
  const fd = await request.formData();
  const numero = Number(params.numero) || 0;
  const acao = fd.get("acao");
  if (acao === "encerrar" || acao === "reabrir") {
    const r = await encerrarCompra(numero, acao === "encerrar", usuario.email);
    return r.ok ? { ok: acao === "encerrar" ? "Pedido encerrado." : "Pedido reaberto." } : { erro: r.erro };
  }
  const r = await receberCompra(
    numero,
    {
      produtoId: Number(fd.get("produtoId")),
      documento: "NF",
      numero: String(fd.get("numero") ?? ""),
      quantidade: Number(fd.get("quantidade")),
      valor: Number(fd.get("valor")),
      data: String(fd.get("data") ?? ""),
    },
    usuario.email,
  );
  return r.ok ? { ok: "Material recebido e somado ao estoque." } : { erro: r.erro };
}

export default function CompraPage({ loaderData, actionData }: Route.ComponentProps) {
  const { pedido: p, entradas, hoje } = loaderData;
  const ocupado = useNavigation().state !== "idle";
  const [recebendo, setRecebendo] = React.useState(0);
  const [nota, setNota] = React.useState("");
  const item = p.itens.find((i) => i.produtoId === recebendo);
  const qtd = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });

  React.useEffect(() => {
    if (actionData && "ok" in actionData) setRecebendo(0);
  }, [actionData]);

  return (
    <main className="mx-auto w-full min-w-0 max-w-4xl space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Pedido {p.numero}</h1>
          <p className="text-sm text-muted-foreground">
            {p.fornecedorNome} — pedido em {fmtData(p.dataPedido)}
            {p.dataEntrega && `, previsto para ${fmtData(p.dataEntrega)}`}
          </p>
          {p.observacao && <p className="text-sm">{p.observacao}</p>}
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline">{p.situacao}</Badge>
          <Form method="post">
            <Button type="submit" name="acao" value={p.encerrado ? "reabrir" : "encerrar"} variant="outline" size="sm" disabled={ocupado}>
              {p.encerrado ? "Reabrir" : "Encerrar"}
            </Button>
          </Form>
          <Button asChild variant="ghost" size="sm">
            <Link to="/compras"><ArrowLeft className="size-4" />Voltar</Link>
          </Button>
        </div>
      </div>
      <Aviso {...actionData} />

      <Card>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/50 text-muted-foreground">
              <tr>
                <th className="px-4 py-2 text-left font-medium">Produto</th>
                <th className="px-4 py-2 text-right font-medium">Pedido</th>
                <th className="px-4 py-2 text-right font-medium">Recebido</th>
                <th className="px-4 py-2 text-right font-medium">Falta</th>
                <th className="px-4 py-2 text-right font-medium">Preço</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {p.itens.map((i) => (
                <tr key={i.produtoId}>
                  <td className="px-4 py-2">P{i.produtoId} - {i.nome}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{qtd(i.quantidade)} {i.unidade}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{qtd(i.recebido)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{qtd(i.falta)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{i.valorUnitario ? centavos(i.valorUnitario * 100) : "—"}</td>
                  <td className="px-4 py-2 text-right">
                    {!p.encerrado && (
                      <Button type="button" variant="outline" size="sm" onClick={() => setRecebendo(i.produtoId)}>Receber</Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {item && !p.encerrado && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Receber {item.nome}</CardTitle>
          </CardHeader>
          <CardContent>
            <Form method="post" key={item.produtoId} className="grid items-end gap-4 sm:grid-cols-5">
              <input type="hidden" name="produtoId" value={item.produtoId} />
              <div>
                <Label htmlFor="numero">Nota fiscal</Label>
                <Input id="numero" name="numero" required maxLength={10} value={nota} onChange={(e) => setNota(e.target.value)} className="mt-1" />
              </div>
              <div>
                <Label htmlFor="data">Data</Label>
                <Input id="data" name="data" type="date" max={hoje} required defaultValue={hoje} className="mt-1" />
              </div>
              <div>
                <Label htmlFor="quantidade">Quantidade ({item.unidade})</Label>
                <Input id="quantidade" name="quantidade" type="number" min="0.001" step="0.001" required defaultValue={item.falta || ""} className="mt-1" />
              </div>
              <div>
                <Label htmlFor="valor">Valor total (R$)</Label>
                <Input id="valor" name="valor" type="number" min="0" step="0.01" required defaultValue={item.falta && item.valorUnitario ? (item.falta * item.valorUnitario).toFixed(2) : ""} className="mt-1" />
              </div>
              <Button type="submit" disabled={ocupado}>Dar entrada</Button>
            </Form>
          </CardContent>
        </Card>
      )}

      {entradas.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Recebimentos</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            {entradas.map((m) => (
              <p key={m.id}>
                {fmtData(m.data)} — {m.documento} {m.numero} — {m.produtoNome}: {m.operacao === 3 && "−"}
                {qtd(m.quantidade)} {m.unidade}, {centavos(m.valorCentavos ?? 0)}
                {m.operacao === 3 && <span className="text-destructive"> (desfeito)</span>}
              </p>
            ))}
            <p className="pt-2 text-muted-foreground">
              Para corrigir um recebimento, use “Desfazer” em <Link to="/entrada-estoque" className="underline">Entrada de Estoque</Link>.
            </p>
          </CardContent>
        </Card>
      )}
    </main>
  );
}
