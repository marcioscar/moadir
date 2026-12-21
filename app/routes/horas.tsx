import React from "react";
import { Form, useNavigation } from "react-router";
import { ClockIcon } from "lucide-react";
import type { Route } from "./+types/horas";
import { cancelarHoras, fecharComHoras, listarApontamentos } from "~/db/horas.server";
import { requireMinRole, requireUsuario } from "~/lib/auth.server";
import { fmtDuracao, fmtHora } from "~/lib/formato";
import { ROLE_LEVEL } from "~/lib/roles";
import { Aviso } from "~/components/aviso";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Input } from "~/components/ui/input";

export const handle = { title: "Horas de Máquina" };

export function meta({}: Route.MetaArgs) {
  return [{ title: "Horas de Máquina — Empac" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const usuario = await requireUsuario(request);
  return { ...(await listarApontamentos()), podeCorrigir: ROLE_LEVEL[usuario.role] >= ROLE_LEVEL.gerente };
}

export async function action({ request }: Route.ActionArgs) {
  const usuario = await requireMinRole(request, "gerente");
  const fd = await request.formData();
  const id = Number(fd.get("id"));
  if (fd.get("acao") === "cancelar") {
    const r = await cancelarHoras(id, usuario.email);
    return r.ok ? { ok: "Registro cancelado." } : { erro: r.erro };
  }
  const r = await fecharComHoras(id, Number(fd.get("horas")), usuario.email);
  return r.ok ? { ok: "Horas registradas." } : { erro: r.erro };
}

type Apontamento = Route.ComponentProps["loaderData"]["abertos"][number];

function Cancelar({ id }: { id: number }) {
  const [certeza, setCerteza] = React.useState(false);
  const ocupado = useNavigation().state !== "idle";
  if (!certeza)
    return (
      <Button type="button" variant="ghost" size="sm" onClick={() => setCerteza(true)}>Cancelar registro</Button>
    );
  return (
    <Form method="post" className="inline-flex gap-1">
      <input type="hidden" name="acao" value="cancelar" />
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="destructive" size="sm" disabled={ocupado}>Confirmar</Button>
      <Button type="button" variant="ghost" size="sm" onClick={() => setCerteza(false)}>Não</Button>
    </Form>
  );
}

const Encomenda = ({ a }: { a: Apontamento }) => (
  <>
    <span className="font-mono text-muted-foreground">{a.encomendaId}</span> {a.produto}
    <span className="block text-xs text-muted-foreground">{a.clienteNome}</span>
  </>
);

export default function HorasPage({ loaderData, actionData }: Route.ComponentProps) {
  const { abertos, fechados, podeCorrigir } = loaderData;
  const ocupado = useNavigation().state !== "idle";
  return (
    <main className="mx-auto w-full min-w-0 max-w-5xl space-y-6 p-6">
      <div className="flex items-center gap-3">
        <ClockIcon className="size-6" />
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Horas de Máquina</h1>
          <p className="text-sm text-muted-foreground">
            Registradas pela leitura do QR da guia de serviço: a primeira marca o início, a segunda o fim.
          </p>
        </div>
      </div>
      <Aviso {...actionData} />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Rodando agora ({abertos.length})</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <tbody className="divide-y">
              {abertos.length === 0 && (
                <tr><td className="px-4 py-6 text-center text-muted-foreground">Nenhuma máquina registrada agora.</td></tr>
              )}
              {abertos.map((a) => (
                <tr key={a.id}>
                  <td className="px-4 py-2 font-medium">{a.maquina}</td>
                  <td className="px-4 py-2"><Encomenda a={a} /></td>
                  <td className="px-4 py-2 tabular-nums">
                    desde {fmtHora(a.inicio)}
                    <span className="block text-xs text-muted-foreground">{a.autorInicio}</span>
                  </td>
                  {podeCorrigir && (
                    <td className="px-4 py-2 text-right">
                      <Form method="post" className="inline-flex gap-1">
                        <input type="hidden" name="id" value={a.id} />
                        <Input name="horas" type="number" min="0.01" step="0.01" required placeholder="Horas" aria-label="Horas trabalhadas" className="h-8 w-24" />
                        <Button type="submit" variant="outline" size="sm" disabled={ocupado}>Encerrar</Button>
                      </Form>
                      <Cancelar id={a.id} />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Últimos registros</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="border-y bg-muted/50 text-muted-foreground">
              <tr>
                <th className="px-4 py-2 text-left font-medium">Máquina</th>
                <th className="px-4 py-2 text-left font-medium">Encomenda</th>
                <th className="px-4 py-2 text-left font-medium">Período</th>
                <th className="px-4 py-2 text-right font-medium">Tempo</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {fechados.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-6 text-center text-muted-foreground">Nenhum registro ainda.</td></tr>
              )}
              {fechados.map((a) => (
                <tr key={a.id} className={a.cancelado ? "text-muted-foreground line-through" : undefined}>
                  <td className="px-4 py-2 font-medium">{a.maquina}</td>
                  <td className="px-4 py-2"><Encomenda a={a} /></td>
                  <td className="px-4 py-2 tabular-nums">
                    {fmtHora(a.inicio)} até {fmtHora(a.fim!)}
                    <span className="block text-xs text-muted-foreground">
                      {a.autorInicio}{a.autorFim && a.autorFim !== a.autorInicio && ` → ${a.autorFim}`}
                    </span>
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">{a.horas ? fmtDuracao(a.horas) : "—"}</td>
                  <td className="px-4 py-2 text-right">{podeCorrigir && !a.cancelado && <Cancelar id={a.id} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </main>
  );
}
