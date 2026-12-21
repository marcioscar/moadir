import React from "react";
import { data, Form, Link, useNavigation } from "react-router";
import { ArrowLeft } from "lucide-react";
import type { Route } from "./+types/estoque.$id";
import { cartaoDoProduto, registrarContagem, registrarPerda } from "~/db/estoque.server";
import { estornarMovimento } from "~/db/gravacoes.server";
import { requireMinRole } from "~/lib/auth.server";
import { centavos, fmtData, fmtQtd } from "~/lib/formato";
import { sinalDoMovimento } from "~/regras/movimento.ts";
import { Aviso } from "~/components/aviso";
import { DesfazerMovimento } from "~/components/desfazer-movimento";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";

export const handle = { title: "Cartão de Estoque" };

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: `${loaderData?.produto.nome ?? "Cartão de Estoque"} — Empac` }];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  await requireMinRole(request, "gerente");
  const pedido = new URL(request.url).searchParams.get("desde") ?? "";
  const seisMeses = new Date(Date.now() - 183 * 86_400_000).toISOString().slice(0, 10);
  const desde = /^\d{4}-\d{2}-\d{2}$/.test(pedido) && !Number.isNaN(Date.parse(pedido)) ? pedido : seisMeses;
  const cartao = await cartaoDoProduto(Number(params.id) || 0, desde);
  if (!cartao) throw data("Produto não encontrado", { status: 404 });
  return { ...cartao, desde };
}

export async function action({ request, params }: Route.ActionArgs) {
  const usuario = await requireMinRole(request, "gerente");
  const fd = await request.formData();
  const t = (k: string) => String(fd.get(k) ?? "");
  const produtoId = Number(params.id) || 0;
  const quantidade = t("quantidade") === "" ? Number.NaN : Number(t("quantidade"));
  if (t("acao") === "desfazer") {
    const r = await estornarMovimento(Number(t("movimentoId")), usuario.email);
    return r.ok ? { ok: "Lançamento desfeito." } : { erro: r.erro };
  }
  if (t("acao") === "perda") {
    const r = await registrarPerda({ produtoId, quantidade, data: t("data"), motivo: t("motivo") }, usuario.email);
    return r.ok ? { ok: "Perda registrada." } : { erro: r.erro };
  }
  const r = await registrarContagem([{ produtoId, contado: quantidade, saldoVisto: Number(t("saldoVisto")) }], t("motivo"), usuario.email);
  if (!r.ok) return { erro: r.erro };
  if (r.mudaram?.length) return { erro: "O saldo mudou enquanto você digitava. Confira e tente de novo." };
  return { ok: r.ajustados ? "Saldo corrigido." : "O saldo já estava certo." };
}

