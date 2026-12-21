import React from "react";
import { Form, Link, redirect, useNavigation } from "react-router";
import { PlusIcon, XIcon } from "lucide-react";
import type { Route } from "./+types/compras.nova";
import { criarCompra, fornecedoresParaCompra } from "~/db/compras.server";
import { requireMinRole } from "~/lib/auth.server";
import { centavos } from "~/lib/formato";
import { Aviso } from "~/components/aviso";
import { ProdutoPicker } from "~/components/produto-picker";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";

export const handle = { title: "Novo Pedido de Compra" };

export function meta({}: Route.MetaArgs) {
  return [{ title: "Novo Pedido de Compra — Empac" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  await requireMinRole(request, "gerente");
  return fornecedoresParaCompra();
}

export async function action({ request }: Route.ActionArgs) {
  const usuario = await requireMinRole(request, "gerente");
  const fd = await request.formData();
  const t = (k: string) => String(fd.get(k) ?? "");
  const lista = (k: string) => fd.getAll(k).map(Number);
  const [quantidades, valores] = [lista("quantidade"), lista("valorUnitario")];
  const novo = t("fornecedorId") === "novo";
  const r = await criarCompra(
    {
      fornecedorId: novo ? 0 : Number(t("fornecedorId")),
      fornecedorNovo: novo ? t("fornecedorNovo") : "",
      dataPedido: t("dataPedido"),
      dataEntrega: t("dataEntrega"),
      observacao: t("observacao"),
      itens: lista("produtoId").map((produtoId, i) => ({ produtoId, quantidade: quantidades[i], valorUnitario: valores[i] })),
    },
    usuario.email,
  );
  if (!r.ok) return { erro: r.erro };
  throw redirect(`/compras/${r.numero}`);
}

type Linha = { chave: number; id: number; nome: string; quantidade: string; valor: string };
const linhaVazia = (chave: number): Linha => ({ chave, id: 0, nome: "", quantidade: "", valor: "" });

export default function NovaCompraPage({ loaderData, actionData }: Route.ComponentProps) {
  const { fornecedores, hoje } = loaderData;
  const ocupado = useNavigation().state !== "idle";
  const [fornecedor, setFornecedor] = React.useState("");
  const [linhas, setLinhas] = React.useState([linhaVazia(0)]);
  const proxima = React.useRef(1);
  const mudar = (chave: number, m: Partial<Linha>) =>
    setLinhas((ls) => ls.map((l) => (l.chave === chave ? { ...l, ...m } : l)));
  const total = linhas.reduce((t, l) => t + Number(l.quantidade) * Number(l.valor), 0);

  return (
    <main className="mx-auto w-full min-w-0 max-w-4xl space-y-6 p-6">
      <Aviso erro={actionData?.erro} />
      <Card>
        <CardHeader>
          <CardTitle>Novo pedido de compra</CardTitle>
        </CardHeader>
        <CardContent>
          <Form method="post" className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="fornecedorId">Fornecedor</Label>
                <select
                  id="fornecedorId"
                  name="fornecedorId"
                  required
                  value={fornecedor}
                  onChange={(e) => setFornecedor(e.target.value)}
                  className="mt-1 h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm"
                >
                  <option value="" disabled>Escolha</option>
                  <option value="novo">+ Cadastrar novo fornecedor</option>
                  {fornecedores.map((f) => (
                    <option key={f.id} value={f.id}>{f.nome}</option>
                  ))}
                </select>
                {fornecedor === "novo" && (
                  <Input name="fornecedorNovo" required maxLength={60} placeholder="Nome do novo fornecedor" aria-label="Nome do novo fornecedor" className="mt-2" />
                )}
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="dataPedido">Data do pedido</Label>
                  <Input id="dataPedido" name="dataPedido" type="date" required defaultValue={hoje} className="mt-1" />
                </div>
                <div>
                  <Label htmlFor="dataEntrega">Previsão de chegada</Label>
                  <Input id="dataEntrega" name="dataEntrega" type="date" className="mt-1" />
                </div>
              </div>
            </div>

            <div className="space-y-3">
              {linhas.map((l) => (
                <div key={l.chave} className="grid items-end gap-3 rounded-lg border p-3 sm:grid-cols-[1fr_8rem_8rem_auto]">
                  <input type="hidden" name="produtoId" value={l.id} />
                  <div className="min-w-0">
                    <Label>Produto</Label>
                    <div className="mt-1">
                      <ProdutoPicker produtoId={l.id} produtoNome={l.nome} onChange={(id, nome) => mudar(l.chave, { id, nome })} />
                    </div>
                  </div>
                  <div>
                    <Label htmlFor={`q${l.chave}`}>Quantidade</Label>
                    <Input id={`q${l.chave}`} name="quantidade" type="number" min="0.001" step="0.001" required value={l.quantidade} onChange={(e) => mudar(l.chave, { quantidade: e.target.value })} className="mt-1" />
                  </div>
                  <div>
                    <Label htmlFor={`v${l.chave}`}>Preço unit. (R$)</Label>
                    <Input id={`v${l.chave}`} name="valorUnitario" type="number" min="0" step="0.0001" value={l.valor} onChange={(e) => mudar(l.chave, { valor: e.target.value })} className="mt-1" />
                  </div>
                  <Button type="button" variant="ghost" size="icon" aria-label="Remover produto" disabled={linhas.length === 1} onClick={() => setLinhas((ls) => ls.filter((x) => x.chave !== l.chave))}>
                    <XIcon className="size-4" />
                  </Button>
                </div>
              ))}
              <Button type="button" variant="outline" size="sm" onClick={() => setLinhas((ls) => [...ls, linhaVazia(proxima.current++)])}>
                <PlusIcon className="size-4" />
                Mais um produto
              </Button>
            </div>

            <div>
              <Label htmlFor="observacao">Observação</Label>
              <Input id="observacao" name="observacao" maxLength={200} className="mt-1" />
            </div>
            <div className="flex items-center justify-end gap-3">
              <p className="mr-auto text-sm">Total: <strong>{centavos(total * 100)}</strong></p>
              <Button asChild variant="ghost"><Link to="/compras">Cancelar</Link></Button>
              <Button type="submit" disabled={ocupado || linhas.some((l) => !l.id)}>Salvar pedido</Button>
            </div>
          </Form>
        </CardContent>
      </Card>
    </main>
  );
}
