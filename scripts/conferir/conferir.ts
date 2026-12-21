// Compara as regras em TypeScript, com os dados do PostgreSQL, contra o gabarito
// gerado pelas rotinas MUMPS (gabarito.sh).   pnpm run conferir exports/gabarito-regras.gz
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { calcularConsumo } from "../../app/regras/estoque.ts";
import { calcularGuia } from "../../app/regras/guia.ts";
import { calcularItemOrcamento } from "../../app/regras/orcamento.ts";
import { calcularPlanilha } from "../../app/regras/planilha.ts";
import { fatorOuBase, indiceDoPreco, precoDoIndice } from "../../app/regras/precos.ts";
import { semanaDaData } from "../../app/regras/semana.ts";
import { novoCliente, urlDoBanco } from "../banco/conexao.ts";

const arquivo = process.argv[2];
if (!arquivo) throw new Error("Uso: pnpm run conferir <gabarito.gz>");
const linhas = gunzipSync(readFileSync(arquivo)).toString("latin1").split("\n").filter(Boolean);

const c = novoCliente(urlDoBanco());
await c.connect();
const q = async (sql: string) => (await c.query(sql)).rows;
const encomendas = new Map(
  (await q(`SELECT e.*, u.casas FROM encomendas e JOIN unidades u ON u.codigo = e.unidade`)).map((e) => [e.id, e]),
);
const produtos = new Map(
  (await q(`SELECT p.*, u.casas FROM produtos p JOIN unidades u ON u.codigo = p.unidade`)).map((p) => [p.id, p]),
);
const fatores = new Map((await q("SELECT * FROM fatores_semana")).map((f) => [f.semana, f.fator]));
type LinhaConsumo = { encomenda_numero: number; operacao: number; unidade: string; casas: number; quantidade: string; indice: number };
const consumos = new Map<number, LinhaConsumo[]>();
for (const x of (await q(`
  SELECT c.encomenda_numero, c.operacao, c.unidade, u.casas, c.quantidade, coalesce(p.indice_custo, 0) AS indice
  FROM consumos c JOIN unidades u ON u.codigo = c.unidade LEFT JOIN produtos p ON p.id = c.produto_id
  ORDER BY c.encomenda_numero, c.sequencia`)) as LinhaConsumo[]) {
  const lista = consumos.get(x.encomenda_numero);
  if (lista) lista.push(x);
  else consumos.set(x.encomenda_numero, [x]);
}
const datas = new Map((await q("SELECT id, data_pedido::text AS d FROM encomendas")).map((e) => [e.id, e.d]));
await c.end();