export default function CartaoPage({ loaderData, actionData }: Route.ComponentProps) {
  const { produto: p, movimentos, desde, hoje } = loaderData;
  const ocupado = useNavigation().state !== "idle";
  const [acao, setAcao] = React.useState<"" | "perda" | "ajuste">("");
  const passo = 1 / 10 ** p.casas;

  React.useEffect(() => {
    if (actionData && "ok" in actionData) setAcao("");
  }, [actionData]);

  return (
    <main className="mx-auto w-full min-w-0 max-w-5xl space-y-6 p-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex-1">
          <h1 className="text-2xl font-semibold tracking-tight">P{p.id} - {p.nome}</h1>
          <p className="text-sm text-muted-foreground">
            Saldo: <strong className="text-foreground">{fmtQtd(p.saldo, p.casas)} {p.unidade}</strong>
            {p.minimo > 0 && ` · mínimo ${fmtQtd(p.minimo, p.casas)}`}
            {p.local && ` · local ${p.local}`}
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => setAcao("ajuste")}>Corrigir saldo</Button>
        <Button type="button" variant="outline" size="sm" onClick={() => setAcao("perda")}>Registrar perda</Button>
        <Button asChild variant="ghost" size="sm"><Link to="/estoque"><ArrowLeft className="size-4" />Voltar</Link></Button>
      </div>
      <Aviso {...actionData} />

      {acao && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{acao === "perda" ? "Registrar perda" : "Corrigir saldo pelo que foi contado"}</CardTitle>
          </CardHeader>
          <CardContent>
            <Form method="post" key={acao} className="grid items-end gap-4 sm:grid-cols-[10rem_10rem_1fr_auto]">
              <input type="hidden" name="acao" value={acao} />
              <input type="hidden" name="saldoVisto" value={p.saldo} />
              <div>
                <Label htmlFor="quantidade">{acao === "perda" ? "Quantidade perdida" : "Quantidade contada"}</Label>
                <Input id="quantidade" name="quantidade" type="number" min={acao === "perda" ? passo : 0} step={passo} required autoFocus className="mt-1" />
              </div>
              {acao === "perda" ? (
                <div>
                  <Label htmlFor="data">Data</Label>
                  <Input id="data" name="data" type="date" required max={hoje} defaultValue={hoje} className="mt-1" />
                </div>
              ) : <span />}
              <div>
                <Label htmlFor="motivo">Motivo</Label>
                <Input id="motivo" name="motivo" maxLength={100} required={acao === "perda"} className="mt-1" />
              </div>
              <div className="flex gap-1">
                <Button type="submit" disabled={ocupado}>Gravar</Button>
                <Button type="button" variant="ghost" onClick={() => setAcao("")}>Cancelar</Button>
              </div>
            </Form>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <CardTitle className="text-base">Cartão de estoque</CardTitle>
          <Form method="get" className="flex items-center gap-2">
            <Label htmlFor="desde">Desde</Label>
            <Input id="desde" name="desde" type="date" defaultValue={desde} className="w-40" />
            <Button type="submit" variant="outline" size="sm">Ver</Button>
          </Form>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="border-y bg-muted/50 text-muted-foreground">
              <tr>
                <th className="px-4 py-2 text-left font-medium">Data</th>
                <th className="px-4 py-2 text-left font-medium">Movimento</th>
                <th className="px-4 py-2 text-left font-medium">Referência</th>
                <th className="px-4 py-2 text-right font-medium">Quantidade</th>
                <th className="px-4 py-2 text-right font-medium">Valor</th>
                <th className="px-4 py-2 text-right font-medium">Saldo</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {movimentos.length === 0 && (
                <tr><td colSpan={7} className="px-4 py-6 text-center text-muted-foreground">Nenhum movimento no período.</td></tr>
              )}
              {movimentos.map((m) => {
                const sinal = sinalDoMovimento(m.operacao);
                return (
                  <tr key={m.id}>
                    <td className="px-4 py-2 tabular-nums">{fmtData(m.data)}</td>
                    <td className="px-4 py-2">{m.nome}</td>
                    <td className="px-4 py-2 text-muted-foreground">
                      {m.encomendaNumero ? `Encomenda ${m.encomendaNumero}` : [m.fornecedorNome, m.fornecedorNome && `${m.documento} ${m.numero ?? ""}`, m.observacao].filter(Boolean).join(" · ") || "—"}
                    </td>
                    <td className={`px-4 py-2 text-right tabular-nums ${sinal < 0 ? "text-destructive" : ""}`}>
                      {sinal > 0 ? "+" : sinal < 0 ? "−" : ""}{fmtQtd(m.quantidade, p.casas)}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">{centavos(m.valorCentavos ?? 0)}</td>
                    <td className="px-4 py-2 text-right font-medium tabular-nums">{fmtQtd(m.saldo, p.casas)}</td>
                    <td className="px-4 py-2 text-right">{m.podeDesfazer && <DesfazerMovimento id={m.id} />}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CardContent>
      </Card>
      <p className="text-xs text-muted-foreground">
        O saldo é contado do atual para trás. Entre 27/06 e 30/08/2026 faltam movimentos vindos do sistema antigo, então os
        saldos anteriores a 31/08/2026 podem não bater com os da época.
      </p>
    </main>
  );
}
