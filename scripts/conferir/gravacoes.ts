// Exercita as gravações do site num banco de TESTE já carregado pelo importador.
// Só aceita o banco moadir_homolog. Suja os dados: recarregue depois se precisar.
import assert from "node:assert/strict";
import * as ler from "../../app/db/consultas.server.ts";
import { alterarCliente, criarCliente } from "../../app/db/clientes.server.ts";
import * as compras from "../../app/db/compras.server.ts";
import * as est from "../../app/db/estoque.server.ts";
import * as ext from "../../app/db/extrusoras.server.ts";
import * as fec from "../../app/db/fechamento.server.ts";
import { listarDcp, obterRelatorio } from "../../app/db/consultas.server.ts";
import * as forn from "../../app/db/fornecedores.server.ts";
import * as gru from "../../app/db/grupos.server.ts";
import * as horas from "../../app/db/horas.server.ts";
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
const antesDoAumento = (await ler.obterPlanilha(id)).resumo.direto;
await c.query("UPDATE produtos SET indice_custo = indice_custo * 2 WHERE id = $1", [poli]);
assert.equal((await ler.obterPlanilha(id)).resumo.direto, antesDoAumento); // mudar o preço não muda o passado
await c.query("UPDATE produtos SET indice_custo = indice_custo / 2 WHERE id = $1", [poli]);
assert.equal((await g.lancarConsumo({ id, produtoId: poli, tipo: 2, quantidade: s0 + 1 }, AUTOR)).ok, false);
const metade = Number((s0 / 2 + 0.001).toFixed(3));
const disputa = await Promise.all([1, 2, 3].map(() => g.lancarConsumo({ id, produtoId: poli, tipo: 2, quantidade: metade }, AUTOR)));
assert.equal(disputa.filter((x) => x.ok).length, 1);
assert.ok((await saldo()) >= 0);
await g.atualizarEstadoEncomenda(id, 8, AUTOR);
assert.equal((await g.lancarConsumo({ id, produtoId: poli, tipo: 4, quantidade: 1 }, AUTOR)).ok, false);
passo("consumo: saldo, movimento de estoque, disputa pelo mesmo saldo e encomenda fechada");

// produção, entrega e entrada
const dia = d.dataPedido;
const ent = (await g.criarEncomenda({ ...base, pr2: "MIL", pr5: 10, pr11: 100, pr16: "A", pr17: "S" }, AUTOR)).id!;
const estado = async () => { const x = (await ler.buscarEntrega(ent))!; return [x.encomenda.estado, x.produzida, x.entregue, x.emEstoque]; };
const saida = { id: ent, data: dia, documento: "", faltaProduzir: false };
assert.equal((await g.registrarEntrega({ ...saida, quantidade: 1 }, AUTOR)).ok, false);
assert.ok((await g.registrarProducao({ id: ent, quantidade: 4, data: dia, concluida: false }, AUTOR)).ok);
assert.deepEqual(await estado(), [0, 4, 0, 4]);
assert.ok((await g.registrarProducao({ id: ent, quantidade: 5.5, data: dia, concluida: true }, AUTOR)).ok);
assert.deepEqual(await estado(), [6, 9.5, 0, 9.5]);
assert.equal((await g.registrarEntrega({ ...saida, quantidade: 9.501 }, AUTOR)).ok, false);
assert.equal((await g.registrarEntrega({ ...saida, quantidade: 1, data: "2999-01-01" }, AUTOR)).ok, false);
assert.ok((await g.registrarEntrega({ ...saida, quantidade: 9.5, faltaProduzir: true }, AUTOR)).ok);
assert.deepEqual(await estado(), [7, 9.5, 9.5, 0]);
assert.ok((await g.registrarProducao({ id: ent, quantidade: 1, data: dia, concluida: true }, AUTOR)).ok);
const saidas = await Promise.all([1, 2, 3].map(() => g.registrarEntrega({ ...saida, quantidade: 1 }, AUTOR)));
assert.equal(saidas.filter((x) => x.ok).length, 1);
assert.deepEqual(await estado(), [8, 10.5, 10.5, 0]);
assert.equal((await g.registrarProducao({ id: ent, quantidade: 1, data: dia, concluida: true }, AUTOR)).ok, false);
const movs = (await ler.buscarEntrega(ent))!.movimentos;
const m95 = await um("SELECT * FROM movimentos_estoque WHERE id=$1", movs.find((m) => m.operacao === 2)!.id);
assert.deepEqual([Number(m95.valor_centavos), Number(m95.ipi_centavos), m95.documento], [95000, 14250, "RE"]);
// desfaz tudo, da última saída à primeira produção; dois cliques contam um
assert.equal((await g.estornarMovimento(movs.find((m) => m.operacao === 1)!.id, AUTOR)).ok, false);
const s2 = movs.filter((m) => m.operacao === 2);
const cliques = await Promise.all([1, 2].map(() => g.estornarMovimento(s2[1].id, AUTOR)));
assert.equal(cliques.filter((x) => x.ok).length, 1);
assert.deepEqual(await estado(), [7, 10.5, 9.5, 1]);
assert.ok((await g.estornarMovimento(s2[0].id, AUTOR)).ok);
assert.deepEqual(await estado(), [6, 10.5, 0, 10.5]);
for (const m of movs.filter((x) => x.operacao === 1)) assert.ok((await g.estornarMovimento(m.id, AUTOR)).ok);
assert.deepEqual(await estado(), [5, 0, 0, 0]);
assert.ok((await ler.buscarEntrega(ent))!.movimentos.every((m) => !m.podeDesfazer));
const antigo = await um("SELECT id FROM movimentos_estoque WHERE legado_dia IS NOT NULL AND item_tipo='E' LIMIT 1");
assert.equal((await g.estornarMovimento(Number(antigo.id), AUTOR)).ok, false);

