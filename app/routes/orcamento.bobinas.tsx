import React from "react";
import { useFetcher } from "react-router";
import { CylinderIcon } from "lucide-react";
import type { Route } from "./+types/orcamento.bobinas";
import { baseDoOrcamentoDeBobina } from "~/db/consultas.server";
import { requireUsuario } from "~/lib/auth.server";
import { cotarBobina, cotarCobertura, MINIMO_KG, validarBobina, validarCobertura } from "~/regras/bobina.ts";
import { Aviso } from "~/components/aviso";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";

export const handle = { title: "Orçamento de Bobinas" };

export function meta({}: Route.MetaArgs) {
  return [{ title: "Orçamento de Bobinas — Empac" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  await requireUsuario(request);
  return null;
}

/** "60,5" → 605 décimos; vazio ou inválido → NaN */
const decimos = (s: string) => (/^\d+([.,]\d)?$/.test(s.trim()) ? Math.round(Number(s.trim().replace(",", ".")) * 10) : Number.NaN);
const inteiro = (s: string) => (/^\d+$/.test(s.trim()) ? Number(s.trim()) : Number.NaN);
const espessura = (s: string) => {
  // aceita "10", "0,010" ou "0.010": sempre em milésimos de cm (centésimos de mm)
  const t = s.trim().replace(".", ",");
  const m = /^0,0(\d\d)$/.exec(t);
  return m ? Number(m[1]) : inteiro(t);
};

export async function action({ request }: Route.ActionArgs) {
  await requireUsuario(request);
  const fd = await request.formData();
  const t = (k: string) => String(fd.get(k) ?? "");
  const { indice, fator } = await baseDoOrcamentoDeBobina();
  if (!indice || !fator) return { erro: "Falta o fator da semana ou o custo do PEAD (produto 266)." };
  const esp = espessura(t("espessura"));
  if (t("tipo") === "cobertura") {
    const p = { larguraCm: inteiro(t("largura")), espessura: esp, areaM2: Number(t("area").replace(",", ".")) };
    const erro = validarCobertura(p);
    if (erro) return { erro: `Confira: ${erro}.` };
    const r = cotarCobertura(p, indice, fator);
    return { item: { tipo: "Cobertura", medidas: `folha ${p.larguraCm} cm × 0,0${String(esp).padStart(2, "0")} — ${p.areaM2} m² = ${r.metros} m, ${r.pesoKg.toLocaleString("pt-BR")} kg`, ...r } };
  }
  const p = {
    quantidadeKg: inteiro(t("quantidade")), larguraMm: decimos(t("largura")), espessura: esp,
    pigmentado: fd.has("pigmentado"), frente: Number(t("frente")), verso: Number(t("verso")), chapado: fd.has("chapado"),
  };
  const erro = validarBobina(p);
  if (erro) return { erro: `Confira: ${erro}.` };
  const r = cotarBobina(p, indice, fator);
  return { item: { tipo: "Bobina", medidas: `${(p.larguraMm / 10).toLocaleString("pt-BR", { minimumFractionDigits: 1 })} cm × 0,0${String(esp).padStart(2, "0")}`, ...r } };
}

type Item = NonNullable<Awaited<ReturnType<typeof action>>["item"]>;
const reais = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const SELECT = "mt-1 h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm";

function Campo({ id, rotulo, dica, ...props }: { id: string; rotulo: string; dica?: string } & React.ComponentProps<typeof Input>) {
  return (
    <div>
      <Label htmlFor={id}>{rotulo}</Label>
      <Input id={id} name={id} required inputMode="decimal" autoComplete="off" className="mt-1" {...props} />
      {dica && <p className="mt-1 text-xs text-muted-foreground">{dica}</p>}
    </div>
  );
}

export default function OrcamentoBobinas() {
  const bobina = useFetcher<typeof action>();
  const cobertura = useFetcher<typeof action>();
  const [itens, setItens] = React.useState<(Item & { n: number })[]>([]);
  const [frente, setFrente] = React.useState(0);
  const n = React.useRef(0);

  const [erro, setErro] = React.useState<string>();
  // o aviso mostra só o resultado do último cálculo, de qualquer dos dois quadros
  const guardar = (d?: { item?: Item; erro?: string }) => {
    if (!d) return;
    setErro(d.erro);
    if (d.item) setItens((v) => [{ ...d.item!, n: ++n.current }, ...v]);
  };
  React.useEffect(() => guardar(bobina.data), [bobina.data]);
  React.useEffect(() => guardar(cobertura.data), [cobertura.data]);

  return (
    <main className="mx-auto w-full min-w-0 max-w-5xl space-y-6 p-6">
      <div className="flex items-center gap-3">
        <CylinderIcon className="size-6" />
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Orçamento de Bobinas e Laminados</h1>
          <p className="text-sm text-muted-foreground">
            Preço sobre o custo do PEAD (produto 266) e o fator da semana. Mínimo de produção: {MINIMO_KG.liso} kg lisa, {MINIMO_KG.impresso} kg impressa. Sem IPI.
          </p>
        </div>
      </div>
      <Aviso erro={erro} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-base">Bobina tubular</CardTitle></CardHeader>
          <CardContent>
            <bobina.Form method="post" className="grid grid-cols-2 gap-4">
              <input type="hidden" name="tipo" value="bobina" />
              <Campo id="quantidade" rotulo="Quantidade (kg)" placeholder="500" />
              <Campo id="largura" rotulo="Largura (cm)" placeholder="60,0" />
              <Campo id="espessura" rotulo="Espessura (2 paredes)" placeholder="0,010" dica="Ou só os dois últimos dígitos: 10" />
              <label className="flex items-center gap-2 self-center text-sm">
                <input type="checkbox" name="pigmentado" className="size-4" /> Pigmentada (+8%)
              </label>
              <div>
                <Label htmlFor="frente">Cores na frente</Label>
                <select id="frente" name="frente" value={frente} onChange={(e) => setFrente(Number(e.target.value))} className={SELECT}>
                  <option value={0}>Sem impressão</option>
                  {[1, 2, 3, 4].map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <Label htmlFor="verso">Cores no verso</Label>
                <select id="verso" name="verso" disabled={!frente} defaultValue={0} className={SELECT}>
                  {[0, 1, 2].map((c) => <option key={c} value={c}>{c || "Nenhuma"}</option>)}
                </select>
                {!frente && <input type="hidden" name="verso" value={0} />}
              </div>
              <label className="col-span-2 flex items-center gap-2 text-sm">
                <input type="checkbox" name="chapado" disabled={!frente} className="size-4" /> Com fundo chapado
              </label>
              <Button type="submit" className="col-span-2" disabled={bobina.state !== "idle"}>Calcular bobina</Button>
            </bobina.Form>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">Laminado plano para cobertura (PEBD)</CardTitle></CardHeader>
          <CardContent>
            <cobertura.Form method="post" className="grid grid-cols-2 gap-4">
              <input type="hidden" name="tipo" value="cobertura" />
              <Campo id="largura-c" name="largura" rotulo="Largura da folha aberta (cm)" placeholder="400" />
              <Campo id="espessura-c" name="espessura" rotulo="Espessura (parede simples)" placeholder="0,010" />
              <Campo id="area" rotulo="Área a cobrir (m²)" placeholder="1000" />
              <p className="col-span-2 text-xs text-muted-foreground">
                Calcula os metros e o peso sem sobra para trespasse. O kg sai como bobina lisa de meia largura. Desconto máximo de 15%.
              </p>
              <Button type="submit" className="col-span-2" disabled={cobertura.state !== "idle"}>Calcular cobertura</Button>
            </cobertura.Form>
          </CardContent>
        </Card>
      </div>
      {itens.length > 0 && (
        <Card>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b text-left text-muted-foreground">
                <tr>
                  <th className="py-2 pr-3 font-medium">Código</th>
                  <th className="py-2 pr-3 font-medium">Medidas</th>
                  <th className="py-2 pr-3 text-right font-medium">Kg</th>
                  <th className="py-2 pr-3 text-right font-medium">Desconto</th>
                  <th className="py-2 pr-3 text-right font-medium">R$/kg</th>
                  <th className="py-2 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {itens.map((i) => (
                  <tr key={i.n} className="h-11">
                    <td className="pr-3 font-mono font-medium">{i.codigo}</td>
                    <td className="pr-3">
                      {i.medidas}
                      {i.abaixoDoMinimo && <span className="block text-xs text-amber-700">Abaixo do mínimo: cobra {i.minimoKg} kg</span>}
                    </td>
                    <td className="pr-3 text-right tabular-nums">{i.quantidadeKg}</td>
                    <td className="pr-3 text-right tabular-nums">{i.descontoPct ? `${i.descontoPct.toLocaleString("pt-BR")}%` : "—"}</td>
                    <td className="pr-3 text-right tabular-nums">{reais(i.precoKgCentavos)}</td>
                    <td className="text-right font-medium tabular-nums">{reais(i.totalCentavos)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </main>
  );
}
