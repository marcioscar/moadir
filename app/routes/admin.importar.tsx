import React from "react";
import { useRevalidator } from "react-router";
import { DownloadIcon } from "lucide-react";
import type { Route } from "./+types/admin.importar";
import { ultimasImportacoes, type RespostaImportacao } from "~/db/importacao.server";
import { requireAdmin } from "~/lib/auth.server";
import { Aviso } from "~/components/aviso";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "~/components/ui/card";

export const handle = { title: "Importar do Windows" };

export function meta({}: Route.MetaArgs) {
  return [{ title: "Importar do Windows — Empac" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  await requireAdmin(request);
  return { ultimas: await ultimasImportacoes() };
}

type Resultado = Extract<RespostaImportacao, { ok: true }>;
const TAMANHO = 700_000;
const NOMES: Record<string, string> = {
  unidades: "Unidades", parametros: "Contadores", fatores_semana: "Fatores da semana", grupos: "Grupos", fornecedores: "Fornecedores",
  clientes: "Clientes", produtos: "Produtos", produtos_imediatos: "Itens de uso imediato", produto_fornecedores: "Fornecedores dos produtos",
  encomendas: "Encomendas", guias: "Guias de serviço", guia_itens: "Materiais das guias", movimentos_estoque: "Movimentos de estoque",
  estoque_saldos_iniciais: "Saldos iniciais", consumos: "Consumos", pedidos_compra: "Pedidos de compra", pedido_compra_itens: "Itens de compra",
  prejuizos_semana: "Semanas de prejuízo", prejuizos_historico: "Prejuízos", extrusoras: "Extrusoras", extrusora_resinas: "Resinas das extrusoras",
  extrusora_cargas: "Filas das extrusoras",
};
const quando = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)} às ${s.slice(11, 16)}`;
const n = (v: number) => v.toLocaleString("pt-BR");

async function enviar(campos: Record<string, string | Blob>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(campos)) fd.append(k, v);
  const r = await fetch("/api/importar", { method: "POST", body: fd });
  if (!r.ok) throw new Error(`Falha no envio (${r.status}). Verifique a internet e tente de novo.`);
  return r.json();
}

export default function ImportarPage({ loaderData }: Route.ComponentProps) {
  const revalidar = useRevalidator();
  const [passo, setPasso] = React.useState("");
  const [erro, setErro] = React.useState("");
  const [envio, setEnvio] = React.useState<{ id: string; partes: number; nome: string } | null>(null);
  const [previa, setPrevia] = React.useState<Resultado | null>(null);
  const [preferir, setPreferir] = React.useState("site");

  async function executar(fn: () => Promise<void>) {
    setErro("");
    try {
      await fn();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Falha no envio.");
    }
    setPasso("");
  }

  const escolher = (arquivo: File) => executar(async () => {
    setPrevia(null);
    setEnvio(null);
    setPasso("Compactando...");
    const zip = await new Response(arquivo.stream().pipeThrough(new CompressionStream("gzip"))).blob();
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("")
      .replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
    const partes = Math.ceil(zip.size / TAMANHO);
    for (let i = 0; i < partes; i++) {
      setPasso(`Enviando ${Math.round((100 * i) / partes)}%...`);
      await enviar({ envio: id, indice: String(i), parte: zip.slice(i * TAMANHO, (i + 1) * TAMANHO) });
    }
    setPasso("Comparando com o que está no site...");
    const r: RespostaImportacao = await enviar({ envio: id, partes: String(partes), acao: "simular" });
    if (!r.ok) return setErro(r.erro);
    setEnvio({ id, partes, nome: arquivo.name });
    setPrevia(r);
  });

  const confirmar = () => executar(async () => {
    setPasso("Gravando...");
    const r: RespostaImportacao = await enviar({ envio: envio!.id, partes: String(envio!.partes), acao: "importar", preferir });
    if (!r.ok) return setErro(r.erro);
    setPrevia(r);
    setEnvio(null);
    revalidar.revalidate();
  });

  return (
    <main className="mx-auto w-full min-w-0 max-w-4xl space-y-6 p-6">
      <div className="flex items-center gap-3">
        <DownloadIcon className="size-6" />
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Importar do Windows</h1>
          <p className="text-sm text-muted-foreground">Traz para o site só o que mudou no sistema antigo. Nada do site é apagado.</p>
        </div>
      </div>
      <Aviso erro={erro} />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Arquivo de globais (.glb)</CardTitle>
          <CardDescription>
            No Visual Tech, exporte <strong>todas</strong> as globais do Diretório 2, com todos os registros. Depois escolha o arquivo aqui.
            Primeiro você vê o que vai mudar; só grava depois de confirmar.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <input
            type="file"
            accept=".glb"
            aria-label="Arquivo .glb"
            disabled={passo !== ""}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) escolher(f);
            }}
            className="block w-full text-sm file:mr-4 file:rounded-md file:border-0 file:bg-primary file:px-4 file:py-2 file:text-sm file:font-medium file:text-primary-foreground"
          />
          {passo && <p role="status" className="text-sm font-medium">{passo}</p>}
          {loaderData.ultimas[0]?.dadosDe && (
            <p className="text-xs text-muted-foreground">
              O site tem os dados do Windows até {quando(loaderData.ultimas[0].dadosDe)}.
            </p>
          )}
        </CardContent>
      </Card>

      {previa && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{previa.gravado ? "Importação concluída" : `O que vai mudar${envio ? ` com ${envio.nome}` : ""}`}</CardTitle>
            <CardDescription>Dados do Windows de {quando(previa.dadosDe)}.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5 text-sm">
            {previa.bloqueios.length > 0 && (
              <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-3">
                <p className="font-medium text-destructive">Não dá para importar: o mesmo número foi usado para coisas diferentes nos dois sistemas.</p>
                <ul className="mt-1 list-disc pl-5">{previa.bloqueios.slice(0, 30).map((b) => <li key={b}>{b}</li>)}</ul>
              </div>
            )}
            {previa.avisos.length > 0 && (
              <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-amber-900">
                <ul className="list-disc space-y-1 pl-5">{previa.avisos.slice(0, 30).map((a) => <li key={a}>{a}</li>)}</ul>
              </div>
            )}
            {previa.tabelas.length === 0 ? <p>Nada mudou desde a última importação.</p> : (
              <table className="w-full">
                <thead className="border-b text-muted-foreground">
                  <tr><th className="py-2 text-left font-medium">Dados</th><th className="text-right font-medium">Novos</th><th className="text-right font-medium">Atualizados</th></tr>
                </thead>
                <tbody className="divide-y">
                  {previa.tabelas.map((t) => (
                    <tr key={t.tabela}>
                      <td className="py-1.5">{NOMES[t.tabela] ?? t.tabela}</td>
                      <td className="text-right tabular-nums">{n(t.novas)}</td>
                      <td className="text-right tabular-nums">{n(t.alteradas)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {previa.conflitos.length > 0 && (
              <div className="space-y-2">
                <p className="font-medium">{n(previa.conflitos.length)} campo(s) mudaram nos dois sistemas</p>
                <div className="max-h-80 overflow-auto rounded-md border">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/50 text-left text-muted-foreground">
                      <tr><th className="p-2 font-medium">Onde</th><th className="p-2 font-medium">Campo</th><th className="p-2 font-medium">No site</th><th className="p-2 font-medium">No Windows</th></tr>
                    </thead>
                    <tbody className="divide-y">
                      {previa.conflitos.slice(0, 200).map((x) => (
                        <tr key={`${x.tabela}${x.chave}${x.campo}`}>
                          <td className="p-2">{NOMES[x.tabela] ?? x.tabela} {x.chave}</td><td className="p-2">{x.campo.replaceAll("_", " ")}</td>
                          <td className="p-2">{x.site}</td><td className="p-2">{x.windows}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!previa.gravado && (
                  <fieldset className="flex flex-wrap gap-5">
                    <legend className="mb-1">Nesses campos, fica o valor:</legend>
                    {[["site", "do site"], ["windows", "do Windows"]].map(([v, rotulo]) => (
                      <label key={v} className="flex items-center gap-2">
                        <input type="radio" name="preferir" checked={preferir === v} onChange={() => setPreferir(v)} /> {rotulo}
                      </label>
                    ))}
                  </fieldset>
                )}
              </div>
            )}
            {previa.rejeitados.length > 0 && (
              <details>
                <summary className="cursor-pointer">{n(previa.rejeitados.length)} registro(s) ilegíveis ficam de fora</summary>
                <ul className="mt-1 list-disc pl-5 text-xs">{previa.rejeitados.slice(0, 100).map((x) => <li key={x.chave + x.motivo}>{x.chave}: {x.motivo}</li>)}</ul>
              </details>
            )}
            {envio && !previa.gravado && previa.bloqueios.length === 0 && (
              <div className="flex justify-end"><Button type="button" onClick={confirmar} disabled={passo !== ""}>Importar agora</Button></div>
            )}
          </CardContent>
        </Card>
      )}
    </main>
  );
}