const e0 = await saldo();
const nota = { produtoId: poli, fornecedorId: 1, documento: "NF", numero: "TESTE1", quantidade: 100.5, valor: 1234.56, data: dia };
assert.ok((await g.registrarEntrada(nota, AUTOR)).ok);
assert.equal(await saldo(), Number((e0 + 100.5).toFixed(3)));
const topo = (await ler.telaDeEntrada()).entradas.find((x) => x.numero === "TESTE1" && x.podeDesfazer)!;
assert.deepEqual([topo.quantidade, topo.valorCentavos, topo.produtoId], [100.5, 123456, poli]);
for (const troca of [{ fornecedorId: 0 }, { numero: "" }, { quantidade: 0 }, { produtoId: 0 }, { valor: -1 }, { documento: "XX" }])
  assert.equal((await g.registrarEntrada({ ...nota, ...troca }, AUTOR)).ok, false);
assert.ok((await g.estornarMovimento(topo.id, AUTOR)).ok);
assert.equal(await saldo(), e0);
passo("produção, entrega em partes, entrada de material e desfazer");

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
assert.equal((await g.criarProduto({ ...prod, codigo: cod, grupo: "1.3.13" }, AUTOR)).erro, "codigo ja cadastrado");
assert.ok((await g.alterarProduto(cod, { ...prod, venda: 21 }, AUTOR)).ok);
assert.ok(Math.abs((await ler.obterProduto(cod)).venda - 21) < passoIndice);
assert.equal((await g.alterarProduto(cod, { ...prod, unidade: "QQ" }, AUTOR)).ok, false);
assert.deepEqual(await g.definirFator("3501", 20000, AUTOR), { ok: true, semana: "35/01", fator: 20000 });
assert.equal((await g.definirFator("35A1", 1, AUTOR)).ok, false);
passo("produto e fator da semana");

