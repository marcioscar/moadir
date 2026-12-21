// Exercita as gravações do site num banco de TESTE já carregado pelo importador.
// Só aceita o banco moadir_homolog. Suja os dados: recarregue depois se precisar.
import assert from "node:assert/strict";
import * as ler from "../../app/db/consultas.server.ts";
import * as g from "../../app/db/gravacoes.server.ts";
import { nomeDoBanco, novoCliente, urlDoBanco } from "../banco/conexao.ts";

if (nomeDoBanco(urlDoBanco()) !== "moadir_homolog") throw new Error("Só roda em moadir_homolog.");
const c = novoCliente(urlDoBanco());
await c.connect();
const um = async (sql: string, ...p: unknown[]) => (await c.query(sql, p)).rows[0];
const AUTOR = "teste@local";
const passo = (s: string) => console.log(`✓ ${s}`);

const cli = (await um("SELECT id FROM clientes ORDER BY id LIMIT 1")).id;
const base = {
  pr1: "SFBNI2 30X40X0,010", pr2: "MIL", pr3: cli, pr4: "2026-12-21", pr5: 10.5, pr6: "S", pr9: 100,
  pr10: 100.005, pr11: 199.99, pr12: 0, pr13: "A000", pr14: 11.3, pr15: "01", pr16: "A", pr17: "N",
  pr23: 3, pr24: 28, pr25: 12,
};

// criar, e a numeração
const nova = await g.criarEncomenda(base, AUTOR);
assert.ok(nova.ok, nova.erro);
const id = nova.id!;
const d = await ler.buscarDetalheEncomenda(id);
assert.deepEqual(
  [d.produto, d.unidade, d.qtdPedida, d.precoCusto, d.precoVenda, d.pesoKg, d.aceitaAprox, d.estado, d.dataPedido, d.embalagem, d.comissaoVenda, d.diasPrazo, d.icmPct],
  [base.pr1, "MIL", 10.5, 100.01, 199.99, 11.3, "S", 0, "2026-12-21", 100, 3, 28, 12],
);
assert.equal(d.movimentos.length, 0);
assert.equal((await ler.buscarGuiaServico(id)).existeGuia, false);
const juntas = await Promise.all(Array.from({ length: 20 }, () => g.criarEncomenda(base, AUTOR)));
assert.equal(new Set(juntas.map((x) => x.id)).size, 20);
passo("criar encomenda; 20 ao mesmo tempo sem repetir número");

for (const [troca, erro] of [
  [{ pr3: 99_999_999 }, /cliente/], [{ pr1: " " }, /produto/], [{ pr2: "XXX" }, /unidade/], [{ pr4: "2026-02-30" }, /data/],
] as const) {
  const r = await g.criarEncomenda({ ...base, ...troca }, AUTOR);
  assert.ok(!r.ok && erro.test(r.erro!));
}
assert.ok((await g.alterarEncomenda(id, { ...base, pr5: 20, pr6: "N", pr10: Number.NaN }, AUTOR)).ok);
const alterada = await ler.buscarDetalheEncomenda(id);
assert.deepEqual([alterada.qtdPedida, alterada.aceitaAprox, alterada.precoCusto], [20, "N", 0]);
assert.ok((await g.atualizarEstadoEncomenda(id, 2, AUTOR)).ok);
assert.equal((await ler.buscarDetalheEncomenda(id)).estadoNome, "UniEx");
assert.equal((await g.atualizarEstadoEncomenda(id, 9, AUTOR)).ok, false);
passo("alterar, mudar estado e recusar dados inválidos");

// guia
const grupo = async (g1: number, c1: number, f1?: number) =>
  (await um(`SELECT id FROM produtos WHERE grupo=$1 AND classe=$2 AND ($3::int IS NULL OR familia=$3) AND unidade='KG' AND saldo_disponivel > 50 ORDER BY id LIMIT 1`, g1, c1, f1 ?? null))?.id;
const poli = await grupo(1, 1);
const pig = (await um("SELECT id FROM produtos WHERE grupo=1 AND classe=3 AND familia=13 ORDER BY id LIMIT 1")).id;
const guia = {
  id, dpe: "2026-12-31", pigId: pig, pigPct: 2.5, poliId: poli, poliPct: 60, mistId: poli, sanfonaTipo: "L" as const,
  sanfonaMm: 50, larguraDupla: false, cintados: 12, refile: "C" as const, tratamento: "FV" as const,
};
const req0 = Number((await um("SELECT valor FROM parametros WHERE chave='proxima_requisicao'")).valor);
assert.ok((await g.salvarGuiaServico(guia, AUTOR)).ok);
const lida = (await ler.buscarGuiaServico(id)).guia!;
// 20000 x 300 x 400 x 10 \ 10^7 x 94 = 225600; com 2 cores, x 106 \ 100 = 239136 g
assert.deepEqual(
  [lida.composicao.polietileno!.pesoKg, lida.composicao.mistura!.pesoKg, lida.composicao.pigmento!.pesoKg, lida.metrosExtrudar, lida.requisicaoNumero, lida.via],
  [143.481, 89.676, 5.978, 8480, req0, 1],
);
assert.deepEqual([lida.sanfona, lida.refile, lida.tratamento, lida.dataPrevisaoEntrega], [{ tipo: "L", mm: 50 }, "C", "FV", "2026-12-31"]);
assert.ok((await g.salvarGuiaServico({ ...guia, pigId: 0, pigPct: 0 }, AUTOR)).ok);
const segunda = (await ler.buscarGuiaServico(id)).guia!;
assert.equal(segunda.requisicaoNumero, req0);
assert.equal(segunda.composicao.pigmento, null);
assert.equal((await g.salvarGuiaServico({ ...guia, poliId: pig }, AUTOR)).ok, false);
assert.equal((await g.salvarGuiaServico({ ...guia, poliPct: 99 }, AUTOR)).ok, false);
passo("guia: pesos, requisição única e validações");

