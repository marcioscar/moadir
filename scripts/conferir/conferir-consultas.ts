// Compara cada leitura do site no PostgreSQL com a resposta da API MUMPS (consultas.gz do
// gabarito.sh). São ~25 mil consultas: rode na VPS, ao lado do banco.
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import * as novo from "../../app/db/consultas.server.ts";
import { data, texto } from "../importar/converter.ts";

const linhas = gunzipSync(readFileSync(process.argv[2])).toString("latin1").split("\n").filter(Boolean);
const lerJson = (s: string) =>
  JSON.parse(s.replace(/[\x00-\x1f]/g, " ").replace(/([:,[-])\.(\d)/g, "$10.$2"));

type Args = Record<string, string>;
const n = (s?: string) => (s ? Number(s) : undefined);
const CHAMADA: Record<string, (a: Args) => Promise<unknown>> = {
  clientes: (a) => novo.listarClientes({ nome: a.nome, limite: n(a.limite) }),
  cliente: (a) => novo.obterCliente(Number(a.id)),
  produtos: (a) => novo.listarProdutos({ nome: a.nome, limite: n(a.limite) }),
  produto: (a) => novo.obterProduto(Number(a.id)),
  fatores: (a) => novo.listarFatores(n(a.ultimas)),
  encomendas: (a) =>
    novo.listarEncomendas({
      estado: n(a.estado), cliente: n(a.cliente), abertos: a.abertos === "1", limite: n(a.limite),
      desc: a.desc === "1", idMax: n(a.idmax),
    }),
  detalhe: (a) => novo.buscarDetalheEncomenda(Number(a.id)),
  planilha: (a) => novo.obterPlanilha(Number(a.id)),
  guiaserv: (a) => novo.buscarGuiaServico(Number(a.id)),
  dcp: (a) => novo.listarDcp({ ini: n(a.ini), fim: n(a.fim) }),
  relatorio: (a) => novo.obterRelatorio({ dini: a.dini, dfim: a.dfim }),
  orcamento: (a) =>
    novo.calcularOrcamento(
      ["1", "2"].map((i) => ({
        cod: a[`i${i}cod`], qtd: Number(a[`i${i}qtd`]), l: Number(a[`i${i}l`]), c: Number(a[`i${i}c`]),
        e: Number(a[`i${i}e`]), pigId: n(a[`i${i}pig`]), tintaId: n(a[`i${i}tinta`]),
      })),
    ),
};

const difs = new Map<string, { qtd: number; ex: string[] }>();
const contas: Record<string, { iguais: number; diferentes: number }> = {};
function anotar(secao: string, campo: string, onde: string, mumps: unknown, meu: unknown) {
  const k = `${secao} ${campo}`;
  const d = difs.get(k) ?? { qtd: 0, ex: [] };
  d.qtd++;
  if (d.ex.length < 4) d.ex.push(`${onde}: mumps=${JSON.stringify(mumps)?.slice(0, 90)} novo=${JSON.stringify(meu)?.slice(0, 90)}`);
  difs.set(k, d);
}
/** Espaços e acentos quebrados não contam; o resto tem de ser idêntico. */
const limpar = (s: string) => (texto(s) ?? "").replace(/["\\]/g, "").replace(/\s+/g, " ").trim();
function comparar(secao: string, onde: string, campo: string, m: unknown, v: unknown): boolean {
  if (Array.isArray(m) && Array.isArray(v)) {
    const chave = (x: unknown) => (x && typeof x === "object" ? ((x as { id?: number }).id ?? (x as { semana?: number }).semana) : undefined);
    if (m.length && v.length && chave(m[0]) !== undefined) {
      const meus = new Map(v.map((x) => [chave(x), x]));
      const deles = new Set(m.map(chave));
      let ok = true;
      const usados = new Set<unknown>();
      for (const x of m) {
        const y = meus.get(chave(x));
        if (!y || usados.has(chave(x))) { anotar(secao, `${campo}[] só no MUMPS`, onde, x, undefined); ok = false; continue; }
        usados.add(chave(x));
        ok = comparar(secao, `${onde}#${chave(x)}`, `${campo}[]`, x, y) && ok;
      }
      for (const x of v) if (!deles.has(chave(x))) { anotar(secao, `${campo}[] só no novo`, onde, undefined, x); ok = false; }
      const ordem = (l: unknown[], outros: { has(k: unknown): boolean }) => l.map(chave).filter((k) => outros.has(k)).join();
      if (new Set(m.map(chave)).size === m.length && ordem(m, meus) !== ordem(v, deles)) { anotar(secao, `${campo}[] ordem`, onde, 0, 0); ok = false; }
      return ok;
    }
    if (m.length !== v.length) { anotar(secao, `${campo}.length`, onde, m.length, v.length); return false; }
    return m.map((x, i) => comparar(secao, onde, `${campo}[]`, x, v[i])).every(Boolean);
  }
  if (m && v && typeof m === "object" && typeof v === "object") {
    const a = m as Record<string, unknown>, b = v as Record<string, unknown>;
    return [...new Set([...Object.keys(a), ...Object.keys(b)])]
      .map((k) => comparar(secao, onde, campo ? `${campo}.${k}` : k, a[k], b[k])).every(Boolean);
  }
  const igual = typeof m === "string" && typeof v === "string"
    ? limpar(m) === limpar(v) || (/^\d{6}$/.test(m) && data(m) === v)
    : m === v;
  if (!igual) anotar(secao, campo, onde, m, v);
  return igual;
}

const t0 = performance.now();
let proxima = 0;
await Promise.all(
  Array.from({ length: 5 }, async () => {
    while (proxima < linhas.length) {
      const [secao, entrada, ...resto] = linhas[proxima++].split("|");
      const args: Args = secao === "planilha" ? { id: entrada }
        : Object.fromEntries(entrada.split(";").filter(Boolean).map((x) => x.split("=")));
      const m = lerJson(resto.join("|"));
      const v = await CHAMADA[secao](args);
      const c = (contas[secao] ??= { iguais: 0, diferentes: 0 });
      if (comparar(secao, entrada, "", m, v)) c.iguais++;
      else c.diferentes++;
    }
  }),
);
for (const s of Object.keys(CHAMADA)) {
  const c = contas[s];
  if (!c) throw new Error(`O gabarito não tem ${s}.`);
  console.log(`${c.diferentes ? "✗" : "✓"} ${s}: ${c.iguais} iguais, ${c.diferentes} diferentes`);
}
for (const [k, d] of [...difs].sort()) {
  console.log(`\n${k}: ${d.qtd}`);
  d.ex.forEach((x) => console.log(`   ${x}`));
}
console.log(`\n${linhas.length} respostas em ${((performance.now() - t0) / 1000).toFixed(0)} s`);
process.exit(difs.size ? 1 : 0);
