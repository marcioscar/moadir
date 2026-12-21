// Compara o resultado da planilha com os prejuízos que o sistema antigo registrou. Só lê.
import { obterPlanilha } from "../../app/db/consultas.server.ts";
import { novoCliente, urlDoBanco } from "../banco/conexao.ts";

const desde = process.argv[2] ?? "2026-01-01";
const c = novoCliente(urlDoBanco());
await c.connect();
const { rows } = await c.query(
  `SELECT DISTINCT ON (e.id) e.id, h.data::text AS data, h.valor_centavos::int AS valor FROM prejuizos_historico h
   JOIN encomendas e ON e.id = h.encomenda_numero AND e.cliente_id = h.cliente_id AND e.data_pedido <= h.data
   WHERE h.data >= $1 ORDER BY e.id, h.data DESC`, [desde]);
// Material pelo custo do dia do lançamento, que o movimento de estoque guarda: a planilha usa o
// custo atual do cadastro, então só assim dá para comparar com o que foi apurado na época.
const { rows: custos } = await c.query(
  `SELECT c.encomenda_numero AS id, bool_and(m.id IS NOT NULL) AS completo,
     sum(CASE WHEN c.operacao IN (1, 4, 6) THEN -1 ELSE 1 END * coalesce(m.custo_centavos, 0))::int AS custo
   FROM consumos c LEFT JOIN movimentos_estoque m ON m.id = c.movimento_id
   WHERE c.encomenda_numero = ANY($1) GROUP BY 1`, [rows.map((r) => r.id)]);
const daEpoca = new Map(custos.map((x) => [x.id, x]));
let semProducao = 0, incompletas = 0;
const atual: number[] = [], epoca: number[] = [];
const difs: { id: number; data: string; antigo: number; atual: number; epoca: number }[] = [];
for (const r of rows) {
  const p = await obterPlanilha(r.id);
  if (!p.resumo.vendasTotal) { semProducao++; continue; }
  const x = daEpoca.get(r.id);
  if (!x?.completo) { incompletas++; continue; }
  const resultado = p.resumo.resultado + p.resumo.direto - x.custo;
  atual.push(Math.abs(p.resumo.resultado - r.valor));
  epoca.push(Math.abs(resultado - r.valor));
  difs.push({ id: r.id, data: r.data, antigo: r.valor, atual: p.resumo.resultado, epoca: resultado });
}
const ate = (v: number[], n: number) => v.filter((d) => d <= n).length;
console.log(`${rows.length} prejuízos desde ${desde}: ${semProducao} sem produção lançada, ${incompletas} com consumo sem movimento, ${difs.length} comparáveis`);
for (const [nome, v] of [["custo atual", atual], ["custo da época", epoca]] as const)
  console.log(`${nome}: ${ate(v, 1)} iguais, ${ate(v, 100)} até R$ 1, ${ate(v, 1000)} até R$ 10, ${ate(v, 5000)} até R$ 50`);
console.table(difs.filter((d) => Math.abs(d.epoca - d.antigo) > 100).slice(-15));
await c.end();
process.exit(0);
