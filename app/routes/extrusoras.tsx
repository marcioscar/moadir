import React from "react";
import { Form, Link, useNavigation } from "react-router";
import { LayersIcon } from "lucide-react";
import type { Route } from "./+types/extrusoras";
import { darBaixa, darCarga, telaDeExtrusoras, tirarCarga } from "~/db/extrusoras.server";
import { requireUsuario } from "~/lib/auth.server";
import { fmtData, fmtDuracao, fmtQtd } from "~/lib/formato";
import { ROLE_LEVEL } from "~/lib/roles";
import { Aviso } from "~/components/aviso";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Input } from "~/components/ui/input";

export const handle = { title: "Extrusoras" };

export function meta({}: Route.MetaArgs) {
  return [{ title: "Extrusoras — Empac" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const usuario = await requireUsuario(request);
  return { ...(await telaDeExtrusoras()), podeEditar: ROLE_LEVEL[usuario.role] >= ROLE_LEVEL.gerente };
}

export async function action({ request }: Route.ActionArgs) {
  const usuario = await requireUsuario(request);
  const fd = await request.formData();
  const n = (k: string) => Number(fd.get(k) ?? 0);
  const acao = fd.get("acao");
  if (acao === "baixa" || acao === "tirar") {
    const r = await (acao === "baixa" ? darBaixa : tirarCarga)(n("extrusoraId"), n("guia"), usuario.email);
    if (!r.ok) return { erro: r.erro };
    return { ok: acao === "baixa" ? `Guia ${n("guia")} terminada na extrusora ${n("extrusoraId")}.` : `Guia ${n("guia")} voltou para a lista.` };
  }
  const r = await darCarga({ guia: n("guia"), extrusoraId: n("extrusoraId"), kg: n("kg"), data: String(fd.get("data") ?? "") }, usuario.email);
  return r.ok ? { ok: `Guia ${n("guia")} na fila da extrusora ${n("extrusoraId")}.` } : { erro: r.erro };
}

type Dados = Route.ComponentProps["loaderData"];

function LinhaSemMaquina({ g, maquinas, hoje }: { g: Dados["semMaquina"][number]; maquinas: Dados["maquinas"]; hoje: string }) {
  const ocupado = useNavigation().state !== "idle";
  return (
    <tr>
      <td className="px-4 py-2">
        <Link to={`/guia-servico/${g.id}`} className="font-mono underline underline-offset-4">{g.id}</Link> {g.produto}
        <span className="block text-xs text-muted-foreground">
          {g.clienteNome} · {fmtQtd(g.larguraCm, 1)} cm{g.resina && ` · ${g.resina}`}{g.entrega && ` · entrega ${fmtData(g.entrega)}`}
        </span>
      </td>
      <td className="px-4 py-2">
        <Form method="post" className="flex flex-wrap items-center justify-end gap-2">
          <input type="hidden" name="guia" value={g.id} />
          <input type="hidden" name="data" value={hoje} />
          <Input name="kg" type="number" min="0.001" step="0.001" required defaultValue={g.kg || ""} aria-label="Quilos" className="h-8 w-28" />
          <span className="text-sm text-muted-foreground">kg</span>
          <select
            name="extrusoraId"
            required
            defaultValue={g.sugestao ?? ""}
            aria-label="Extrusora"
            className="h-8 rounded-md border border-input bg-transparent px-2 text-sm"
          >
            <option value="" disabled>Escolha</option>
            {maquinas.map((m) => (
              <option key={m.id} value={m.id}>Extrusora {m.id}{m.id === g.sugestao ? " (sugerida)" : ""}</option>
            ))}
          </select>
          <Button type="submit" size="sm" disabled={ocupado}>Pôr na fila</Button>
        </Form>
      </td>
    </tr>
  );
}

export default function ExtrusorasPage({ loaderData, actionData }: Route.ComponentProps) {
  const { maquinas, semMaquina, hoje, podeEditar } = loaderData;
  const ocupado = useNavigation().state !== "idle";
  return (
    <main className="mx-auto w-full min-w-0 max-w-6xl space-y-6 p-6">
      <div className="flex flex-wrap items-center gap-3">
        <LayersIcon className="size-6" />
        <div className="flex-1">
          <h1 className="text-2xl font-semibold tracking-tight">Extrusoras</h1>
          <p className="text-sm text-muted-foreground">
            O serviço sai da fila com a baixa ou quando a encomenda passa da extrusão.
          </p>
        </div>
        <Button asChild variant="outline" size="sm"><Link to="/extrusoras/relatorio">Relatório</Link></Button>
        {podeEditar && <Button asChild size="sm"><Link to="/extrusoras/nova">Nova extrusora</Link></Button>}
      </div>
      <Aviso {...actionData} />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Guias sem extrusora ({semMaquina.length})</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <tbody className="divide-y">
              {semMaquina.length === 0 && (
                <tr><td className="px-4 py-6 text-center text-muted-foreground">Todas as guias já têm extrusora.</td></tr>
              )}
              {semMaquina.map((g) => (
                <LinhaSemMaquina key={`${g.id}-${g.sugestao}`} g={g} maquinas={maquinas} hoje={hoje} />
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        {maquinas.map((m) => (
          <Card key={m.id}>
            <CardHeader>
              <CardTitle className="flex items-baseline justify-between text-base">
                <span>
                  {podeEditar ? (
                    <Link to={`/extrusoras/${m.id}`} className="underline underline-offset-4">Extrusora {m.id}</Link>
                  ) : `Extrusora ${m.id}`}
                </span>
                <span className="tabular-nums">{m.cargas.length ? fmtDuracao(m.carga) : "livre"}</span>
              </CardTitle>
              <p className="text-xs text-muted-foreground">
                {m.larguraMin ? `${fmtQtd(m.larguraMin)} a ` : "até "}{fmtQtd(m.larguraMax ?? 0)} cm · {fmtQtd(m.kgPorHora ?? 0)} kg/h · {m.resinas.join(", ")}
              </p>
            </CardHeader>
            <CardContent className="divide-y text-sm">
              {m.cargas.map((c) => (
                <div key={c.guiaNumero} className="flex items-center gap-3 py-2">
                  <div className="min-w-0 flex-1">
                    <Link to={`/guia-servico/${c.guiaNumero}`} className="font-mono underline underline-offset-4">{c.guiaNumero}</Link>{" "}
                    {c.produto ?? "guia sem encomenda"}
                    <span className="block text-xs text-muted-foreground">
                      {fmtQtd(c.kg)} kg · {fmtDuracao(c.horas)} · {fmtData(c.data ?? "")}
                    </span>
                  </div>
                  <Form method="post" className="flex gap-1">
                    <input type="hidden" name="extrusoraId" value={m.id} />
                    <input type="hidden" name="guia" value={c.guiaNumero} />
                    <Button type="submit" name="acao" value="baixa" variant="outline" size="sm" disabled={ocupado}>Terminou</Button>
                    <Button type="submit" name="acao" value="tirar" variant="ghost" size="sm" disabled={ocupado}>Tirar</Button>
                  </Form>
                </div>
              ))}
            </CardContent>
          </Card>
        ))}
      </div>
    </main>
  );
}
