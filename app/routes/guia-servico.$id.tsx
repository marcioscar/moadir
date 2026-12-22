import React from "react";
import { Form, Link, redirect, useFetcher, useNavigation } from "react-router";
import { ClipboardList, Loader2, Pencil, Printer } from "lucide-react";
import type { Route } from "./+types/guia-servico.$id";
import { requireUsuario } from "~/lib/auth.server";
import { enderecosDoQr } from "~/lib/qr.server";
import { MAQUINAS } from "~/regras/horas.ts";
import { buscarGuiaServico } from "~/db/consultas.server";
import { salvarGuiaServico } from "~/db/gravacoes.server";
import type { ComposicaoItem, Produto } from "~/lib/api";
import {
  MATERIAIS,
  TIPOS_POR_MATERIAL,
  parseDimensoes,
  parseProduto,
  soldaPorTipo,
} from "~/lib/produto";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Checkbox } from "~/components/ui/checkbox";
import { Card, CardContent } from "~/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { QrHoras } from "~/components/qr-horas";
import { ProdutoPicker } from "~/components/produto-picker";
import { BLENDAS } from "~/lib/blendas";
import { sugerirBobinas60cm } from "~/lib/bobinas";
import { cn } from "~/lib/utils";

export const handle = { title: "Guia de Serviço" };

export function meta({ params }: Route.MetaArgs) {
  return [{ title: `Guia de Serviço — Encomenda ${params.id} — Empac` }];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  await requireUsuario(request);
  const id = Number(params.id);
  if (!id) throw new Response("ID inválido", { status: 400 });
  return { ...(await buscarGuiaServico(id)), enderecosQr: enderecosDoQr(id, Object.keys(MAQUINAS).map(Number)) };
}

export async function action({ request, params }: Route.ActionArgs) {
  const usuario = await requireUsuario(request);
  const id = Number(params.id);
  if (!id) throw new Response("ID inválido", { status: 400 });

  const fd = await request.formData();
  const get = (k: string) => String(fd.get(k) ?? "");
  const getNum = (k: string) => Number(fd.get(k) ?? 0);

  const modoPeso = get("modoPeso") === "manual" ? "manual" : "pct";

  const resultado = await salvarGuiaServico({
    id,
    dpe: get("dpe"),
    pigId: getNum("pigId"),
    pigPct: getNum("pigPct"),
    poliId: getNum("poliId"),
    poliPct: getNum("poliPct"),
    mistId: getNum("mistId"),
    sanfonaTipo: get("sanfonaTipo") as "L" | "F" | "N",
    sanfonaMm: getNum("sanfonaMm"),
    larguraDupla: get("larguraDupla") === "1",
    cintados: getNum("cintados"),
    modoPeso,
    poliPesoKg: getNum("poliPesoKg"),
    mistPesoKg: getNum("mistPesoKg"),
    pigPesoKg: getNum("pigPesoKg"),
    refile: get("refile") as "" | "C" | "1" | "2",
    tratamento: get("tratamento") as "" | "F" | "FV",
  }, usuario.email);

  if (resultado.erro) {
    return { erro: resultado.erro };
  }

  return redirect(`/guia-servico/${id}`);
}