// grupos e unidades
await c.query("DELETE FROM unidades WHERE codigo='ZZ9'");
const nomeG = `Teste ${Date.now()}`;
const gr = (await gru.criarGrupo("", nomeG, AUTOR)).codigo!;
assert.match(gr, /^\d+\.0\.0$/);
assert.equal((await gru.criarGrupo("", nomeG.toUpperCase(), AUTOR)).ok, false);
const cla = (await gru.criarGrupo(gr, "Classe", AUTOR)).codigo!;
assert.equal(cla, gr.replace(".0.0", ".1.0"));
const fams = await Promise.all(["A", "B", "C"].map((n) => gru.criarGrupo(cla, n, AUTOR)));
assert.deepEqual(fams.map((f) => f.codigo).sort(), [1, 2, 3].map((n) => cla.replace(/0$/, String(n))));
const fam = fams[0].codigo!;
for (const [pai, n] of [[fam, "x"], ["9999.0.0", "x"], ["1.x", "x"], ["0.0.0", "x"], [gr, " "], [cla, "a"]]) assert.equal((await gru.criarGrupo(pai, n, AUTOR)).ok, false);
assert.ok((await gru.nomearGrupo(fam, "Renomeada", AUTOR)).ok);
assert.equal((await gru.nomearGrupo("9999.1.1", "x", AUTOR)).ok, false);
const semGrupo = await g.criarProduto({ ...prod, codigo: cod + 1 }, AUTOR);
assert.equal(semGrupo.erro, "escolha o grupo do produto");
assert.equal((await g.criarProduto({ ...prod, codigo: cod + 1, grupo: cla }, AUTOR)).ok, false);
assert.ok((await g.criarProduto({ ...prod, codigo: cod + 1, grupo: fam, modeloId: pig }, AUTOR)).ok);
assert.equal((await ler.obterProduto(cod + 1)).grupo, fam);
for (const x of [fam, cla, gr]) assert.equal((await gru.excluirGrupo(x, AUTOR)).ok, false);
assert.ok((await gru.arvoreDeGrupos()).some((n) => n.codigo === gr && n.produtos === 1));
assert.ok((await gru.opcoesDeGrupo()).some((o) => o.rotulo === `${fam} — ${nomeG} / Classe / Renomeada`));
assert.ok((await g.alterarProduto(cod + 1, { ...prod, grupo: "1.3.13" }, AUTOR)).ok);
assert.ok((await g.alterarProduto(cod + 1, prod, AUTOR)).ok);
assert.equal((await ler.obterProduto(cod + 1)).grupo, "1.3.13");
assert.equal((await gru.excluirGrupo(cla, AUTOR)).ok, false); // ainda tem famílias
for (const x of [...fams.map((f) => f.codigo!), cla, gr]) assert.ok((await gru.excluirGrupo(x, AUTOR)).ok);
const orfao = await um("SELECT p.id, p.grupo||'.'||p.classe||'.'||p.familia AS c FROM produtos p WHERE familia > 0 AND NOT EXISTS (SELECT 1 FROM grupos g WHERE g.grupo=p.grupo AND g.classe=p.classe AND g.familia=p.familia) LIMIT 1");
if (orfao) {
  assert.ok((await g.alterarProduto(orfao.id, prod, AUTOR)).ok); // código sem nome não impede alterar o resto
  assert.ok((await gru.nomearGrupo(orfao.c, "Ganhou nome", AUTOR)).ok);
}
const zz = await Promise.all([1, 2].map(() => gru.criarUnidade("zz9", 2, AUTOR)));
assert.equal(zz.filter((x) => x.ok).length, 1);
for (const [u, casas] of [["", 0], ["1A", 0], ["ABCD", 0], ["Q", 4], ["Q", Number.NaN]] as const) assert.equal((await gru.criarUnidade(u, casas, AUTOR)).ok, false);
assert.ok((await gru.alterarCasas("ZZ9", 3, AUTOR)).ok);
assert.ok((await g.alterarProduto(cod + 1, { ...prod, unidade: "ZZ9" }, AUTOR)).ok);
assert.equal((await gru.excluirUnidade("ZZ9", AUTOR)).ok, false);
assert.equal((await gru.alterarCasas("KG", 2, AUTOR)).ok, false);
assert.ok((await g.alterarProduto(cod + 1, prod, AUTOR)).ok);
assert.ok((await gru.excluirUnidade("ZZ9", AUTOR)).ok);
passo("grupos e unidades: numeração, nome, uso no produto e exclusão só sem uso");

