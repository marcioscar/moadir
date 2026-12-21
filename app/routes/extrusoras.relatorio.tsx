import { Form } from "react-router";
import type { Route } from "./+types/extrusoras.relatorio";
import { relatorioDasExtrusoras } from "~/db/extrusoras.server";
import { hoje } from "~/db/hoje.server";
import { requireUsuario } from "~/lib/auth.server";
import { fmtData, fmtDuracao, fmtQtd } from "~/lib/formato";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";

export const handle = { title: "Relatório das Extrusoras" };

export function meta({}: Route.MetaArgs) {
  return [{ title: "Relatório das Extrusoras — Empac" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  await requireUsuario(request);
  const q = new URL(request.url).searchParams;
  const dia = (k: string, padrao: string) => {
    const v = q.get(k) ?? "";
    return /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : padrao;
  };
  const ate = dia("ate", hoje());
  const de = dia("de", `${ate.slice(0, 7)}-01`);
  return { de, ate, ...(await relatorioDasExtrusoras(de, ate)) };
}

export default function RelatorioExtrusorasPage({ loaderData }: Route.ComponentProps) {
  const { de, ate, cargas, totais } = loaderData;
  const soma = (k: "servicos" | "kgFeitos" | "kgNaFila" | "horas") => totais.reduce((t, x) => t + x[k], 0);
  const cab = "px-3 py-2 font-medium";
  return (
    <main className="mx-auto w-full min-w-0 max-w-5xl space-y-6 p-6 print:max-w-none print:p-0">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="flex-1 text-2xl font-semibold tracking-tight">Extrusoras de {fmtData(de)} a {fmtData(ate)}</h1>
        <Form method="get" className="flex items-center gap-2 print:hidden">
          <Input name="de" type="date" defaultValue={de} aria-label="De" className="h-8 w-40" />
          <Input name="ate" type="date" defaultValue={ate} aria-label="Até" className="h-8 w-40" />
          <Button type="submit" variant="outline" size="sm">Ver</Button>
          <Button type="button" variant="outline" size="sm" onClick={() => window.print()}>Imprimir</Button>
        </Form>
      </div>
      {cargas.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhum serviço neste período.</p>
      ) : (
        <>
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/50 text-right text-muted-foreground">
              <tr>
                <th className={`${cab} text-left`}>Extrusora</th><th className={cab}>Serviços</th>
                <th className={cab}>Terminado (kg)</th><th className={cab}>Na fila (kg)</th><th className={cab}>Horas previstas</th>
              </tr>
            </thead>
            <tbody className="divide-y text-right tabular-nums">
              {totais.map((t) => (
                <tr key={t.extrusoraId}>
                  <td className="px-3 py-2 text-left">Extrusora {t.extrusoraId}</td><td className="px-3">{t.servicos}</td>
                  <td className="px-3">{fmtQtd(t.kgFeitos)}</td><td className="px-3">{fmtQtd(t.kgNaFila)}</td><td className="px-3">{fmtDuracao(t.horas)}</td>
                </tr>
              ))}
              <tr className="font-semibold">
                <td className="px-3 py-2 text-left">Total</td><td className="px-3">{soma("servicos")}</td>
                <td className="px-3">{fmtQtd(soma("kgFeitos"))}</td><td className="px-3">{fmtQtd(soma("kgNaFila"))}</td><td className="px-3">{fmtDuracao(soma("horas"))}</td>
              </tr>
            </tbody>
          </table>
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/50 text-left text-muted-foreground">
              <tr>
                <th className={cab}>Extr.</th><th className={cab}>Guia</th><th className={cab}>Data</th><th className={cab}>Produto</th>
                <th className={`${cab} text-right`}>Kg</th><th className={cab}>Situação</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {cargas.map((c) => (
                <tr key={`${c.extrusoraId}-${c.guiaNumero}`}>
                  <td className="px-3 py-1.5">{c.extrusoraId}</td><td className="px-3 font-mono">{c.guiaNumero}</td>
                  <td className="px-3 tabular-nums">{fmtData(c.data ?? "")}</td><td className="px-3">{c.produto ?? "—"}</td>
                  <td className="px-3 text-right tabular-nums">{fmtQtd(c.kg)}</td><td className="px-3">{c.naFila ? "Na fila" : "Terminado"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </main>
  );
}
