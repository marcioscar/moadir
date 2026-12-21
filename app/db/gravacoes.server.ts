// Gravações do site no PostgreSQL. Cada uma roda numa transação e deixa registro de
// quem fez em `auditoria`: ou grava tudo, ou nada.
import { eq, max, sql, sum } from "drizzle-orm";
import type {
  EncomendaResposta, EstadoAtualizacao, GuiaServicoSalvarResposta, LancarConsumoParams,
  LancarConsumoResposta, NovaEncomendaParams, SalvarGuiaServicoParams, SalvarProdutoParams,
  SalvarProdutoResposta,
} from "../lib/api.ts";
import { paraBruto } from "../regras/decimal.ts";
import {
  ENTRADA, ENTREGUE_PARTE, ESTORNO_ENTRADA, ESTORNO_SAIDA, estadoAposEntrega, estadoAposEstorno,
  estadoAposProducao, ipiCentavos, PRODUZIDA, SAIDA, valorDaQuantidade,
} from "../regras/entrega.ts";
import { calcularConsumo } from "../regras/estoque.ts";
import { calcularGuia, type PesosGuia } from "../regras/guia.ts";
import { fatorOuBase, indiceDoPreco, precoDoIndice } from "../regras/precos.ts";
import { semanaDaData } from "../regras/semana.ts";
import { banco } from "./cliente.server.ts";
import { hoje } from "./hoje.server.ts";
import {
  auditoria, clientes, consumos, encomendas, fatoresSemana, fornecedores, guiaItens, guias,
  movimentosEstoque, parametros, produtoFornecedores, produtos, unidades,
} from "./schema.ts";

type Tx = Parameters<Parameters<ReturnType<typeof banco>["transaction"]>[0]>[0];

/** Recusa por regra de negócio: desfaz a transação e vira mensagem na tela. */
class Recusa extends Error {}

async function gravar<T extends { ok: boolean; erro?: string }>(acao: (tx: Tx) => Promise<T>): Promise<T> {
  try {
    return await banco().transaction(acao);
  } catch (e) {
    if (e instanceof Recusa) return { ok: false, erro: e.message } as T;
    throw e;
  }
}

const auditar = (tx: Tx, autor: string, acao: string, chave: string | number, antes: unknown, depois: unknown) =>
  tx.insert(auditoria).values({ autor, acao, chave: String(chave), antes: antes ?? null, depois: depois ?? null });

/** Campo numérico vazio ou inválido vale 0, como sempre valeu nestas telas. */
const num = (v: number) => (Number.isFinite(v) ? v : 0);
const inteiro = (v: number) => Math.trunc(num(v));
const centavos = (reais: number) => paraBruto(num(reais), 2);
const comCasas = (v: number, casas: number) => paraBruto(num(v), casas) / 10 ** casas;
const textoOuNulo = (s: string) => s.trim() || null;

function dataValida(s: string | undefined): string | null {
  if (!s || !/^\d{4}-\d\d-\d\d$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s) ? s : null;
}

async function casasDaUnidade(tx: Tx, codigo: string): Promise<number> {
  const [u] = await tx.select().from(unidades).where(eq(unidades.codigo, codigo));
  if (!u) throw new Recusa("unidade nao cadastrada");
  return u.casas;
}

async function fatorEm(tx: Tx, data: string): Promise<number> {
  const [f] = await tx.select().from(fatoresSemana).where(eq(fatoresSemana.semana, semanaDaData(data).chave));
  return fatorOuBase(f?.fator);
}

/** Lê um contador travando a linha: dois pedidos ao mesmo tempo não pegam o mesmo número. */
async function lerContador(tx: Tx, chave: string): Promise<number> {
  const [p] = await tx.select().from(parametros).where(eq(parametros.chave, chave)).for("update");
  if (!p) throw new Error(`Contador ${chave} não existe`);
  return Number(p.valor);
}
const salvarContador = (tx: Tx, chave: string, valor: number) =>
  tx.update(parametros).set({ valor: String(valor) }).where(eq(parametros.chave, chave));

// ── Fator da semana ──────────────────────────────────────────────────────────