// consumo
const saldo = async () => Number((await um("SELECT saldo_disponivel s FROM produtos WHERE id=$1", poli)).s);
const s0 = await saldo();
const r1 = await g.lancarConsumo({ id, produtoId: poli, tipo: 2, quantidade: 1.2345, reg: 77 }, AUTOR);
assert.ok(r1.ok && r1.seq === 1, r1.erro);
assert.equal(await saldo(), Number((s0 - 1.235).toFixed(3)));
assert.ok((await g.lancarConsumo({ id, produtoId: poli, tipo: 4, quantidade: 1.235 }, AUTOR)).ok);
assert.equal(await saldo(), s0);
const mov = await um("SELECT count(*)::int n, sum(CASE WHEN operacao=2 THEN -quantidade ELSE quantidade END) q FROM movimentos_estoque WHERE encomenda_id=$1", id);
assert.deepEqual([mov.n, Number(mov.q)], [2, 0]);
assert.equal((await ler.obterPlanilha(id)).movimentos[0].valorCentavos, r1.valorCentavos);
assert.equal((await g.lancarConsumo({ id, produtoId: poli, tipo: 2, quantidade: s0 + 1 }, AUTOR)).ok, false);
const metade = Number((s0 / 2 + 0.001).toFixed(3));
const disputa = await Promise.all([1, 2, 3].map(() => g.lancarConsumo({ id, produtoId: poli, tipo: 2, quantidade: metade }, AUTOR)));
assert.equal(disputa.filter((x) => x.ok).length, 1);
assert.ok((await saldo()) >= 0);
await g.atualizarEstadoEncomenda(id, 8, AUTOR);
assert.equal((await g.lancarConsumo({ id, produtoId: poli, tipo: 4, quantidade: 1 }, AUTOR)).ok, false);
passo("consumo: saldo, movimento de estoque, disputa pelo mesmo saldo e encomenda fechada");

// produto e fator
const cod = Number((await um("SELECT max(id)+1 n FROM produtos")).n);
const prod = { descricao: "Produto de teste", unidade: "kg", custo: 12.34, venda: 20, local: "b-1-02", peso: 1.25, origem: "0", classifFiscal: "x", tributadoIpi: "S" };
assert.ok((await g.criarProduto({ ...prod, codigo: cod, modeloId: pig }, AUTOR)).ok);
const lido = await ler.obterProduto(cod);
// o preço vira índice, com passo de fator/10000 centavos: pode variar 1 passo, e só na 1ª vez
const passoIndice = 0.03;
assert.ok(Math.abs(lido.custo - 12.34) < passoIndice && Math.abs(lido.venda - 20) < passoIndice);
await g.alterarProduto(cod, { ...prod, custo: lido.custo, venda: lido.venda }, AUTOR);
const relido = await ler.obterProduto(cod);
assert.deepEqual([relido.custo, relido.venda], [lido.custo, lido.venda]);
assert.deepEqual([lido.local, lido.peso, lido.grupo, lido.unidade, lido.tributadoIpi], ["B-1-02", 1.3, "1.3.13", "KG", "S"]);
assert.equal((await g.criarProduto({ ...prod, codigo: cod }, AUTOR)).erro, "codigo ja cadastrado");
assert.ok((await g.alterarProduto(cod, { ...prod, venda: 21 }, AUTOR)).ok);
assert.ok(Math.abs((await ler.obterProduto(cod)).venda - 21) < passoIndice);
assert.equal((await g.alterarProduto(cod, { ...prod, unidade: "QQ" }, AUTOR)).ok, false);
assert.deepEqual(await g.definirFator("3501", 20000, AUTOR), { ok: true, semana: "35/01", fator: 20000 });
assert.equal((await g.definirFator("35A1", 1, AUTOR)).ok, false);
passo("produto e fator da semana");

const a = await um("SELECT count(*)::int n, count(DISTINCT acao)::int acoes FROM auditoria WHERE autor=$1", AUTOR);
assert.equal(a.acoes, 8);
passo(`auditoria: ${a.n} registros, só do que foi gravado`);
await c.end();
process.exit(0);