const kg = (v: number) =>
  v.toLocaleString("pt-BR", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const metros = (v: number) => v.toLocaleString("pt-BR");
const cm = (v: number) =>
  v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const esp = (v: number) =>
  v.toLocaleString("pt-BR", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const viaLabel = (via: number) =>
  via > 1 ? `${via}ª Via (Extra)` : "1ª Via";

function fmtData(iso: string) {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

function CabecalhoImpresso({
  titulo,
  via,
}: {
  titulo: string;
  via: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b pb-4">
      <div className="flex items-center gap-3">
        <img
          src="/LogoEmpac1.png"
          alt="Empac Agroindustrial de Plásticos"
          className="h-9 w-auto object-contain"
        />
        <div>
          <p className="text-sm font-semibold leading-tight">
            Empac Agroindustrial de Plásticos Ltda
          </p>
          <p className="text-xs text-muted-foreground">{titulo}</p>
        </div>
      </div>
      <Badge variant="outline" className="print:border-black print:text-black">
        {via}
      </Badge>
    </div>
  );
}

function Campo({
  label,
  value,
  className,
}: {
  label: string;
  value: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0 [overflow-wrap:anywhere]", className)}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-sm font-medium">{value}</p>
    </div>
  );
}

function CabecalhoDados({
  encomenda,
  encomendaId,
}: {
  encomenda: Route.ComponentProps["loaderData"]["encomenda"];
  encomendaId: number;
}) {
  return (
    <div className="grid flex-1 grid-cols-2 gap-4 sm:grid-cols-4">
      <Campo label="Data do Pedido" value={fmtData(encomenda.dataPedido)} />
      <Campo label="Encomenda de" value={encomenda.clienteNome} />
      <Campo label="Código Cliente" value={encomenda.clienteId} />
      <Campo
        label="Guia"
        value={`#${String(encomendaId).padStart(5, "0")}`}
      />
      <Campo
        label="Quantidade"
        value={`${encomenda.qtdPedida.toLocaleString("pt-BR")} ${encomenda.unidade}`}
        className="col-span-2"
      />
      <Campo
        label="Produto"
        value={encomenda.produto}
        className="col-span-2 font-mono"
      />
    </div>
  );
}

export default function GuiaServicoPage({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const nav = useNavigation();
  const salvando = nav.state === "submitting";
  const erro = (actionData as { erro?: string } | undefined)?.erro;

  const { encomendaId, existeGuia, encomenda, guia, enderecosQr } = loaderData;
  const [modo, setModo] = React.useState<"editar" | "visualizar">(
    existeGuia ? "visualizar" : "editar",
  );

  // Após gravar com sucesso, volta para o modo de visualização/impressão.
  // (nav.state passa por "submitting" -> "loading" -> "idle" durante o
  // redirect da action; por isso guardamos se já vimos "submitting".)
  const submeteuRef = React.useRef(false);
  React.useEffect(() => {
    if (nav.state === "submitting") submeteuRef.current = true;
    if (nav.state === "idle" && submeteuRef.current) {
      submeteuRef.current = false;
      if (!erro) setModo("visualizar");
    }
  }, [nav.state, erro]);

  const parsed = parseProduto(encomenda.produto);
  const dim = parsed ? parseDimensoes(parsed.dimensoes) : null;
  const tipoNome =
    (parsed &&
      TIPOS_POR_MATERIAL[parsed.material]?.find((t) => t.value === parsed.tipo)
        ?.label) ??
    "—";
  const materialNome =
    MATERIAIS.find((m) => m.value === parsed?.material)?.label ?? "—";
  const solda = parsed ? soldaPorTipo(parsed.tipo) : "SF";
  const pigmentado = parsed?.cor === "P";

  // Reconstrói os percentuais a partir dos pesos gravados (para reedição).
  const pesoTotal =
    (guia?.composicao.polietileno?.pesoKg ?? 0) +
    (guia?.composicao.mistura?.pesoKg ?? 0) +
    (guia?.composicao.pigmento?.pesoKg ?? 0);
  const pctDe = (item: ComposicaoItem) =>
    item && pesoTotal > 0 ? Math.round((item.pesoKg / pesoTotal) * 100) : 0;

  const [pigId, setPigId] = React.useState(
    guia?.composicao.pigmento?.produtoId ?? 0,
  );
  const [pigNome, setPigNome] = React.useState(
    guia?.composicao.pigmento?.produtoNome ?? "",
  );
  const [pigPct, setPigPct] = React.useState(
    String(pctDe(guia?.composicao.pigmento ?? null) || ""),
  );
  const [poliId, setPoliId] = React.useState(
    guia?.composicao.polietileno?.produtoId ?? 0,
  );
  const [poliNome, setPoliNome] = React.useState(
    guia?.composicao.polietileno?.produtoNome ?? "",
  );
  const [poliPct, setPoliPct] = React.useState(
    String(pctDe(guia?.composicao.polietileno ?? null) || ""),
  );
  const [mistId, setMistId] = React.useState(
    guia?.composicao.mistura?.produtoId ?? 0,
  );
  const [mistNome, setMistNome] = React.useState(
    guia?.composicao.mistura?.produtoNome ?? "",
  );
  const [sanfonaTipo, setSanfonaTipo] = React.useState<"L" | "F" | "N">(
    guia?.sanfona.tipo ?? "N",
  );
  const [sanfonaMm, setSanfonaMm] = React.useState(
    String(guia?.sanfona.mm || ""),
  );
  const [larguraDupla, setLarguraDupla] = React.useState(
    guia?.larguraDupla ?? false,
  );
  const [cintados, setCintados] = React.useState(String(guia?.cintados ?? ""));
  const [dpe, setDpe] = React.useState(guia?.dataPrevisaoEntrega ?? "");
  const [refile, setRefile] = React.useState<"" | "C" | "1" | "2">(
    guia?.refile ?? "",
  );
  const [tratamento, setTratamento] = React.useState<"" | "F" | "FV">(
    guia?.tratamento ?? "",
  );

  const [blendaId, setBlendaId] = React.useState(0);
  const blenda = BLENDAS.find((b) => b.id === blendaId);
  const poliEstoqueFetcher = useFetcher<Produto | { erro: string }>();
  const mistEstoqueFetcher = useFetcher<Produto | { erro: string }>();

  function aplicarBlenda(id: number) {
    setBlendaId(id);
    const b = BLENDAS.find((x) => x.id === id);
    if (!b) return;
    const [comp1, comp2] = b.componentes;
    setPoliPct(String(comp1.pctSugerido));
    setPoliId(comp1.produtoId);
    setPoliNome(comp1.produtoNome);
    setMistId(comp2.produtoId);
    setMistNome(comp2.produtoNome);
    poliEstoqueFetcher.load(`/api/produto?id=${comp1.produtoId}`);
    mistEstoqueFetcher.load(`/api/produto?id=${comp2.produtoId}`);
  }

  const poliDisponivel =
    poliEstoqueFetcher.data && !("erro" in poliEstoqueFetcher.data)
      ? poliEstoqueFetcher.data.disponivel
      : null;
  const mistDisponivel =
    mistEstoqueFetcher.data && !("erro" in mistEstoqueFetcher.data)
      ? mistEstoqueFetcher.data.disponivel
      : null;

  const [pesoManual, setPesoManual] = React.useState(false);
  const [poliPesoKg, setPoliPesoKg] = React.useState(
    String(guia?.composicao.polietileno?.pesoKg ?? ""),
  );
  const [mistPesoKg, setMistPesoKg] = React.useState(
    String(guia?.composicao.mistura?.pesoKg ?? ""),
  );
  const [pigPesoKg, setPigPesoKg] = React.useState(
    String(guia?.composicao.pigmento?.pesoKg ?? ""),
  );

  const mistPct = Math.max(
    0,
    100 - (Number(poliPct) || 0) - (pigmentado ? Number(pigPct) || 0 : 0),
  );

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-6 print:max-w-none print:space-y-4 print:p-0">
      <div className="flex items-center justify-between print:hidden">
        <div className="flex items-center gap-3">
          <ClipboardList className="size-6" />
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              Guia de Serviço{" "}
              <span className="font-mono text-muted-foreground">
                #{String(encomendaId).padStart(4, "0")}
              </span>
            </h1>
            <p className="text-sm text-muted-foreground">
              {encomenda.clienteNome} — {encomenda.produto}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="sm">
            <Link to="/fila">Voltar</Link>
          </Button>
          {existeGuia && (
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                setModo(modo === "editar" ? "visualizar" : "editar")
              }
            >
              {modo === "editar" ? (
                "Visualizar guia"
              ) : (
                <>
                  <Pencil className="size-3.5" />
                  Editar
                </>
              )}
            </Button>
          )}
          {modo === "visualizar" && (
            <Button variant="outline" size="sm" onClick={() => window.print()}>
              <Printer className="size-3.5" />
              Imprimir
            </Button>
          )}
        </div>
      </div>

      {modo === "editar" ? (
        <Form method="post" className="space-y-6 print:hidden">
          <input type="hidden" name="pigId" value={pigId} />
          <input type="hidden" name="poliId" value={poliId} />
          <input type="hidden" name="mistId" value={mistId} />

          {erro && (
            <div className="rounded-md border border-destructive/50 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              {erro}
            </div>
          )}

          <Card>
            <CardContent className="pt-6">
              <p className="mb-4 text-sm font-medium text-muted-foreground">
                Dados da Encomenda
              </p>
              <div className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
                <div>
                  <p className="text-xs text-muted-foreground">Tipo</p>
                  <p className="font-medium">{tipoNome}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Material</p>
                  <p className="font-medium">{materialNome}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Dimensões</p>
                  <p className="font-mono font-medium">
                    {dim
                      ? `${cm(dim.larCm)} x ${cm(dim.comCm)} x ${esp(dim.espCm)}`
                      : "—"}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Quantidade</p>
                  <p className="font-medium">
                    {encomenda.qtdPedida.toLocaleString("pt-BR")}{" "}
                    {encomenda.unidade}
                  </p>
                </div>
              </div>

              <div className="mt-4">
                <Label htmlFor="dpe">
                  Previsão de Entrega <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="dpe"
                  name="dpe"
                  type="date"
                  required
                  value={dpe}
                  onChange={(e) => setDpe(e.target.value)}
                  className="mt-1 max-w-xs"
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6">
              <div className="mb-4 flex items-center justify-between">
                <p className="text-sm font-medium text-muted-foreground">
                  Composição / Matéria-Prima
                </p>
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="h-auto p-0 text-xs"
                  onClick={() => setPesoManual((v) => !v)}
                >
                  {pesoManual
                    ? "Calcular pesos por percentual"
                    : "Inserir pesos manualmente"}
                </Button>
              </div>

              <input type="hidden" name="modoPeso" value={pesoManual ? "manual" : "pct"} />

              {!pesoManual && (
                <div className="mb-4">
                  <Label htmlFor="blenda">Receita de blenda (sugestão de %, opcional)</Label>
                  <Select
                    value={String(blendaId)}
                    onValueChange={(v) => aplicarBlenda(Number(v))}
                  >
                    <SelectTrigger id="blenda" className="mt-1 w-full">
                      <SelectValue placeholder="Nenhuma — percentual manual" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="0">Nenhuma — percentual manual</SelectItem>
                      {BLENDAS.map((b) => (
                        <SelectItem key={b.id} value={String(b.id)}>
                          {b.nome}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {blenda && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Referência: {blenda.componentes[0].material}{" "}
                      {blenda.componentes[0].faixaTexto} · {blenda.componentes[1].material}{" "}
                      {blenda.componentes[1].faixaTexto}
                      {blenda.obs && <> — {blenda.obs}</>}. Preenche produto e
                      percentual como sugestão — troque livremente se não
                      tiver estoque disponível.
                    </p>
                  )}
                </div>
              )}

              <div className="space-y-4">
                {pigmentado && (
                  <div>
                    <Label>Pigmento / Cor</Label>
                    <div className="mt-1 flex items-center gap-3">
                      <div className="flex-1">
                        <ProdutoPicker
                          produtoId={pigId}
                          produtoNome={pigNome}
                          onChange={(id, nome) => {
                            setPigId(id);
                            setPigNome(nome);
                          }}
                        />
                      </div>
                      {pesoManual ? (
                        <Input
                          type="number"
                          min={0}
                          step="0.001"
                          value={pigPesoKg}
                          onChange={(e) => setPigPesoKg(e.target.value)}
                          className="w-28"
                          placeholder="kg"
                        />
                      ) : (
                        <Input
                          type="number"
                          min={0}
                          max={100}
                          value={pigPct}
                          onChange={(e) => setPigPct(e.target.value)}
                          className="w-24"
                          placeholder="%"
                        />
                      )}
                    </div>
                  </div>
                )}

                <div>
                  <Label>
                    Polietileno Base <span className="text-destructive">*</span>
                  </Label>
                  <div className="mt-1 flex items-center gap-3">
                    <div className="flex-1">
                      <ProdutoPicker
                        produtoId={poliId}
                        produtoNome={poliNome}
                        onChange={(id, nome) => {
                          setPoliId(id);
                          setPoliNome(nome);
                        }}
                      />
                    </div>
                    {pesoManual ? (
                      <Input
                        type="number"
                        min={0}
                        step="0.001"
                        value={poliPesoKg}
                        onChange={(e) => setPoliPesoKg(e.target.value)}
                        className="w-28"
                        placeholder="kg"
                      />
                    ) : (
                      <Input
                        type="number"
                        min={0}
                        max={100}
                        value={poliPct}
                        onChange={(e) => setPoliPct(e.target.value)}
                        className="w-24"
                        placeholder="%"
                      />
                    )}
                  </div>
                  {blenda && !pesoManual && (
                    <p className="mt-1 text-xs">
                      <span className="text-muted-foreground">
                        Sugestão: {blenda.componentes[0].material}
                      </span>
                      {poliDisponivel !== null && (
                        <span
                          className={
                            poliDisponivel <= 0
                              ? "font-medium text-destructive"
                              : "text-muted-foreground"
                          }
                        >
                          {" "}
                          — disponível:{" "}
                          {poliDisponivel.toLocaleString("pt-BR", {
                            minimumFractionDigits: 3,
                          })}{" "}
                          kg
                          {poliDisponivel <= 0 && " (sem estoque, troque o material)"}
                        </span>
                      )}
                    </p>
                  )}
                </div>

                <div>
                  <Label>
                    Mistura <span className="text-destructive">*</span>
                  </Label>
                  <div className="mt-1 flex items-center gap-3">
                    <div className="flex-1">
                      <ProdutoPicker
                        produtoId={mistId}
                        produtoNome={mistNome}
                        onChange={(id, nome) => {
                          setMistId(id);
                          setMistNome(nome);
                        }}
                      />
                    </div>
                    {pesoManual ? (
                      <Input
                        type="number"
                        min={0}
                        step="0.001"
                        value={mistPesoKg}
                        onChange={(e) => setMistPesoKg(e.target.value)}
                        className="w-28"
                        placeholder="kg"
                      />
                    ) : (
                      <div className="flex w-24 items-center justify-center rounded-md border bg-muted px-2 py-1.5 text-sm tabular-nums">
                        {mistPct}%
                      </div>
                    )}
                    <input type="hidden" name="poliPct" value={poliPct || 0} />
                    <input
                      type="hidden"
                      name="pigPct"
                      value={pigmentado ? pigPct || 0 : 0}
                    />
                    <input type="hidden" name="poliPesoKg" value={poliPesoKg || 0} />
                    <input type="hidden" name="mistPesoKg" value={mistPesoKg || 0} />
                    <input
                      type="hidden"
                      name="pigPesoKg"
                      value={pigmentado ? pigPesoKg || 0 : 0}
                    />
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {pesoManual
                      ? "Peso informado diretamente em kg, sem cálculo por percentual."
                      : "Mistura calculada automaticamente: 100% − Polietileno − Pigmento."}
                  </p>
                  {blenda && !pesoManual && (
                    <p className="mt-1 text-xs">
                      <span className="text-muted-foreground">
                        Sugestão: {blenda.componentes[1].material}
                      </span>
                      {mistDisponivel !== null && (
                        <span
                          className={
                            mistDisponivel <= 0
                              ? "font-medium text-destructive"
                              : "text-muted-foreground"
                          }
                        >
                          {" "}
                          — disponível:{" "}
                          {mistDisponivel.toLocaleString("pt-BR", {
                            minimumFractionDigits: 3,
                          })}{" "}
                          kg
                          {mistDisponivel <= 0 && " (sem estoque, troque o material)"}
                        </span>
                      )}
                    </p>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6">
              <p className="mb-4 text-sm font-medium text-muted-foreground">
                Sanfona, Extrusão e Acabamento
              </p>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <Label htmlFor="sanfonaTipo">Sanfona</Label>
                  <Select
                    name="sanfonaTipo"
                    value={sanfonaTipo}
                    onValueChange={(v) => setSanfonaTipo(v as "L" | "F" | "N")}
                  >
                    <SelectTrigger id="sanfonaTipo" className="mt-1 w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="N">Nenhuma</SelectItem>
                      <SelectItem value="L">Lateral</SelectItem>
                      <SelectItem value="F">Fundo</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {sanfonaTipo !== "N" && (
                  <div>
                    <Label htmlFor="sanfonaMm">Sanfona (mm)</Label>
                    <Input
                      id="sanfonaMm"
                      name="sanfonaMm"
                      type="number"
                      min={0}
                      value={sanfonaMm}
                      onChange={(e) => setSanfonaMm(e.target.value)}
                      className="mt-1"
                    />
                  </div>
                )}

                <div>
                  <Label htmlFor="cintados">
                    Cintados <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="cintados"
                    name="cintados"
                    type="number"
                    min={0}
                    required
                    value={cintados}
                    onChange={(e) => setCintados(e.target.value)}
                    className="mt-1"
                  />
                </div>

                <div>
                  <Label htmlFor="refile">Refile</Label>
                  <Select
                    value={refile || "none"}
                    onValueChange={(v) =>
                      setRefile(v === "none" ? "" : (v as "C" | "1" | "2"))
                    }
                  >
                    <SelectTrigger id="refile" className="mt-1 w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Nenhum</SelectItem>
                      <SelectItem value="C">Refilar no Centro</SelectItem>
                      <SelectItem value="1">Refilar de um Lado</SelectItem>
                      <SelectItem value="2">Refilar nos dois Lados</SelectItem>
                    </SelectContent>
                  </Select>
                  <input type="hidden" name="refile" value={refile} />
                </div>

                <div>
                  <Label htmlFor="tratamento">Tratamento RF</Label>
                  <Select
                    value={tratamento || "none"}
                    onValueChange={(v) =>
                      setTratamento(v === "none" ? "" : (v as "F" | "FV"))
                    }
                  >
                    <SelectTrigger id="tratamento" className="mt-1 w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Nenhum</SelectItem>
                      <SelectItem value="F">Frente</SelectItem>
                      <SelectItem value="FV">Frente e Verso</SelectItem>
                    </SelectContent>
                  </Select>
                  <input type="hidden" name="tratamento" value={tratamento} />
                </div>

                {solda === "SL" && (
                  <div className="flex items-center gap-2 pt-6">
                    <Checkbox
                      id="larguraDupla"
                      checked={larguraDupla}
                      onCheckedChange={(v) => setLarguraDupla(v === true)}
                    />
                    <input
                      type="hidden"
                      name="larguraDupla"
                      value={larguraDupla ? "1" : "0"}
                    />
                    <Label htmlFor="larguraDupla" className="font-normal">
                      Extrusar em largura dupla?
                    </Label>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          <div className="flex items-center justify-end gap-3">
            <Button asChild variant="outline">
              <Link to="/fila">Cancelar</Link>
            </Button>
            <Button type="submit" disabled={salvando}>
              {salvando && <Loader2 className="mr-2 size-4 animate-spin" />}
              Gravar Guia de Serviço
            </Button>
          </div>
        </Form>
      ) : (
        guia && (
          <div className="space-y-8 print:space-y-0">
            <style>{"@page { size: A4 portrait; margin: 10mm; }"}</style>
            <GuiaUniex
              encomendaId={encomendaId}
              encomenda={encomenda}
              guia={guia}
              enderecosQr={enderecosQr}
              tipoNome={tipoNome}
              materialNome={materialNome}
              dim={dim}
            />
            {/* filme tratado também vai para a impressão */}
            {(coresDoProduto(encomenda.produto) || guia.tratamento) && (
              <GuiaImpressao encomendaId={encomendaId} encomenda={encomenda} guia={guia} enderecosQr={enderecosQr} />
            )}
            <GuiaUnicort
              encomendaId={encomendaId}
              encomenda={encomenda}
              guia={guia}
              enderecosQr={enderecosQr}
              tipoNome={tipoNome}
              materialNome={materialNome}
              solda={solda}
              pigmentado={pigmentado}
            />
            <GuiaUnipac
              encomendaId={encomendaId}
              encomenda={encomenda}
              guia={guia}
              enderecosQr={enderecosQr}
              tipoNome={tipoNome}
            />
            <RequisicaoUnimat
              encomendaId={encomendaId}
              encomenda={encomenda}
              guia={guia}
              enderecosQr={enderecosQr}
            />
          </div>
        )
      )}
    </main>
  );
}

type SecaoProps = {
  encomendaId: number;
  encomenda: Route.ComponentProps["loaderData"]["encomenda"];
  guia: NonNullable<Route.ComponentProps["loaderData"]["guia"]>;
  enderecosQr: Record<number, string>;
};

/** Uma etapa por folha. Nada de flex em volta: o Safari não quebra página dentro dele. */
function Folha({ children }: { children: React.ReactNode }) {
  return (
    <Card className="print:block print:break-inside-avoid print:overflow-visible print:rounded-none print:p-0 print:ring-0 print:not-last:break-after-page">
      <CardContent className="space-y-5 pt-6 print:space-y-4 print:p-0">{children}</CardContent>
    </Card>
  );
}

function GuiaUniex({
  encomendaId,
  encomenda,
  guia,
  enderecosQr,
  tipoNome,
  materialNome,
  dim,
}: SecaoProps & {
  tipoNome: string;
  materialNome: string;
  dim: { larCm: number; comCm: number; espCm: number } | null;
}) {
  const composicaoItens = [
    guia.composicao.polietileno,
    guia.composicao.mistura,
    guia.composicao.pigmento,
  ].filter((i): i is NonNullable<typeof i> => i !== null);
  const pesoTotal = composicaoItens.reduce((s, i) => s + i.pesoKg, 0);
  const bobinas = dim
    ? sugerirBobinas60cm(dim.espCm, guia.metrosExtrudar)
    : null;

  return (
    <Folha>
        <CabecalhoImpresso
          titulo="Guia de Serviço UNIEX — Extrusão"
          via={viaLabel(guia.via)}
        />
        <div className="flex items-start justify-between gap-4">
          <CabecalhoDados encomenda={encomenda} encomendaId={encomendaId} />
          <QrHoras enderecos={enderecosQr} maquina={1} />
        </div>

        <div>
          <p className="mb-2 text-xs font-medium text-muted-foreground">
            Extrusora de {materialNome} — {tipoNome}
          </p>
          <table className="w-full text-sm">
            <tbody className="divide-y">
              {composicaoItens.map((item) => (
                <tr key={item.produtoId}>
                  <td className="py-1.5">
                    P{item.produtoId} - {item.produtoNome}
                  </td>
                  <td className="py-1.5 text-right font-medium tabular-nums">
                    {kg(item.pesoKg)} kg
                  </td>
                </tr>
              ))}
              <tr className="border-t font-semibold">
                <td className="py-1.5">Peso total</td>
                <td className="py-1.5 text-right tabular-nums">
                  {kg(pesoTotal)} kg
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-2 gap-4 rounded-lg bg-muted/50 p-4 sm:grid-cols-4">
          <Campo label="Produzir" value={`${metros(guia.metrosExtrudar)} m`} />
          <Campo
            label="Largura de extrusão"
            value={`${cm(guia.larguraExtrusaoCm)} cm`}
          />
          <Campo
            label="Espessura"
            value={dim ? `${esp(dim.espCm)} cm` : "—"}
          />
          <Campo
            label="Peso por metro (confira)"
            value={`${guia.pesoMetroGramas} g`}
          />
        </div>

        <p className="text-sm text-muted-foreground">
          {guia.sanfona.tipo === "N"
            ? "Sem sanfona na extrusão."
            : `Sanfona ${guia.sanfona.tipo === "L" ? "lateral" : "de fundo"}: ${guia.sanfona.mm} mm.`}
        </p>

        {bobinas && (
          <p className="text-sm text-muted-foreground">
            Bobinas (Ø 60 cm): dividir em{" "}
            <span className="font-medium text-foreground">
              {bobinas.qtdBobinas} bobina{bobinas.qtdBobinas > 1 ? "s" : ""}
            </span>{" "}
            de ≈ {metros(bobinas.metrosPorBobina)} m cada
            {bobinas.aproximado && ` (espessura de referência: ${esp(bobinas.espRef)} cm)`}
            .
          </p>
        )}

        <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm sm:grid-cols-4">
          <ChecklistItem
            marcado={guia.refile === "C"}
            texto="Refilar no Centro"
          />
          <ChecklistItem
            marcado={guia.refile === "1"}
            texto="Refilar de um Lado"
          />
          <ChecklistItem
            marcado={guia.refile === "2"}
            texto="Refilar nos dois Lados"
          />
          <span />
          <ChecklistItem
            marcado={guia.tratamento === "F"}
            texto="Tratamento RF → Frente"
          />
          <ChecklistItem
            marcado={guia.tratamento === "FV"}
            texto="Tratamento RF → Frente e Verso"
          />
        </div>

        <div className="grid grid-cols-2 gap-4 text-sm">
          <p>
            <span className="text-muted-foreground">Máquina:</span>{" "}
            <span className="inline-block w-32 border-b border-dotted">
              &nbsp;
            </span>
          </p>
          <p>
            <span className="text-muted-foreground">Operador:</span>{" "}
            <span className="inline-block w-40 border-b border-dotted">
              &nbsp;
            </span>
          </p>
        </div>
    </Folha>
  );
}

function ChecklistItem({ marcado, texto }: { marcado: boolean; texto: string }) {
  return (
    <span
      className={cn(
        "flex items-center gap-1.5 rounded",
        marcado
          ? "border border-foreground px-1.5 py-0.5 font-semibold"
          : "text-muted-foreground",
      )}
    >
      <span aria-hidden className={marcado ? "text-base" : ""}>
        {marcado ? "☑" : "☐"}
      </span>
      {texto}
    </span>
  );
}

/** Cores do código do produto: "SLBNI4+4 ..." são 4 na frente e 4 no verso. */
const coresDoProduto = (produto: string) => /^[A-Z]+I(\d+)(?:\+(\d+))?/.exec(produto);

function GuiaImpressao({ encomendaId, encomenda, guia, enderecosQr }: SecaoProps) {
  const cores = coresDoProduto(encomenda.produto);
  return (
    <Folha>
      <CabecalhoImpresso titulo="Guia de Serviço — Impressão" via={viaLabel(guia.via)} />
      <div className="flex">
        <CabecalhoDados encomenda={encomenda} encomendaId={encomendaId} />
      </div>
      <div className="grid grid-cols-4 gap-4 rounded-lg bg-muted/50 p-4">
        <Campo label="Cores na frente" value={cores?.[1] ?? "—"} />
        <Campo label="Cores no verso" value={cores?.[2] ?? "—"} />
        <Campo label="Imprimir" value={`${metros(guia.metrosExtrudar)} m`} />
        <Campo label="Largura do filme" value={`${cm(guia.larguraExtrusaoCm)} cm`} />
      </div>
      {/* um embaixo do outro, para o celular não ler o código vizinho */}
      {[5, 2, 3].map((m) => (
        <div key={m} className="flex items-center gap-8 border-t pt-4">
          <QrHoras enderecos={enderecosQr} maquina={m} />
          <div className="flex-1 space-y-6 text-sm text-muted-foreground">
            <p className="border-b border-dotted pb-1">Operador:</p>
            <p className="border-b border-dotted pb-1">Observação:</p>
          </div>
        </div>
      ))}
    </Folha>
  );
}

function GuiaUnicort({
  encomendaId,
  encomenda,
  guia,
  enderecosQr,
  tipoNome,
  materialNome,
  solda,
  pigmentado,
}: SecaoProps & {
  tipoNome: string;
  materialNome: string;
  solda: "SL" | "SF";
  pigmentado: boolean;
}) {
  return (
    <Folha>
        <CabecalhoImpresso
          titulo="Guia de Serviço UNICORT — Corte/Solda"
          via={viaLabel(guia.via)}
        />
        <div className="flex items-start justify-between gap-4">
          <CabecalhoDados encomenda={encomenda} encomendaId={encomendaId} />
          <QrHoras enderecos={enderecosQr} maquina={4} />
        </div>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <Campo label="Tipo" value={tipoNome} />
          <Campo
            label="Bobinas"
            value={
              pigmentado && guia.composicao.pigmento
                ? `${materialNome} / Cor: ${guia.composicao.pigmento.produtoNome}`
                : materialNome
            }
          />
          <Campo
            label="Solda"
            value={solda === "SL" ? "Lateral" : "De fundo"}
          />
        </div>

        <p className="text-sm text-muted-foreground">
          Use máquina: CS ______ com solda{" "}
          {solda === "SL" ? "lateral" : "de fundo"}.
        </p>

        <div className="grid grid-cols-2 gap-4 rounded-lg bg-muted/50 p-4">
          <Campo label="Cintar com" value={guia.cintados} />
          <Campo label="Empacotar de" value={`${guia.pacotes} unidades`} />
        </div>
    </Folha>
  );
}

function GuiaUnipac({
  encomendaId,
  encomenda,
  guia,
  tipoNome,
}: SecaoProps & { tipoNome: string }) {
  return (
    <Folha>
        <CabecalhoImpresso
          titulo="Guia de Serviço UNIPAC — Embalagem"
          via={viaLabel(guia.via)}
        />
        <CabecalhoDados encomenda={encomenda} encomendaId={encomendaId} />

        <div className="grid grid-cols-2 gap-4 rounded-lg bg-muted/50 p-4">
          <Campo label="Cintar com" value={guia.cintados} />
          <Campo label="Empacotar de" value={`${guia.pacotes} unidades`} />
        </div>

        <div>
          <p className="text-xs text-muted-foreground">Observações</p>
          <div className="mt-1 h-10 rounded-md border border-dashed" />
        </div>
    </Folha>
  );
}

function RequisicaoUnimat({ encomendaId, encomenda, guia }: SecaoProps) {
  const itens = [
    guia.composicao.polietileno,
    guia.composicao.mistura,
    guia.composicao.pigmento,
  ].filter((i): i is NonNullable<typeof i> => i !== null);

  return (
    <Folha>
        <CabecalhoImpresso
          titulo="Requisição à UNIMAT — Matéria-Prima"
          via={
            guia.requisicaoNumero
              ? `Requisição nº ${guia.requisicaoNumero}`
              : "—"
          }
        />
        <CabecalhoDados encomenda={encomenda} encomendaId={encomendaId} />

        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-xs text-muted-foreground">
              <th className="py-2 pr-3 text-left font-medium">Local</th>
              <th className="py-2 pr-3 text-left font-medium">Código</th>
              <th className="py-2 pr-3 text-left font-medium">Descrição</th>
              <th className="py-2 pr-3 text-right font-medium">Quantidade</th>
              <th className="py-2 text-left font-medium">Lanç. Requisitante</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {itens.map((item) => (
              <tr key={item.produtoId}>
                <td className="py-2 pr-3 font-mono text-xs">
                  {item.localizacao || "—"}
                </td>
                <td className="py-2 pr-3 font-mono text-xs">P{item.produtoId}</td>
                <td className="py-2 pr-3">{item.produtoNome}</td>
                <td className="py-2 pr-3 text-right font-medium tabular-nums">
                  {kg(item.pesoKg)} kg
                </td>
                <td className="py-2" />
              </tr>
            ))}
          </tbody>
        </table>
    </Folha>
  );
}
