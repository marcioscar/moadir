import React from "react";
import { data, Form, redirect, useNavigation, useSubmit } from "react-router";
import type { Route } from "./+types/h.$id.$maquina";
import { buscarDetalheEncomenda } from "~/db/consultas.server";
import { fecharComHoras, obterApontamento, registrarLeitura } from "~/db/horas.server";
import { autorDaLeitura } from "~/lib/qr.server";
import { fmtHora } from "~/lib/formato";
import { MAQUINAS } from "~/regras/horas.ts";
import { Aviso } from "~/components/aviso";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Registrar horas — Empac" }];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  await autorDaLeitura(request, Number(params.id), Number(params.maquina));
  const encomenda = await buscarDetalheEncomenda(Number(params.id) || 0);
  const maquina = MAQUINAS[Number(params.maquina)];
  if (!encomenda.id || !maquina) throw data("Código não reconhecido", { status: 404 });
  return { id: encomenda.id, produto: encomenda.produto, clienteNome: encomenda.clienteNome, maquina };
}

export async function action({ request, params }: Route.ActionArgs) {
  const [encomendaId, maquina] = [Number(params.id), Number(params.maquina)];
  const autor = await autorDaLeitura(request, encomendaId, maquina);
  const codigo = new URL(request.url).searchParams.get("c");
  const pronto = (id: number, leitura: string) =>
    redirect(`/h/ok/${id}?r=${leitura}${codigo ? `&c=${encodeURIComponent(codigo)}` : ""}`);
  const fd = await request.formData();
  if (fd.has("horas")) {
    const id = Number(fd.get("apontamentoId"));
    const a = await obterApontamento(id);
    // o código do QR vale só para a encomenda e a máquina dele
    if (a?.encomendaId !== encomendaId || a.produtoId !== maquina) throw data("Registro não encontrado", { status: 404 });
    const r = await fecharComHoras(id, Number(fd.get("horas")), autor);
    if (r.ok) throw pronto(id, "fim");
    return { erro: r.erro, conferir: !a.fim ? { id, inicio: a.inicio } : null };
  }
  const r = await registrarLeitura(encomendaId, maquina, autor);
  if (!r.ok) return { erro: r.erro, conferir: null };
  if (r.leitura === "conferir") {
    const a = await obterApontamento(r.apontamentoId!);
    return { erro: undefined, conferir: { id: a!.id, inicio: a!.inicio } };
  }
  // sai desta página: recarregar ou voltar a ela não pode contar como nova leitura
  throw pronto(r.apontamentoId!, r.leitura!);
}

export default function LeituraQr({ loaderData, actionData }: Route.ComponentProps) {
  const submit = useSubmit();
  const ocupado = useNavigation().state !== "idle";
  const enviado = React.useRef(false);

  // Abrir o link já registra. É um envio, e não a própria abertura, para que a prévia do
  // link feita pelo celular não conte como leitura.
  React.useEffect(() => {
    if (enviado.current) return;
    enviado.current = true;
    submit(null, { method: "post", replace: true });
  }, [submit]);

  const conferir = actionData?.conferir;
  return (
    <main className="mx-auto flex min-h-svh w-full max-w-md flex-col justify-center gap-6 p-6 text-center">
      <div>
        <p className="text-lg text-muted-foreground">{loaderData.maquina}</p>
        <h1 className="text-3xl font-semibold">Encomenda {loaderData.id}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {loaderData.clienteNome} — {loaderData.produto}
        </p>
      </div>
      <Aviso erro={actionData?.erro} />
      {conferir ? (
        <Form method="post" replace className="space-y-4 text-left">
          <p>
            O início foi registrado em <strong>{fmtHora(conferir.inicio)}</strong>, há mais de um dia. Parece que
            faltou ler o código no fim. Quantas horas a máquina trabalhou?
          </p>
          <input type="hidden" name="apontamentoId" value={conferir.id} />
          <Input name="horas" type="number" inputMode="decimal" min="0.01" step="0.01" required placeholder="Ex.: 8,5" aria-label="Horas trabalhadas" />
          <Button type="submit" size="lg" className="w-full" disabled={ocupado}>Registrar horas</Button>
        </Form>
      ) : (
        !actionData && (
          <Form method="post" replace>
            <p className="mb-4 text-lg">Registrando…</p>
            <noscript>
              <button type="submit">Registrar</button>
            </noscript>
          </Form>
        )
      )}
    </main>
  );
}
