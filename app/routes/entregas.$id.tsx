import { data, Form, Link, useNavigation } from "react-router";
import { ArrowLeft, TruckIcon } from "lucide-react";
import type { Route } from "./+types/entregas.$id";
import { requireUsuario } from "~/lib/auth.server";
import { buscarEntrega } from "~/db/consultas.server";
import { estornarMovimento, registrarEntrega, registrarProducao } from "~/db/gravacoes.server";
import { Aviso } from "~/components/aviso";
import { DesfazerMovimento } from "~/components/desfazer-movimento";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Checkbox } from "~/components/ui/checkbox";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { centavos, fmtData } from "~/lib/formato";

export const handle = { title: "Produção e Entrega" };

export function meta({ params }: Route.MetaArgs) {
  return [{ title: `Entrega — Encomenda ${params.id} — Empac` }];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  await requireUsuario(request);
  const entrega = await buscarEntrega(Number(params.id) || 0);
  if (!entrega) throw data("Encomenda não encontrada", { status: 404 });
  return entrega;
}

export async function action({ request, params }: Route.ActionArgs) {
  const usuario = await requireUsuario(request);
  const fd = await request.formData();
  const texto = (k: string) => String(fd.get(k) ?? "");
  const id = Number(params.id);
  const comum = { id, quantidade: Number(fd.get("quantidade") ?? 0), data: texto("data") };

  switch (texto("acao")) {
    case "producao": {
      const r = await registrarProducao({ ...comum, concluida: fd.has("concluida") }, usuario.email);
      return r.ok ? { ok: "Produção registrada." } : { erro: r.erro };
    }
    case "entrega": {
      const r = await registrarEntrega(
        { ...comum, documento: texto("documento"), faltaProduzir: fd.has("faltaProduzir") },
        usuario.email,
      );
      return r.ok ? { ok: "Entrega registrada." } : { erro: r.erro };
    }
    case "desfazer": {
      const r = await estornarMovimento(Number(fd.get("movimentoId")), usuario.email);
      return r.ok ? { ok: "Lançamento desfeito." } : { erro: r.erro };
    }
    default:
      return { erro: "Ação inválida" };
  }
}

const OPERACAO: Record<number, string> = {
  1: "Produção",
  2: "Entrega",
  3: "Produção desfeita",
  4: "Entrega desfeita",
};