export async function definirFator(semana: string, valor: number, autor: string) {
  return gravar(async (tx): Promise<{ ok: boolean; semana?: string; fator?: number; erro?: string }> => {
    if (!/^\d{4}$/.test(semana)) throw new Recusa("Semana invalida (use formato AASS: 4 digitos)");
    const fator = inteiro(valor);
    if (fator < 1) throw new Recusa("Valor deve ser maior que zero");
    const [antes] = await tx.select().from(fatoresSemana).where(eq(fatoresSemana.semana, semana)).for("update");
    await tx
      .insert(fatoresSemana)
      .values({ semana, fator })
      .onConflictDoUpdate({ target: fatoresSemana.semana, set: { fator } });
    await auditar(tx, autor, "fator.definir", semana, antes, { semana, fator });
    return { ok: true, semana: `${semana.slice(0, 2)}/${semana.slice(2)}`, fator };
  });
}

// ── Produtos ─────────────────────────────────────────────────────────────────

/** Campos do formulário → colunas. O preço digitado é o de hoje; grava-se o índice. */
async function camposDoProduto(tx: Tx, p: SalvarProdutoParams) {
  const descricao = p.descricao.trim();
  if (!descricao) throw new Recusa("descricao obrigatoria");
  const unidade = p.unidade.trim().toUpperCase();
  await casasDaUnidade(tx, unidade);
  const fator = await fatorEm(tx, hoje());
  const local = p.local.replace(/[-. ]/g, "").toUpperCase();
  return {
    descricao, unidade,
    indiceCusto: indiceDoPreco(num(p.custo), fator),
    indiceVenda: indiceDoPreco(num(p.venda), fator),
    local: `${local}0000`.slice(0, 4),
    peso: comCasas(p.peso, 1),
    origem: textoOuNulo(p.origem),
    classifFiscal: textoOuNulo(p.classifFiscal.toUpperCase()),
    tributaIpi: p.tributadoIpi.toUpperCase() === "S",
  };
}

export async function criarProduto(
  p: SalvarProdutoParams & { codigo: number; modeloId?: number },
  autor: string,
) {
  return gravar(async (tx): Promise<SalvarProdutoResposta> => {
    const id = inteiro(p.codigo);
    if (id <= 0) throw new Recusa("codigo invalido");
    const campos = await camposDoProduto(tx, p);
    const [modelo] = p.modeloId
      ? await tx.select().from(produtos).where(eq(produtos.id, inteiro(p.modeloId)))
      : [];
    const [novo] = await tx
      .insert(produtos)
      .values({
        id, ...campos,
        grupo: modelo?.grupo ?? 1, classe: modelo?.classe ?? 1, familia: modelo?.familia ?? 1,
        pontoMinimo: modelo?.pontoMinimo, pontoPedido: modelo?.pontoPedido, pontoMaximo: modelo?.pontoMaximo,
        embalagem: modelo?.embalagem, faixaDesconto: modelo?.faixaDesconto,
      })
      .onConflictDoNothing()
      .returning();
    if (!novo) throw new Recusa("codigo ja cadastrado");
    await auditar(tx, autor, "produto.criar", id, null, novo);
    return { ok: true, id };
  });
}

export async function alterarProduto(id: number, p: SalvarProdutoParams, autor: string) {
  return gravar(async (tx): Promise<SalvarProdutoResposta> => {
    const [antes] = await tx.select().from(produtos).where(eq(produtos.id, id)).for("update");
    if (!antes) throw new Recusa("produto nao encontrado");
    const campos = await camposDoProduto(tx, p);
    const [depois] = await tx.update(produtos).set(campos).where(eq(produtos.id, id)).returning();
    await auditar(tx, autor, "produto.alterar", id, antes, depois);
    return { ok: true, id };
  });
}

// ── Encomendas ───────────────────────────────────────────────────────────────

