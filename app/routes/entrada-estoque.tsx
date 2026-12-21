import React from "react";
import { Form, useNavigation } from "react-router";
import { WarehouseIcon } from "lucide-react";
import type { Route } from "./+types/entrada-estoque";
import { requireUsuario } from "~/lib/auth.server";
import { telaDeEntrada } from "~/db/consultas.server";
import { estornarMovimento, registrarEntrada } from "~/db/gravacoes.server";
import { Aviso } from "~/components/aviso";
import { DesfazerMovimento } from "~/components/desfazer-movimento";
import { ProdutoPicker } from "~/components/produto-picker";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { centavos, fmtData } from "~/lib/formato";

export const handle = { title: "Entrada de Estoque" };

export function meta({}: Route.MetaArgs) {
  return [{ title: "Entrada de Estoque — Empac" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  await requireUsuario(request);
  return telaDeEntrada();
}

export async function action({ request }: Route.ActionArgs) {
  const usuario = await requireUsuario(request);
  const fd = await request.formData();
  const texto = (k: string) => String(fd.get(k) ?? "");
  const numero = (k: string) => Number(fd.get(k) ?? 0);

  if (texto("acao") === "desfazer") {
    const r = await estornarMovimento(numero("movimentoId"), usuario.email);
    return r.ok ? { ok: "Entrada desfeita." } : { erro: r.erro };
  }
  const r = await registrarEntrada(
    {
      produtoId: numero("produtoId"),
      fornecedorId: numero("fornecedorId"),
      documento: texto("documento"),
      numero: texto("numero"),
      quantidade: numero("quantidade"),
      valor: numero("valor"),
      data: texto("data"),
    },
    usuario.email,
  );
  return r.ok ? { ok: "Entrada registrada.", limpar: true } : { erro: r.erro };
}

const campoSelect =
  "mt-1 h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

export default function EntradaEstoquePage({ loaderData, actionData }: Route.ComponentProps) {
  const { fornecedores, entradas, hoje } = loaderData;
  const ocupado = useNavigation().state !== "idle";
  const [produto, setProduto] = React.useState({ id: 0, nome: "" });
  const [quantidade, setQuantidade] = React.useState("");
  const [valor, setValor] = React.useState("");

  // Nota, data e fornecedor ficam: a mesma nota costuma ter vários produtos.
  React.useEffect(() => {
    if (actionData && "limpar" in actionData) {
      setProduto({ id: 0, nome: "" });
      setQuantidade("");
      setValor("");
    }
  }, [actionData]);

  const unitario = Number(quantidade) > 0 && Number(valor) > 0 ? Number(valor) / Number(quantidade) : 0;

  return (
    <main className="mx-auto w-full min-w-0 max-w-5xl space-y-6 p-6">
      <div className="flex items-center gap-3">
        <WarehouseIcon className="size-6" />
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Entrada de Estoque</h1>
          <p className="text-sm text-muted-foreground">Material que chegou por nota fiscal ou requisição.</p>
        </div>
      </div>

      <Aviso {...actionData} />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Nova entrada</CardTitle>
        </CardHeader>
        <CardContent>
          <Form method="post" className="space-y-4">
            <input type="hidden" name="produtoId" value={produto.id} />
            <div className="grid gap-4 sm:grid-cols-4">
              <div>
                <Label htmlFor="documento">Documento</Label>
                <select id="documento" name="documento" defaultValue="NF" className={campoSelect}>
                  <option value="NF">Nota fiscal</option>
                  <option value="RE">Requisição</option>
                </select>
              </div>
              <div>
                <Label htmlFor="numero">Número</Label>
                <Input id="numero" name="numero" maxLength={10} className="mt-1" />
              </div>
              <div>
                <Label htmlFor="data">Data</Label>
                <Input id="data" name="data" type="date" max={hoje} required defaultValue={hoje} className="mt-1" />
              </div>
              <div>
                <Label htmlFor="fornecedorId">Fornecedor</Label>
                <select id="fornecedorId" name="fornecedorId" required defaultValue="" className={campoSelect}>
                  <option value="" disabled>Escolha</option>
                  {fornecedores.map((f) => (
                    <option key={f.id} value={f.id}>{f.nome}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <Label>Produto</Label>
              <div className="mt-1">
                <ProdutoPicker
                  produtoId={produto.id}
                  produtoNome={produto.nome}
                  onChange={(id, nome) => setProduto({ id, nome })}
                />
              </div>
            </div>
            <div className="grid items-end gap-4 sm:grid-cols-4">
              <div>
                <Label htmlFor="quantidade">Quantidade</Label>
                <Input id="quantidade" name="quantidade" type="number" min="0.001" step="0.001" required value={quantidade} onChange={(e) => setQuantidade(e.target.value)} className="mt-1" />
              </div>
              <div>
                <Label htmlFor="valor">Valor total (R$)</Label>
                <Input id="valor" name="valor" type="number" min="0" step="0.01" required value={valor} onChange={(e) => setValor(e.target.value)} className="mt-1" />
              </div>
              <p className="pb-2 text-sm text-muted-foreground">
                {unitario > 0 && <>Unitário: {unitario.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</>}
              </p>
              <div className="flex justify-end">
                <Button type="submit" disabled={ocupado || !produto.id}>Registrar entrada</Button>
              </div>
            </div>
          </Form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Últimas entradas</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="border-y bg-muted/50 text-muted-foreground">
              <tr>
                <th className="px-4 py-2 text-left font-medium">Data</th>
                <th className="px-4 py-2 text-left font-medium">Documento</th>
                <th className="px-4 py-2 text-left font-medium">Produto</th>
                <th className="px-4 py-2 text-left font-medium">Fornecedor</th>
                <th className="px-4 py-2 text-right font-medium">Quantidade</th>
                <th className="px-4 py-2 text-right font-medium">Valor</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {entradas.map((m) => (
                <tr key={m.id}>
                  <td className="px-4 py-1.5 tabular-nums">{fmtData(m.data)}</td>
                  <td className="px-4 py-1.5 text-muted-foreground">{m.documento} {m.numero}</td>
                  <td className="px-4 py-1.5">
                    P{m.produtoId} - {m.produtoNome}
                    {m.operacao === 3 && <span className="text-destructive"> (desfeita)</span>}
                  </td>
                  <td className="px-4 py-1.5">{m.fornecedorNome}</td>
                  <td className="px-4 py-1.5 text-right tabular-nums">
                    {m.operacao === 3 && "−"}
                    {m.quantidade.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} {m.unidade}
                  </td>
                  <td className="px-4 py-1.5 text-right tabular-nums">{centavos(m.valorCentavos ?? 0)}</td>
                  <td className="px-4 py-1.5 text-right">{m.podeDesfazer && <DesfazerMovimento id={m.id} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </main>
  );
}