// clientes
const ficha = {
  nome: " Cliente  de teste ", fantasia: "Teste", cnpj: "12.ABC.345/01DE-35", inscricao: "", endereco: "Rua A", bairro: "",
  cidade: "Brasilia", uf: "df", cep: "70000-000", telefone1: "(61) 3333-4444", telefone2: "", aceitarRepetido: false,
};
const novos = await Promise.all([1, 2, 3].map(() => criarCliente({ ...ficha, cnpj: "" }, AUTOR)));
assert.equal(new Set(novos.map((x) => x.id)).size, 3);
await c.query("UPDATE clientes SET cnpj = NULL WHERE cnpj = '12ABC34501DE35'");
const cl = await criarCliente(ficha, AUTOR);
assert.ok(cl.ok, cl.erro);
const lidoCli = await ler.obterCliente(cl.id!);
assert.deepEqual(
  [lidoCli.nome, lidoCli.cnpj, lidoCli.uf, lidoCli.cep, lidoCli.telefone1, lidoCli.fantasia],
  ["Cliente de teste", "12ABC34501DE35", "DF", "70000000", "6133334444", "Teste"],
);
const igual = await criarCliente(ficha, AUTOR);
assert.deepEqual([igual.ok, igual.repetido], [false, true]);
assert.ok((await criarCliente({ ...ficha, aceitarRepetido: true }, AUTOR)).ok);
for (const troca of [{ nome: " " }, { cnpj: "123" }, { uf: "D1" }, { cep: "123" }])
  assert.equal((await alterarCliente(cl.id!, { ...ficha, ...troca }, AUTOR)).ok, false);
assert.ok((await alterarCliente(cl.id!, { ...ficha, cidade: "Goiania" }, AUTOR)).ok);
assert.equal((await ler.obterCliente(cl.id!)).cidade, "Goiania");
assert.equal((await alterarCliente(99_999_999, ficha, AUTOR)).ok, false);
passo("clientes: número único, documento conferido e repetido avisado");

// compras
const compra = {
  fornecedorId: 1, fornecedorNovo: "", dataPedido: dia, dataEntrega: dia, observacao: "",
  itens: [{ produtoId: poli, quantidade: 100, valorUnitario: 9.5 }],
};
const doTeste = await Promise.all([1, 2, 3].map(() => compras.criarCompra(compra, AUTOR)));
assert.equal(new Set(doTeste.map((x) => x.numero)).size, 3);
const nc = doTeste[0].numero!;
const fornNovo = `Fornecedor ${Date.now()}`;
assert.ok((await compras.criarCompra({ ...compra, fornecedorId: 0, fornecedorNovo: fornNovo }, AUTOR)).ok);
assert.equal((await um("SELECT count(*)::int n FROM fornecedores WHERE nome=$1", fornNovo)).n, 1);
for (const troca of [
  { fornecedorId: 0 }, { itens: [] }, { itens: [compra.itens[0], compra.itens[0]] }, { dataEntrega: "2000-01-01" },
  { itens: [{ ...compra.itens[0], quantidade: 0 }] },
]) assert.equal((await compras.criarCompra({ ...compra, ...troca }, AUTOR)).ok, false);
const chega = { produtoId: poli, documento: "NF", numero: "77", quantidade: 40, valor: 380, data: dia };
const sc = await saldo();
const situacao = async () => { const { pedido } = (await compras.obterCompra(nc))!; return [pedido.situacao, pedido.itens[0].falta]; };
assert.deepEqual(await situacao(), ["Aberto", 100]);
assert.ok((await compras.receberCompra(nc, chega, AUTOR)).ok);
assert.deepEqual(await situacao(), ["Recebido em parte", 60]);
assert.equal(await saldo(), Number((sc + 40).toFixed(3)));
assert.ok((await compras.receberCompra(nc, { ...chega, quantidade: 60 }, AUTOR)).ok);
assert.deepEqual(await situacao(), ["Recebido", 0]);
for (const m of (await compras.obterCompra(nc))!.entradas) assert.ok((await g.estornarMovimento(m.id, AUTOR)).ok);
assert.deepEqual(await situacao(), ["Aberto", 100]);
assert.equal(await saldo(), sc);
assert.ok((await compras.encerrarCompra(nc, true, AUTOR)).ok);
assert.equal((await compras.receberCompra(nc, chega, AUTOR)).ok, false);
assert.equal((await compras.receberCompra(doTeste[1].numero!, { ...chega, produtoId: pig }, AUTOR)).ok, false);
assert.equal((await compras.receberCompra(5020, chega, AUTOR)).ok, false); // pedido do sistema antigo
passo("compras: pedido, recebimento em partes, desfazer e encerrar");

