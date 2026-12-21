import { data } from "react-router";
import { CircleCheckIcon, ClockIcon, PlayIcon } from "lucide-react";
import type { Route } from "./+types/h.ok.$id";
import { obterApontamento } from "~/db/horas.server";
import { autorDaLeitura } from "~/lib/qr.server";
import { fmtDuracao, fmtHora } from "~/lib/formato";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Horas registradas — Empac" }];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const apontamento = await obterApontamento(Number(params.id) || 0);
  if (!apontamento) throw data("Registro não encontrado", { status: 404 });
  await autorDaLeitura(request, apontamento.encomendaId, apontamento.produtoId);
  return { apontamento, repetida: new URL(request.url).searchParams.get("r") === "repetida" };
}

export default function HorasRegistradas({ loaderData }: Route.ComponentProps) {
  const { apontamento: a, repetida } = loaderData;
  const Icone = repetida ? ClockIcon : a.fim ? CircleCheckIcon : PlayIcon;
  const titulo = repetida ? "Já estava registrado" : a.fim ? "Fim registrado" : "Início registrado";
  return (
    <main
      className={`flex min-h-svh flex-col items-center justify-center gap-4 p-6 text-center text-white ${
        repetida ? "bg-slate-600" : a.fim ? "bg-blue-800" : "bg-emerald-700"
      }`}
    >
      <Icone className="size-20" />
      <h1 className="text-4xl font-bold">{titulo}</h1>
      <p className="text-2xl">{a.maquina}</p>
      <p className="text-5xl font-bold tabular-nums">{a.fim && a.horas ? fmtDuracao(a.horas) : fmtHora(a.inicio)}</p>
      {a.fim && (
        <p className="text-lg tabular-nums">
          {fmtHora(a.inicio)} até {fmtHora(a.fim)}
        </p>
      )}
      <p className="text-lg">
        Encomenda {a.encomendaId}
        <br />
        {a.produto}
      </p>
      <p className="opacity-90">
        {a.fim ? "Pode fechar esta página." : "Quando terminar, leia o mesmo código de novo."}
      </p>
    </main>
  );
}