/** Os nomes prN vêm do registro antigo; o formulário ainda os usa. */
async function camposDaEncomenda(tx: Tx, p: NovaEncomendaParams) {
  const produto = p.pr1.trim();
  if (!produto) throw new Recusa("produto obrigatorio");
  const unidade = p.pr2.trim().toUpperCase();
  const casas = await casasDaUnidade(tx, unidade);
  const clienteId = inteiro(p.pr3);
  const [cliente] = await tx.select({ id: clientes.id }).from(clientes).where(eq(clientes.id, clienteId));
  if (!cliente) throw new Recusa("cliente nao cadastrado");
  const dataPedido = dataValida(p.pr4);
  if (!dataPedido) throw new Recusa("data do pedido invalida");
  return {
    produto, unidade, clienteId, dataPedido,
    quantidade: comCasas(p.pr5, casas),
    aceitaAprox: p.pr6 !== "N",
    embalagem: String(num(p.pr9)),
    custoCentavos: centavos(p.pr10), vendaCentavos: centavos(p.pr11), orcadoCentavos: centavos(p.pr12),
    local: textoOuNulo(p.pr13), peso: comCasas(p.pr14, 1), origem: textoOuNulo(p.pr15),
    classifFiscal: textoOuNulo(p.pr16), tributaIpi: p.pr17 === "S",
    comissaoPct: inteiro(p.pr23), diasPrazo: inteiro(p.pr24), icmsPct: inteiro(p.pr25),
  };
}

export async function criarEncomenda(p: NovaEncomendaParams, autor: string) {
  return gravar(async (tx): Promise<EncomendaResposta> => {
    const campos = await camposDaEncomenda(tx, p);
    const ultima = await lerContador(tx, "ultima_encomenda");
    // Pula número que já teve guia ou consumo, mesmo de encomenda excluída: senão a
    // encomenda nova nasceria com o material da antiga.
    const { rows } = await tx.execute<{ id: number }>(sql`
      SELECT n AS id FROM generate_series(${ultima + 1}::int, ${ultima + 100_000}::int) n
      WHERE NOT EXISTS (SELECT 1 FROM encomendas WHERE id = n)
        AND NOT EXISTS (SELECT 1 FROM guias WHERE numero = n)
        AND NOT EXISTS (SELECT 1 FROM consumos WHERE encomenda_numero = n)
      ORDER BY n LIMIT 1`);
    const id = rows[0].id;
    const [nova] = await tx.insert(encomendas).values({ id, ...campos }).returning();
    await salvarContador(tx, "ultima_encomenda", id);
    await auditar(tx, autor, "encomenda.criar", id, null, nova);
    return { ok: true, id };
  });
}

async function travarEncomenda(tx: Tx, id: number) {
  const [e] = await tx.select().from(encomendas).where(eq(encomendas.id, id)).for("update");
  if (!e) throw new Recusa("encomenda nao encontrada");
  return e;
}

export async function alterarEncomenda(id: number, p: NovaEncomendaParams, autor: string) {
  return gravar(async (tx): Promise<EncomendaResposta> => {
    const antes = await travarEncomenda(tx, id);
    const campos = await camposDaEncomenda(tx, p);
    const [depois] = await tx.update(encomendas).set(campos).where(eq(encomendas.id, id)).returning();
    await auditar(tx, autor, "encomenda.alterar", id, antes, depois);
    return { ok: true, id };
  });
}

export async function atualizarEstadoEncomenda(id: number, estado: number, autor: string) {
  return gravar(async (tx): Promise<EstadoAtualizacao> => {
    if (!Number.isInteger(estado) || estado < 0 || estado > 8) throw new Recusa("estado deve ser 0-8");
    const antes = await travarEncomenda(tx, id);
    await tx.update(encomendas).set({ estado }).where(eq(encomendas.id, id));
    await auditar(tx, autor, "encomenda.estado", id, { estado: antes.estado }, { estado });
    return { ok: true, id, estado };
  });
}

// ── Guia de serviço ──────────────────────────────────────────────────────────