// fornecedores
const fichaF = {
  nome: `Fornecedor  B ${Date.now()}`, cnpj: "", inscricao: "", contato: "Ana", telefone: "(61) 3333-4444", email: "a@b.com",
  endereco: "", cidade: "", uf: "go", cep: "", observacao: "", ativo: true,
};
const fs = await Promise.all([1, 2, 3].map((n) => forn.criarFornecedor({ ...fichaF, nome: `${fichaF.nome} ${n}` }, AUTOR)));
assert.equal(new Set(fs.map((x) => x.id)).size, 3);
const mesmos = await Promise.all([1, 2].map(() => forn.criarFornecedor(fichaF, AUTOR)));
assert.equal(mesmos.filter((x) => x.ok).length, 1);
const idF = mesmos.find((x) => x.ok)!.id!;
const lidoF = (await forn.obterFornecedor(idF))!.fornecedor;
assert.deepEqual([lidoF.nome, lidoF.telefone, lidoF.uf, lidoF.ativo], [fichaF.nome.replace("  ", " "), "6133334444", "GO", true]);
for (const troca of [{ nome: "" }, { cnpj: "123" }, { email: "x" }, { uf: "1" }, { cep: "1" }, { nome: `${fichaF.nome} 1` }])
  assert.equal((await forn.alterarFornecedor(idF, { ...fichaF, ...troca }, AUTOR)).ok, false);
await c.query("UPDATE fornecedores SET cnpj = NULL WHERE cnpj = '11222333000181'");
assert.ok((await forn.alterarFornecedor(idF, { ...fichaF, cnpj: "11.222.333/0001-81", ativo: false }, AUTOR)).ok);
assert.equal((await forn.alterarFornecedor(fs[0].id!, { ...fichaF, nome: `${fichaF.nome} 1`, cnpj: "11222333000181" }, AUTOR)).ok, false);
assert.ok(!(await forn.fornecedoresAtivos()).some((x) => x.id === idF));
assert.ok((await forn.listarFornecedores()).some((x) => x.id === idF && !x.ativo));
assert.ok((await forn.obterFornecedor(1))!.entradas.length > 0);
const entradaF = { ...nota, fornecedorId: fs[1].id!, numero: "FORN1" };
const ultima = async () => (await forn.listarFornecedores()).find((x) => x.id === fs[1].id)!.ultimaEntrada;
assert.ok((await g.registrarEntrada(entradaF, AUTOR)).ok);
assert.equal(await ultima(), dia);
await g.estornarMovimento((await forn.obterFornecedor(fs[1].id!))!.entradas[0].id, AUTOR);
assert.deepEqual([await ultima(), (await forn.obterFornecedor(fs[1].id!))!.entradas.length], [null, 0]); // desfeita não conta
passo("fornecedores: número e nome únicos, documento conferido e desativado fora das listas");

// horas pelo QR
const eh = (await g.criarEncomenda(base, AUTOR)).id!;
const HORA = 3_600_000;
const t0 = Date.now() - 100 * HORA;
const le = (h: number, maq = 1) => horas.registrarLeitura(eh, maq, AUTOR, new Date(t0 + h * HORA));
const duplas = await Promise.all([le(0), le(0.001), le(0.002)]);
assert.deepEqual(duplas.map((x) => x.leitura).sort(), ["inicio", "repetida", "repetida"]);
assert.equal((await le(0.5, 4)).leitura, "inicio"); // outra máquina, ao mesmo tempo
const fins = await Promise.all([le(1.5), le(1.501)]);
assert.deepEqual(fins.map((x) => x.leitura).sort(), ["fim", "repetida"]);
const consumoH = await um("SELECT count(*)::int n, sum(quantidade)::float8 q FROM consumos WHERE encomenda_id=$1 AND produto_id=1", eh);
assert.equal(consumoH.n, 1);
assert.ok(Math.abs(consumoH.q - 1.5) <= 0.01);
assert.ok((await ler.obterPlanilha(eh)).resumo.direto > 0);
assert.equal((await le(2)).leitura, "inicio");
await g.atualizarEstadoEncomenda(eh, 6, AUTOR); // ficou pronta com a máquina ainda aberta
assert.equal((await le(3)).leitura, "fim");
assert.equal((await le(4)).ok, false);
await g.atualizarEstadoEncomenda(eh, 2, AUTOR);
const longa = await le(30, 4); // esqueceram de ler no fim
assert.equal(longa.leitura, "conferir");
assert.equal((await horas.fecharComHoras(longa.apontamentoId!, 500, AUTOR)).ok, false);
assert.ok((await horas.fecharComHoras(longa.apontamentoId!, 8.25, AUTOR)).ok);
assert.equal((await horas.fecharComHoras(longa.apontamentoId!, 1, AUTOR)).ok, false);
const canc = await Promise.all([1, 2].map(() => horas.cancelarHoras(longa.apontamentoId!, AUTOR)));
assert.equal(canc.filter((x) => x.ok).length, 1);
const liquido = await um("SELECT sum(CASE operacao WHEN 2 THEN quantidade ELSE -quantidade END)::float8 q FROM movimentos_estoque WHERE encomenda_id=$1 AND produto_id=4", eh);
assert.equal(liquido.q, 0);
assert.equal((await horas.registrarLeitura(eh, 9, AUTOR)).ok, false);
assert.equal((await horas.registrarLeitura(99_999_999, 1, AUTOR)).ok, false);
passo("horas: início, fim, leitura repetida, esquecida e cancelada");