export default function EntregaPage({ loaderData, actionData }: Route.ComponentProps) {
  const { encomenda: e, casas, hoje, produzida, entregue, emEstoque, movimentos } = loaderData;
  const ocupado = useNavigation().state !== "idle";
  const passo = casas ? (1 / 10 ** casas).toFixed(casas) : "1";
  const qtd = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: casas });
  const falta = Math.max(0, Number((e.qtdPedida - produzida).toFixed(casas)));
  const podeProduzir = e.estado <= 7;
  const podeEntregar = (e.estado === 6 || e.estado === 7) && emEstoque > 0;
  // refaz os formulários, com os novos valores sugeridos, a cada lançamento
  const versao = `${movimentos.length}-${e.estado}`;

  return (
    <main className="mx-auto w-full min-w-0 max-w-4xl space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <TruckIcon className="size-6" />
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              Encomenda <span className="font-mono text-muted-foreground">{String(e.id).padStart(4, "0")}</span>
            </h1>
            <p className="text-sm text-muted-foreground">
              {e.clienteNome} — {e.produto}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline">{e.estadoNome}</Badge>
          <Button asChild variant="ghost" size="sm">
            <Link to="/entregas">
              <ArrowLeft className="size-4" />
              Voltar
            </Link>
          </Button>
        </div>
      </div>

      <Aviso {...actionData} />

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {(
          [
            ["Pedida", e.qtdPedida],
            ["Produzida", produzida],
            ["Entregue", entregue],
            ["Pronta em estoque", emEstoque],
          ] as const
        ).map(([rotulo, valor]) => (
          <div key={rotulo} className="rounded-lg border p-4">
            <p className="text-xs text-muted-foreground">{rotulo}</p>
            <p className="text-xl font-semibold tabular-nums">
              {qtd(valor)} <span className="text-sm font-normal text-muted-foreground">{e.unidade}</span>
            </p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">1. Produção pronta</CardTitle>
          </CardHeader>
          <CardContent>
            {podeProduzir ? (
              <Form method="post" key={`p${versao}`} className="space-y-4">
                <input type="hidden" name="acao" value="producao" />
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="p-qtd">Quantidade ({e.unidade})</Label>
                    <Input id="p-qtd" name="quantidade" type="number" min={passo} step={passo} required defaultValue={falta || ""} className="mt-1" />
                  </div>
                  <div>
                    <Label htmlFor="p-data">Data</Label>
                    <Input id="p-data" name="data" type="date" max={hoje} required defaultValue={hoje} className="mt-1" />
                  </div>
                </div>
                {e.estado < 6 && (
                  <label className="flex items-start gap-2 text-sm">
                    <Checkbox name="concluida" defaultChecked className="mt-0.5" />
                    <span>
                      Produção concluída
                      <span className="block text-xs text-muted-foreground">
                        Libera a entrega e encerra o lançamento de consumo. Desmarque se ainda falta produzir.
                      </span>
                    </span>
                  </label>
                )}
                <Button type="submit" disabled={ocupado}>Registrar produção</Button>
              </Form>
            ) : (
              <p className="text-sm text-muted-foreground">Encomenda já entregue ou encerrada.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">2. Entrega ao cliente</CardTitle>
          </CardHeader>
          <CardContent>
            {podeEntregar ? (
              <Form method="post" key={`e${versao}`} className="space-y-4">
                <input type="hidden" name="acao" value="entrega" />
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="e-qtd">Quantidade ({e.unidade})</Label>
                    <Input id="e-qtd" name="quantidade" type="number" min={passo} max={emEstoque} step={passo} required defaultValue={emEstoque} className="mt-1" />
                  </div>
                  <div>
                    <Label htmlFor="e-data">Data</Label>
                    <Input id="e-data" name="data" type="date" max={hoje} required defaultValue={hoje} className="mt-1" />
                  </div>
                </div>
                <div>
                  <Label htmlFor="e-doc">Nº da requisição (opcional)</Label>
                  <Input id="e-doc" name="documento" maxLength={10} placeholder="Em branco, usa dia e mês" className="mt-1" />
                </div>
                <label className="flex items-start gap-2 text-sm">
                  <Checkbox name="faltaProduzir" className="mt-0.5" />
                  <span>
                    Ainda falta produzir o restante
                    <span className="block text-xs text-muted-foreground">
                      Sem marcar, a encomenda vira “Entregue tudo” quando o estoque zerar.
                    </span>
                  </span>
                </label>
                <Button type="submit" disabled={ocupado}>Registrar entrega</Button>
              </Form>
            ) : (
              <p className="text-sm text-muted-foreground">
                {e.estado >= 8
                  ? "Encomenda já entregue ou encerrada."
                  : emEstoque > 0
                    ? "Há quantidade pronta, mas a produção ainda não foi marcada como concluída."
                    : "Nada pronto em estoque. Registre a produção primeiro."}
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Histórico</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="border-y bg-muted/50 text-muted-foreground">
              <tr>
                <th className="px-4 py-2 text-left font-medium">Data</th>
                <th className="px-4 py-2 text-left font-medium">Lançamento</th>
                <th className="px-4 py-2 text-left font-medium">Documento</th>
                <th className="px-4 py-2 text-right font-medium">Quantidade</th>
                <th className="px-4 py-2 text-right font-medium">Valor</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {movimentos.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-muted-foreground">
                    Nenhum lançamento ainda.
                  </td>
                </tr>
              )}
              {movimentos.map((m) => (
                <tr key={m.id}>
                  <td className="px-4 py-1.5 tabular-nums">{fmtData(m.data)}</td>
                  <td className="px-4 py-1.5">{OPERACAO[m.operacao] ?? `Tipo ${m.operacao}`}</td>
                  <td className="px-4 py-1.5 text-muted-foreground">{m.documento} {m.numero}</td>
                  <td className="px-4 py-1.5 text-right tabular-nums">{qtd(m.quantidade)}</td>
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