export async function salvarGuiaServico(p: SalvarGuiaServicoParams, autor: string) {
  return gravar(async (tx): Promise<GuiaServicoSalvarResposta> => {
    const e = await travarEncomenda(tx, p.id);
    const casas = await casasDaUnidade(tx, e.unidade);
    const manual = p.modoPeso === "manual";
    const conferir = async (id: number, nome: string, vazio: string, grupo: string) => {
      if (id <= 0) throw new Recusa(vazio);
      const [x] = await tx.select().from(produtos).where(eq(produtos.id, id));
      if (!x) throw new Recusa(`${nome} nao encontrado`);
      if (!`${x.grupo}.${x.classe}.${x.familia}.`.startsWith(grupo))
        throw new Recusa(`produto de ${nome} com grupo invalido`);
    };
    await conferir(p.poliId, "polietileno", "polietileno base obrigatorio", "1.1.");
    await conferir(p.mistId, "mistura", "mistura obrigatoria", "1.1.");
    if (p.pigId > 0) await conferir(p.pigId, "pigmento", "", "1.3.13.");
    const misturaPct = 100 - num(p.poliPct) - num(p.pigPct);
    if (!manual && (misturaPct < 0 || misturaPct > 100))
      throw new Recusa("percentuais invalidos (soma deve ser 100)");

    const pesos: PesosGuia = manual
      ? {
          modo: "manual", polietilenoKg: num(p.poliPesoKg ?? 0), misturaKg: num(p.mistPesoKg ?? 0),
          pigmentoKg: num(p.pigPesoKg ?? 0),
        }
      : { modo: "pct", polietilenoPct: num(p.poliPct), pigmentoPct: num(p.pigPct) };
    const quantidadeBruta = paraBruto(e.quantidade, casas);
    const g = calcularGuia({
      produto: e.produto, quantidadeBruta, larguraDupla: p.larguraDupla, temPigmento: p.pigId > 0, pesos,
    });

    const [antes] = await tx.select().from(guias).where(eq(guias.numero, p.id)).for("update");
    let requisicao = antes?.requisicao;
    if (!requisicao) {
      requisicao = await lerContador(tx, "proxima_requisicao");
      await salvarContador(tx, "proxima_requisicao", requisicao + 1);
    }
    const comSanfona = p.sanfonaTipo === "L" || p.sanfonaTipo === "F";
    const campos = {
      encomendaId: p.id, clienteNumero: e.clienteId, clienteId: e.clienteId, dataPedido: e.dataPedido,
      dataEntrega: dataValida(p.dpe), quantidadeBruta,
      larguraMm: g.larguraMm, comprimentoMm: g.comprimentoMm, espessura: g.espessura, metros: g.metros,
      larguraExtrusaoMm: g.larguraExtrusaoMm,
      sanfonaTipo: comSanfona ? p.sanfonaTipo : null, sanfonaMm: comSanfona ? inteiro(p.sanfonaMm) : null,
      cintados: inteiro(p.cintados), pacotes: Number(/^\d+/.exec(e.embalagem ?? "")?.[0] ?? 0),
      solda: g.solda, impresso: g.impresso, vias: antes?.vias || 1,
      refile: ["C", "1", "2"].includes(p.refile ?? "") ? p.refile : null,
      tratamento: ["F", "FV"].includes(p.tratamento ?? "") ? p.tratamento : null,
      requisicao,
    };
    await tx
      .insert(guias)
      .values({ numero: p.id, ...campos })
      .onConflictDoUpdate({ target: guias.numero, set: campos });
    const itensAntes = await tx.delete(guiaItens).where(eq(guiaItens.guiaNumero, p.id)).returning();
    const itens = [
      { papel: "polietileno" as const, produtoId: p.poliId, pesoGramas: g.gramas.polietileno },
      { papel: "mistura" as const, produtoId: p.mistId, pesoGramas: g.gramas.mistura },
      { papel: "pigmento" as const, produtoId: p.pigId, pesoGramas: g.gramas.pigmento },
    ].filter((i) => i.produtoId > 0);
    await tx.insert(guiaItens).values(itens.map((i) => ({ guiaNumero: p.id, produtoNumero: i.produtoId, ...i })));
    await auditar(tx, autor, "guia.salvar", p.id, antes && { ...antes, itens: itensAntes }, { ...campos, itens });
    return { ok: true, id: p.id };
  });
}

// ── Consumo ──────────────────────────────────────────────────────────────────

/**
 * Baixa (ou devolve) o material, lança na encomenda e registra o movimento de estoque.
 * A API antiga não gravava o movimento, e o cartão de estoque deixava de bater.
 */