// perda, contagem e cartão
const p0 = await saldo();
const perda = { produtoId: poli, quantidade: 1.5, data: dia, motivo: "molhou" };
assert.ok((await est.registrarPerda(perda, AUTOR)).ok);
for (const troca of [{ motivo: " " }, { quantidade: 0 }, { quantidade: p0 + 1 }, { data: "2999-01-01" }, { produtoId: 0 }])
  assert.equal((await est.registrarPerda({ ...perda, ...troca }, AUTOR)).ok, false);
const p1 = Number((p0 - 1.5).toFixed(3));
assert.equal(await saldo(), p1);
const conta = (contado: number, saldoVisto: number) => est.registrarContagem([{ produtoId: poli, contado, saldoVisto }], "", AUTOR);
const duas = await Promise.all([conta(p1 + 10, p1), conta(p1 + 20, p1)]); // a segunda viu um saldo que já mudou
assert.deepEqual([duas.filter((x) => x.ajustados === 1).length, duas.filter((x) => x.mudaram?.length === 1).length], [1, 1]);
const p2 = await saldo();
assert.equal((await conta(p2, p2)).iguais, 1);
assert.ok((await conta(0, p2)).ok);
assert.equal(await saldo(), 0);
for (const ruim of [-1, Number.NaN]) assert.equal((await conta(ruim, 0)).ok, false);
const cartao = (await est.cartaoDoProduto(poli, dia))!;
assert.deepEqual(cartao.movimentos.slice(0, 3).map((m) => [m.nome, m.saldo]), [["Ajuste a menos", 0], ["Ajuste a mais", p2], ["Perda", p1]]);
for (const m of cartao.movimentos.slice(0, 3)) assert.ok((await g.estornarMovimento(m.id, AUTOR)).ok);
assert.equal(await saldo(), p0);
const consumoDaFabrica = await um("SELECT id FROM movimentos_estoque WHERE encomenda_id=$1 AND produto_id=$2 AND legado_dia IS NULL LIMIT 1", id, poli);
assert.equal((await g.estornarMovimento(Number(consumoDaFabrica.id), AUTOR)).ok, false);
assert.ok((await est.movimentoDoDia(dia)).totais.some((t) => t.nome === "Perda"));
passo("estoque: perda, contagem, duas contagens juntas, cartão e desfazer");

// extrusoras
const nova_ = { id: 77, larguraMin: 0, larguraMax: 500, kgPorHora: 40, refileLateral: true, refileCentral: true, corona: true, resinas: ["PEBD"] };
await c.query("DELETE FROM extrusora_cargas WHERE extrusora_id=77; DELETE FROM extrusora_resinas WHERE extrusora_id=77; DELETE FROM extrusoras WHERE id=77");
assert.ok((await ext.salvarExtrusora(nova_, true, AUTOR)).ok);
assert.equal((await ext.salvarExtrusora(nova_, true, AUTOR)).ok, false);
assert.ok((await ext.salvarExtrusora({ ...nova_, kgPorHora: 50 }, false, AUTOR)).ok);
for (const troca of [{ resinas: [] }, { kgPorHora: 0 }, { larguraMin: 600 }, { id: 0 }])
  assert.equal((await ext.salvarExtrusora({ ...nova_, ...troca }, false, AUTOR)).ok, false);