const bruto = (v: string | number, casas: number) => Math.round(Number(v) * 10 ** casas);
const conta: Record<string, { iguais: number; diferentes: number; exemplos: string[] }> = {};
function comparar(secao: string, chave: string, esperado: Record<string, unknown>, obtido: Record<string, unknown>) {
  const r = (conta[secao] ??= { iguais: 0, diferentes: 0, exemplos: [] });
  const dif = Object.keys(esperado).filter((k) => esperado[k] !== obtido[k]);
  if (!dif.length) return void r.iguais++;
  r.diferentes++;
  if (r.exemplos.length < 5)
    r.exemplos.push(`${chave}: ${dif.map((k) => `${k} mumps=${esperado[k]} novo=${obtido[k]}`).join("; ")}`);
}
const num = (s: string | undefined) => Number(s || 0);
let fatorHoje = 0;
const corrigidas = new Set<number>();
const repetidos = new Set<number>();
/** O MUMPS escreve 0,5 como ".5" e deixa passar TAB dentro de textos. */
const lerJson = (s: string) =>
  JSON.parse(s.replace(/[\x00-\x1f]/g, " ").replace(/([:,[-])\.(\d)/g, "$10.$2"));
const planilha = (secao: string, chave: string, id: number, json: string, simulacao?: number) => {
  const m = lerJson(json);
  const e = encomendas.get(id)!;
  const semana = semanaDaData(datas.get(id)!);
  const fator = fatorOuBase(fatores.get(semana.chave));
  const quantidadeBruta = bruto(e.quantidade, e.casas);
  const produzidaBruta =
    simulacao === 1 ? Math.trunc((quantidadeBruta * 97) / 100)
    : simulacao === 2 ? Math.trunc((quantidadeBruta * 13) / 10) + 1
    : bruto(e.saldo_disponivel, e.casas);
  const r = calcularPlanilha({
    casas: e.casas, fator, quantidadeBruta, produzidaBruta, aceitaAprox: e.aceita_aprox,
    vendaCentavos: Number(e.venda_centavos), pesoDecimos: bruto(e.peso, 1),
    comissaoPct: simulacao === 2 ? 3 : e.comissao_pct,
    diasPrazo: simulacao === 2 ? 28 : e.dias_prazo,
    icmsPct: simulacao === 2 ? 12 : e.icms_pct,
    consumos: (consumos.get(id) ?? []).map((x) => ({
      operacao: x.operacao, unidade: x.unidade, casas: x.casas,
      quantidadeBruta: bruto(x.quantidade, x.casas), indiceCusto: x.indice,
    })),
  });
  comparar(
    secao, chave,
    { ...m.resumo, qtdBase: m.qtdBase, semana: m.semana, fator: m.fator, qtdProduzida: m.qtdProduzida,
      valores: m.movimentos.map((x: { valorCentavos: number }) => x.valorCentavos).join() },
    { ...r.resumo, qtdBase: r.qtdBase, semana: semana.rotulo, fator, qtdProduzida: produzidaBruta, valores: r.consumos.join() },
  );
};

for (const linha of linhas) {
  const [secao, entrada, ...saida] = linha.split("|");
  const p = entrada.split(";");
  if (secao === "semana") comparar(secao, entrada, { s: saida[0] }, { s: semanaDaData(entrada).chave });
  else if (secao === "indice") comparar(secao, entrada, { i: num(saida[0]) }, { i: indiceDoPreco(p[0], num(p[1])) });
  else if (secao === "fatorhoje") fatorHoje = num(saida[0]);
  else if (secao === "produtos") {
    const vistos = new Set<number>();
    for (const m of lerJson(saida.join("|")).produtos) {
      // "372T" sai na lista antiga como se fosse outro 372; esses códigos não foram importados
      if (vistos.has(m.id)) { repetidos.add(m.id); continue; }
      vistos.add(m.id);
      const x = produtos.get(m.id);
      if (!x) { comparar(secao, `${m.id} fator ${entrada}`, { existe: true }, {}); continue; }
      comparar(secao, `${m.id} fator ${entrada}`,
        { custo: bruto(m.custo, 2), venda: bruto(m.venda, 2), disponivel: m.disponivel, reservado: m.reservado },
        { custo: precoDoIndice(x.indice_custo, num(entrada)), venda: precoDoIndice(x.indice_venda, num(entrada)),
          disponivel: Number(x.saldo_disponivel), reservado: Number(x.saldo_reservado) });
    }
  } else if (secao === "planilha") planilha(secao, entrada, num(entrada), saida.join("|"));
  else if (secao === "fechada") planilha(secao, entrada, num(p[0]), saida.join("|"), num(p[1]));
  else if (secao === "orcamento") {
    const r = calcularItemOrcamento(
      { codigo: p[0], quantidadeKg: num(p[1]), larguraCm: num(p[2]), pigmentoId: num(p[3]), tintaId: num(p[4]) },
      (id) => produtos.get(id)?.indice_custo ?? 0, fatorHoje);
    const [kg, total] = saida[1].split(";");
    comparar(secao, entrada,
      { nulo: saida[0] === "", kg: bruto(kg, 2), total: bruto(total, 2) },
      { nulo: r === null, kg: r?.precoKgCentavos ?? 0, total: r?.valorCentavos ?? 0 });
  } else if (secao === "guia") {
    if (saida[0].startsWith("ERRO")) { comparar(secao, entrada, { erro: saida[0] }, {}); continue; }
    const e = encomendas.get(num(p[0]))!;
    // o legado lê "0,06" como 0,006; aqui isso foi corrigido de propósito
    if (!/^\d{3}(?!\d)/.test((e.produto.split(" ")[1] ?? "").toUpperCase().split("X")[2]?.split(",")[1] ?? "000")) {
      corrigidas.add(e.id);
      continue;
    }
    const g = saida[0].split("^");
    const [dupla, gramasMetro] = saida[1].split(";");
    const r = calcularGuia({
      produto: e.produto, quantidadeBruta: bruto(e.quantidade, e.casas), larguraDupla: p[7] === "1", temPigmento: num(p[2]) > 0,
      pesos: p[1] === "6"
        ? { modo: "manual", polietilenoKg: 12.3455, misturaKg: 0.0005, pigmentoKg: 7.0004 }
        : { modo: "pct", polietilenoPct: num(p[3]), pigmentoPct: num(p[4]) },
    });
    const peso = (s: string) => num(s.split(";")[1]);
    comparar(secao, `${entrada} [${e.produto}]`,
      { largura: num(g[5]), comprimento: num(g[6]), espessura: num(g[7]), metros: num(g[8]), mistura: peso(g[9]), poli: peso(g[10]),
        pig: peso(g[11]), extrusao: num(g[12]), solda: g[16], impresso: g[17] === "1", gramasMetro: num(gramasMetro),
        // sem medida, o legado responde "dupla" porque 0 = 0 x 2
        dupla: dupla === "true" && num(g[12]) > 0 },
      { largura: r.larguraMm, comprimento: r.comprimentoMm, espessura: r.espessura, metros: r.metros, mistura: r.gramas.mistura,
        poli: r.gramas.polietileno, pig: r.gramas.pigmento, extrusao: r.larguraExtrusaoMm, solda: r.solda, impresso: r.impresso,
        gramasMetro: r.gramasPorMetro, dupla: r.larguraDupla && r.larguraExtrusaoMm > 0 });
  } else if (secao === "consumo") {
    const x = produtos.get(num(p[2]))!;
    const m = lerJson(saida[1]);
    const r = calcularConsumo({
      estadoEncomenda: num(p[1]), operacao: num(p[3]), quantidade: p[4], unidade: x.unidade, casas: x.casas, saldoBruto: num(p[5]),
      indiceCusto: x.indice_custo, fator: fatorOuBase(fatores.get(semanaDaData(datas.get(num(p[0]))!).chave)),
    });
    comparar(secao, entrada, { erro: m.erro, saldo: num(saida[0]), valor: m.valorCentavos },
      r.ok ? { erro: undefined, saldo: r.saldoBruto, valor: r.valorCentavos } : { erro: r.erro, saldo: num(p[5]), valor: undefined });
  } else throw new Error(`Seção desconhecida: ${secao.slice(0, 60)}`);
}
for (const [s, r] of Object.entries(conta)) {
  console.log(`${r.diferentes ? "✗" : "✓"} ${s}: ${r.iguais} iguais, ${r.diferentes} diferentes`);
  r.exemplos.forEach((x) => console.log(`    ${x.slice(0, 600)}`));
}
if (repetidos.size) console.log(`Códigos com letra fora da conferência: ${[...repetidos].join(", ")}`);
if (corrigidas.size) console.log(`Encomendas com espessura corrigida, fora da conferência da guia: ${corrigidas.size}`);
const SECOES = ["semana", "indice", "produtos", "planilha", "fechada", "orcamento", "guia", "consumo"];
const faltou = SECOES.filter((s) => !conta[s]);
if (faltou.length) throw new Error(`O gabarito não tem: ${faltou.join(", ")}`);
process.exitCode = Object.values(conta).some((r) => r.diferentes) ? 1 : 0;