export async function lancarConsumo(p: LancarConsumoParams, autor: string) {
  return gravar(async (tx): Promise<LancarConsumoResposta> => {
    const e = await travarEncomenda(tx, p.id);
    const [prod] = await tx.select().from(produtos).where(eq(produtos.id, p.produtoId)).for("update");
    if (!prod) throw new Recusa("produto nao encontrado");
    const casas = await casasDaUnidade(tx, prod.unidade);
    const data = dataValida(p.data) ?? hoje();
    const r = calcularConsumo({
      estadoEncomenda: e.estado, operacao: p.tipo, quantidade: num(p.quantidade), unidade: prod.unidade, casas,
      saldoBruto: paraBruto(prod.saldoDisponivel, casas), indiceCusto: prod.indiceCusto,
      // custo do dia do lançamento: fica guardado e não muda quando o preço do material mudar
      fator: await fatorEm(tx, data),
    });
    if (!r.ok) throw new Recusa(r.erro);

    const quantidade = r.quantidadeBruta / 10 ** casas;
    const saldoDisponivel = r.saldoBruto / 10 ** casas;
    await tx.update(produtos).set({ saldoDisponivel }).where(eq(produtos.id, prod.id));
    const [{ ultima }] = await tx
      .select({ ultima: max(consumos.sequencia) })
      .from(consumos)
      .where(eq(consumos.encomendaNumero, e.id));
    const sequencia = (ultima ?? 0) + 1;
    const requisicao = p.reg ? String(inteiro(p.reg)) : null;
    const item = { itemTipo: "P" as const, itemNumero: prod.id, produtoId: prod.id };
    const [mov] = await tx
      .insert(movimentosEstoque)
      .values({
        ...item, data, operacao: p.tipo, documento: "RF", documentoNumero: requisicao, quantidade,
        encomendaNumero: e.id, encomendaId: e.id, valorCentavos: Math.abs(r.valorCentavos),
        custoCentavos: Math.abs(r.valorCentavos),
      })
      .returning({ id: movimentosEstoque.id });
    await tx.insert(consumos).values({
      ...item, encomendaNumero: e.id, encomendaId: e.id, sequencia, data, operacao: p.tipo, requisicao,
      unidade: prod.unidade, quantidade, movimentoId: mov.id,
    });
    await auditar(tx, autor, "consumo.lancar", `${e.id}/${sequencia}`,
      { produto: prod.id, saldo: prod.saldoDisponivel },
      { produto: prod.id, saldo: saldoDisponivel, tipo: p.tipo, quantidade, valorCentavos: r.valorCentavos });
    return { ok: true, seq: sequencia, valorCentavos: r.valorCentavos };
  });
}

// ── Produção pronta, entrega e entrada de material ───────────────────────────

export type Gravado = { ok: boolean; erro?: string };

/** Data de um movimento físico: precisa existir e não pode estar no futuro. */
function dataDoMovimento(s: string): string {
  const data = dataValida(s);
  if (!data) throw new Recusa("data invalida");
  if (data > hoje()) throw new Recusa("a data nao pode ser futura");
  return data;
}

function quantidadeDoMovimento(q: number, casas: number): number {
  const bruta = paraBruto(num(q), casas);
  if (bruta <= 0) throw new Recusa("quantidade deve ser maior que zero");
  return bruta;
}

/** Produto pronto entra no estoque da encomenda. Pode ser lançado em partes. */
export async function registrarProducao(
  p: { id: number; quantidade: number; data: string; concluida: boolean },
  autor: string,
) {
  return gravar(async (tx): Promise<Gravado> => {
    const e = await travarEncomenda(tx, p.id);
    if (e.estado > ENTREGUE_PARTE) throw new Recusa("encomenda ja entregue ou encerrada");
    const casas = await casasDaUnidade(tx, e.unidade);
    const data = dataDoMovimento(p.data);
    const bruta = quantidadeDoMovimento(p.quantidade, casas);
    const quantidade = bruta / 10 ** casas;
    const saldoDisponivel = (paraBruto(e.saldoDisponivel, casas) + bruta) / 10 ** casas;
    const estado = estadoAposProducao(e.estado, p.concluida);
    await tx.update(encomendas).set({ saldoDisponivel, estado }).where(eq(encomendas.id, e.id));
    await tx.insert(movimentosEstoque).values({
      data, operacao: ENTRADA, documento: "GS", documentoNumero: String(e.id), itemTipo: "E",
      itemNumero: e.id, acabadoId: e.id, quantidade,
      valorCentavos: valorDaQuantidade(e.vendaCentavos, bruta, casas),
    });
    await auditar(tx, autor, "estoque.producao", e.id,
      { estado: e.estado, saldo: e.saldoDisponivel }, { estado, saldo: saldoDisponivel, quantidade, data });
    return { ok: true };
  });
}

