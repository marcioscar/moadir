import { Form, Link, useNavigation } from "react-router";
import type { Route } from "./+types/prejuizos.fechar";
import { fecharPlanilha, reabrirPlanilha, telaDeFechamento } from "~/db/fechamento.server";
import { requireMinRole } from "~/lib/auth.server";
import { centavos, fmtData } from "~/lib/formato";
import { Aviso } from "~/components/aviso";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "~/components/ui/card";

export const handle = { title: "Fechar Planilhas" };

export function meta({}: Route.MetaArgs) {
  return [{ title: "Fechar Planilhas — Empac" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  await requireMinRole(request, "gerente");
  return telaDeFechamento();
}

export async function action({ request }: Route.ActionArgs) {
  const usuario = await requireMinRole(request, "gerente");
  const fd = await request.formData();
  if (fd.get("acao") === "reabrir") {
    const r = await reabrirPlanilha(Number(fd.get("id")), usuario.email);
    return r.ok ? { ok: `Planilha ${fd.get("id")} reaberta.` } : { erro: r.erro };
  }
  const ids = [...new Set(fd.getAll("id").map(Number))];
  if (!ids.length) return { erro: "marque pelo menos uma encomenda" };
  const erros = [];
  for (const id of ids) {
    const r = await fecharPlanilha(id, usuario.email);
    if (!r.ok) erros.push(r.erro);
  }
  const feitas = ids.length - erros.length;
  return { ok: feitas ? `${feitas} planilha(s) fechada(s).` : undefined, erro: erros.length ? erros.join("; ") : undefined };
}

const cor = (v: number) => `px-4 py-2 text-right tabular-nums ${v < 0 ? "text-destructive" : ""}`;

export default function FecharPage({ loaderData, actionData }: Route.ComponentProps) {
  const { semana, ano, abertas, fechadas } = loaderData;
  const ocupado = useNavigation().state !== "idle";
  const cabecalho = (
    <>
      <th className="px-4 py-2 text-left font-medium">Encomenda</th>
      <th className="px-4 py-2 text-left font-medium">Cliente</th>
      <th className="px-4 py-2 text-right font-medium">Venda</th>
      <th className="px-4 py-2 text-right font-medium">Custo</th>
      <th className="px-4 py-2 text-right font-medium">Resultado</th>
    </>
  );
  return (
    <main className="mx-auto w-full min-w-0 max-w-5xl space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Fechar Planilhas</h1>
        <p className="text-sm text-muted-foreground">
          O resultado fica gravado como está hoje e entra na {semana}ª semana de {ano}.
        </p>
      </div>
      <Aviso ok={actionData?.ok} />
      <Aviso erro={actionData?.erro} />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Produzidas, esperando fechamento ({abertas.length})</CardTitle>
          <CardDescription>
            Aqui só aparece o que teve a produção lançada no site. O que foi fechado no Windows chega pela importação.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <Form method="post" key={abertas.map((a) => a.id).join()}>
            <table className="w-full text-sm">
              <thead className="border-y bg-muted/50 text-muted-foreground"><tr><th className="w-10" />{cabecalho}</tr></thead>
              <tbody className="divide-y">
                {abertas.length === 0 && (
                  <tr><td colSpan={6} className="px-4 py-6 text-center text-muted-foreground">Nenhuma planilha para fechar.</td></tr>
                )}
                {abertas.map((p) => (
                  <tr key={p.id}>
                    <td className="pl-4">
                      <input type="checkbox" name="id" value={p.id} aria-label={`Fechar ${p.id}`} disabled={p.vendaCentavos <= 0}
                        defaultChecked={p.vendaCentavos > 0 && p.avisos.length === 0} className="size-4 accent-primary" />
                    </td>
                    <td className="px-4 py-2">
                      <Link to={`/planilha/${p.id}`} className="font-mono underline underline-offset-4">{p.id}</Link> {p.produto}
                      {p.avisos.length > 0 && <span className="block text-xs text-amber-700">Confira: {p.avisos.join("; ")}</span>}
                    </td>
                    <td className="px-4 py-2">{p.clienteNome}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{centavos(p.vendaCentavos)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{centavos(p.custoCentavos)}</td>
                    <td className={cor(p.resultadoCentavos)}>{centavos(p.resultadoCentavos)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {abertas.length > 0 && (
              <div className="flex justify-end border-t p-4"><Button type="submit" disabled={ocupado}>Fechar as marcadas</Button></div>
            )}
          </Form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-base">Últimas fechadas no site</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="border-y bg-muted/50 text-muted-foreground">
              <tr><th className="px-4 py-2 text-left font-medium">Semana</th>{cabecalho}<th /></tr>
            </thead>
            <tbody className="divide-y">
              {fechadas.length === 0 && (
                <tr><td colSpan={7} className="px-4 py-6 text-center text-muted-foreground">Nenhuma ainda.</td></tr>
              )}
              {fechadas.map((f) => (
                <tr key={f.encomendaId}>
                  <td className="px-4 py-2">{f.semana}ª <span className="text-xs text-muted-foreground">{fmtData(f.data)}</span></td>
                  <td className="px-4 py-2"><Link to={`/planilha/${f.encomendaId}`} className="font-mono underline underline-offset-4">{f.encomendaId}</Link> {f.produto}</td>
                  <td className="px-4 py-2">{f.clienteNome}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{centavos(f.vendaCentavos)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{centavos(f.custoCentavos)}</td>
                  <td className={cor(f.resultadoCentavos)}>{centavos(f.resultadoCentavos)}</td>
                  <td className="px-4 text-right">
                    <Form method="post">
                      <input type="hidden" name="id" value={f.encomendaId} />
                      <Button type="submit" name="acao" value="reabrir" variant="ghost" size="sm" disabled={ocupado}>Reabrir</Button>
                    </Form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </main>
  );
}