await g.atualizarEstadoEncomenda(id, 2, AUTOR);
const servico = { guia: id, extrusoraId: 77, kg: 100, data: dia };
assert.ok((await ext.telaDeExtrusoras()).semMaquina.some((x) => x.id === id && x.kg > 0));
const cargas = await Promise.all([1, 2].map(() => ext.darCarga(servico, AUTOR)));
assert.equal(cargas.filter((x) => x.ok).length, 1);
const fila = async () => (await ext.telaDeExtrusoras()).maquinas.find((m) => m.id === 77)!.carga;
assert.equal(await fila(), 2);
await g.atualizarEstadoEncomenda(id, 3, AUTOR); // passou da extrusão: sai sozinha
assert.equal(await fila(), 0);
await g.atualizarEstadoEncomenda(id, 2, AUTOR);
assert.ok((await ext.tirarCarga(77, id, AUTOR)).ok);
assert.ok((await ext.darCarga({ ...servico, kg: 25 }, AUTOR)).ok);
assert.equal(await fila(), 0.5);
assert.ok((await ext.darBaixa(77, id, AUTOR)).ok);
assert.equal((await ext.darBaixa(77, id, AUTOR)).ok, false);
assert.equal(await fila(), 0);
assert.equal((await ext.relatorioDasExtrusoras(dia, dia)).totais.find((t) => t.extrusoraId === 77)!.kgFeitos, 25);
passo("extrusoras: cadastro, fila, baixa e saída automática");

// fechamento da planilha
const semanaAtual = async () => {
  const t = await fec.telaDeFechamento();
  const d = await listarDcp({ ini: t.semana, fim: t.semana, ano: t.ano });
  return { t, s: d.semanas[0] ?? { numGS: 0, totalLP: 0, subtotal: 0 }, rel: (await obterRelatorio({ dini: dia, dfim: dia })).totalGeral };
};
await c.query("DELETE FROM fechamentos");
assert.ok((await g.registrarProducao({ id: ent, quantidade: 9, data: dia, concluida: false }, AUTOR)).ok);
await g.atualizarEstadoEncomenda(ent, 5, AUTOR);
const f0 = await semanaAtual();
const aberta = f0.t.abertas.find((x) => x.id === ent);
assert.ok(aberta && aberta.vendaCentavos > 0, "a encomenda produzida no teste deveria esperar fechamento");
const fechou = await Promise.all([1, 2].map(() => fec.fecharPlanilha(ent, AUTOR)));
assert.equal(fechou.filter((x) => x.ok).length, 1);
assert.equal((await um("SELECT estado FROM encomendas WHERE id=$1", ent)).estado, 6);
const f1 = await semanaAtual();
assert.equal(f1.s.numGS, f0.s.numGS + 1);
assert.equal(Math.round(100 * (f1.s.totalLP - f0.s.totalLP)), aberta.resultadoCentavos);
const perdaDela = Math.min(0, aberta.resultadoCentavos);
assert.equal(Math.round(100 * (f1.s.subtotal - f0.s.subtotal)), perdaDela);
assert.equal(Math.round(100 * (f1.rel - f0.rel)), perdaDela);
assert.ok(!f1.t.abertas.some((x) => x.id === ent));
assert.ok((await fec.reabrirPlanilha(ent, AUTOR)).ok);
assert.equal((await fec.reabrirPlanilha(ent, AUTOR)).ok, false);
assert.equal((await um("SELECT estado FROM encomendas WHERE id=$1", ent)).estado, 5);
const { encomenda_numero: antiga } = await um("SELECT h.encomenda_numero FROM prejuizos_historico h JOIN encomendas e ON e.id=h.encomenda_numero AND h.data>=e.data_pedido LIMIT 1");
assert.equal((await fec.fecharPlanilha(antiga, AUTOR)).ok, false);
passo("fechamento: uma vez só, soma na semana e nos relatórios, reabre e recusa as do sistema antigo");

const a = await um("SELECT count(*)::int n, count(DISTINCT acao)::int acoes FROM auditoria WHERE autor=$1", AUTOR);
assert.equal(a.acoes, 36);
passo(`auditoria: ${a.n} registros, só do que foi gravado`);
await c.end();
process.exit(0);