/** Saída do produto pronto para o cliente. */
export async function registrarEntrega(
  p: { id: number; quantidade: number; data: string; documento: string; faltaProduzir: boolean },
  autor: string,
) {
  return gravar(async (tx): Promise<Gravado> => {
    const e = await travarEncomenda(tx, p.id);
    if (e.estado !== PRODUZIDA && e.estado !== ENTREGUE_PARTE)
      throw new Recusa("registre primeiro a producao concluida");
    const casas = await casasDaUnidade(tx, e.unidade);
    const data = dataDoMovimento(p.data);
    const bruta = quantidadeDoMovimento(p.quantidade, casas);
    const saldoBruto = paraBruto(e.saldoDisponivel, casas) - bruta;
    if (saldoBruto < 0) throw new Recusa(`so ha ${e.saldoDisponivel} ${e.unidade} em estoque`);
    const quantidade = bruta / 10 ** casas;
    const saldoDisponivel = saldoBruto / 10 ** casas;
    const estado = estadoAposEntrega(saldoBruto + paraBruto(e.saldoReservado, casas), p.faltaProduzir);
    await tx.update(encomendas).set({ saldoDisponivel, estado }).where(eq(encomendas.id, e.id));
    const valorCentavos = valorDaQuantidade(e.vendaCentavos, bruta, casas);
    await tx.insert(movimentosEstoque).values({
      data, operacao: SAIDA, documento: "RE",
      // sem número, vale dia e mês, como já se fazia
      documentoNumero: p.documento.trim() || data.slice(8, 10) + data.slice(5, 7),
      itemTipo: "E", itemNumero: e.id, acabadoId: e.id, quantidade, valorCentavos,
      custoCentavos: valorCentavos, ipiCentavos: ipiCentavos(valorCentavos, e.classifFiscal, e.tributaIpi),
    });
    await auditar(tx, autor, "estoque.entrega", e.id,
      { estado: e.estado, saldo: e.saldoDisponivel }, { estado, saldo: saldoDisponivel, quantidade, data });
    return { ok: true };
  });
}

/** Material comprado ou transferido entra no estoque. Não mexe no custo do cadastro. */
export async function registrarEntrada(
  p: {
    produtoId: number; fornecedorId: number; documento: string; numero: string;
    quantidade: number; valor: number; data: string;
  },
  autor: string,
) {
  return gravar(async (tx): Promise<Gravado> => {
    const [prod] = await tx.select().from(produtos).where(eq(produtos.id, inteiro(p.produtoId))).for("update");
    if (!prod) throw new Recusa("produto nao encontrado");
    const [forn] = await tx.select().from(fornecedores).where(eq(fornecedores.id, inteiro(p.fornecedorId)));
    if (!forn) throw new Recusa("escolha o fornecedor");
    if (p.documento !== "NF" && p.documento !== "RE") throw new Recusa("documento invalido");
    const documentoNumero = p.numero.trim();
    if (p.documento === "NF" && !documentoNumero) throw new Recusa("informe o numero da nota");
    const casas = await casasDaUnidade(tx, prod.unidade);
    const data = dataDoMovimento(p.data);
    const bruta = quantidadeDoMovimento(p.quantidade, casas);
    const valorCentavos = centavos(p.valor);
    if (valorCentavos < 0) throw new Recusa("valor invalido");
    const quantidade = bruta / 10 ** casas;
    const saldoDisponivel = (paraBruto(prod.saldoDisponivel, casas) + bruta) / 10 ** casas;
    await tx.update(produtos).set({ saldoDisponivel, ultimoFornecedorId: forn.id }).where(eq(produtos.id, prod.id));
    await tx
      .insert(produtoFornecedores)
      .values({ produtoId: prod.id, fornecedorId: forn.id, ultimaCompra: data })
      .onConflictDoUpdate({
        target: [produtoFornecedores.produtoId, produtoFornecedores.fornecedorId],
        set: { ultimaCompra: sql`greatest(${produtoFornecedores.ultimaCompra}, excluded.ultima_compra)` },
      });
    const custoUnitario = precoDoIndice(prod.indiceCusto, await fatorEm(tx, data));
    await tx.insert(movimentosEstoque).values({
      data, operacao: ENTRADA, documento: p.documento,
      documentoNumero: documentoNumero || data.slice(8, 10) + data.slice(5, 7),
      itemTipo: "P", itemNumero: prod.id, produtoId: prod.id, quantidade, valorCentavos,
      custoCentavos: valorDaQuantidade(custoUnitario, bruta, casas),
      ipiCentavos: ipiCentavos(valorCentavos, prod.classifFiscal, prod.tributaIpi), fornecedorId: forn.id,
    });
    await auditar(tx, autor, "estoque.entrada", prod.id,
      { saldo: prod.saldoDisponivel }, { saldo: saldoDisponivel, quantidade, valorCentavos, fornecedor: forn.id, data });
    return { ok: true };
  });
}

/** Desfaz produção, entrega ou entrada lançada pelo site, gravando o movimento contrário. */
export async function estornarMovimento(movimentoId: number, autor: string) {
  return gravar(async (tx): Promise<Gravado> => {
    const porId = () => tx.select().from(movimentosEstoque).where(eq(movimentosEstoque.id, inteiro(movimentoId)));
    const [achado] = await porId();
    if (!achado) throw new Recusa("lancamento nao encontrado");
    if (achado.legadoDia !== null) throw new Recusa("lancamento do sistema antigo nao pode ser desfeito");
    const entradaDeMaterial = achado.itemTipo === "P" && achado.operacao === ENTRADA && achado.encomendaNumero === null;
    const daEncomenda = achado.itemTipo === "E" && (achado.operacao === ENTRADA || achado.operacao === SAIDA);
    if (!entradaDeMaterial && !daEncomenda) throw new Recusa("este lancamento nao pode ser desfeito aqui");

    // trava o item antes de conferir: dois cliques não desfazem duas vezes
    const e = daEncomenda ? await travarEncomenda(tx, achado.itemNumero) : null;
    const [prod] = e ? [] : await tx.select().from(produtos).where(eq(produtos.id, achado.itemNumero)).for("update");
    const [ja] = await tx.select().from(movimentosEstoque).where(eq(movimentosEstoque.estornoDe, achado.id));
    if (ja) throw new Recusa("lancamento ja desfeito");

    const item = e ?? prod;
    const casas = await casasDaUnidade(tx, item.unidade);
    const sinal = achado.operacao === ENTRADA ? -1 : 1;
    const saldoBruto = paraBruto(item.saldoDisponivel, casas) + sinal * paraBruto(achado.quantidade, casas);
    if (saldoBruto < 0) throw new Recusa("a quantidade ja saiu do estoque; desfaca a saida primeiro");
    const saldoDisponivel = saldoBruto / 10 ** casas;
    await tx.insert(movimentosEstoque).values({
      data: hoje(), operacao: achado.operacao === ENTRADA ? ESTORNO_ENTRADA : ESTORNO_SAIDA,
      documento: achado.documento, documentoNumero: achado.documentoNumero, itemTipo: achado.itemTipo,
      itemNumero: achado.itemNumero, produtoId: achado.produtoId, acabadoId: achado.acabadoId,
      quantidade: achado.quantidade, valorCentavos: achado.valorCentavos, custoCentavos: achado.custoCentavos,
      ipiCentavos: achado.ipiCentavos, fornecedorId: achado.fornecedorId, estornoDe: achado.id,
    });
    if (e) {
      const [{ entregue }] = await tx
        .select({
          entregue: sum(sql`CASE ${movimentosEstoque.operacao} WHEN 2 THEN ${movimentosEstoque.quantidade} WHEN 4 THEN -${movimentosEstoque.quantidade} ELSE 0 END`),
        })
        .from(movimentosEstoque)
        .where(eq(movimentosEstoque.acabadoId, e.id));
      const estado = estadoAposEstorno({
        estado: e.estado, saldoBruto, entregueBruto: paraBruto(Number(entregue ?? 0), casas),
      });
      await tx.update(encomendas).set({ saldoDisponivel, estado }).where(eq(encomendas.id, e.id));
    } else {
      await tx.update(produtos).set({ saldoDisponivel }).where(eq(produtos.id, prod.id));
    }
    await auditar(tx, autor, "estoque.estorno", achado.id, { saldo: item.saldoDisponivel }, { saldo: saldoDisponivel });
    return { ok: true };
  });
}
