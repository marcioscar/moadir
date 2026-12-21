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
import { PERDA } from "../regras/movimento.ts";
import { calcularConsumo } from "../regras/estoque.ts";
import { UNIDADE_HORA } from "../regras/horas.ts";
import { calcularGuia, type PesosGuia } from "../regras/guia.ts";
import { indiceDoPreco, precoDoIndice } from "../regras/precos.ts";
import { familiaEscolhida } from "./grupos.server.ts";
import { hoje } from "./hoje.server.ts";
import {
  auditar, casasDaUnidade, centavos, comCasas, dataDoMovimento, dataValida, fatorEm, gravar, inteiro,
  lerContador, num, quantidadeDoMovimento, Recusa, salvarContador, textoOuNulo, type Gravado, type Tx,
} from "./transacao.server.ts";
import {
  clientes, consumos, encomendas, fatoresSemana, fornecedores, guiaItens, guias,
  movimentosEstoque, produtoFornecedores, produtos, unidades,
} from "./schema.ts";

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
    const escolhido = p.grupo ? await familiaEscolhida(tx, p.grupo) : null;
    const [modelo] = p.modeloId
      ? await tx.select().from(produtos).where(eq(produtos.id, inteiro(p.modeloId)))
      : [];
    const classificacao = escolhido ?? (modelo && { grupo: modelo.grupo, classe: modelo.classe, familia: modelo.familia });
    if (!classificacao) throw new Recusa("escolha o grupo do produto");
    const [novo] = await tx
      .insert(produtos)
      .values({
        id, ...campos,
        ...classificacao,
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
    const atual = `${antes.grupo ?? 0}.${antes.classe ?? 0}.${antes.familia ?? 0}`;
    const grupo = p.grupo && p.grupo !== atual ? await familiaEscolhida(tx, p.grupo) : {};
    const [depois] = await tx.update(produtos).set({ ...campos, ...grupo }).where(eq(produtos.id, id)).returning();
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

export async function travarEncomenda(tx: Tx, id: number) {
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
export const lancarConsumo = (p: LancarConsumoParams, autor: string): Promise<LancarConsumoResposta> =>
  gravar((tx) => consumir(tx, p, autor));

/** `mesmoPronta`: horas de máquina começadas antes de a encomenda ficar pronta ainda entram. */
export async function consumir(tx: Tx, p: LancarConsumoParams, autor: string, mesmoPronta = false) {
  const e = await travarEncomenda(tx, p.id);
  const [prod] = await tx.select().from(produtos).where(eq(produtos.id, p.produtoId)).for("update");
  if (!prod) throw new Recusa("produto nao encontrado");
  const casas = await casasDaUnidade(tx, prod.unidade);
  const data = dataValida(p.data) ?? hoje();
  const r = calcularConsumo({
    estadoEncomenda: mesmoPronta ? 0 : e.estado, operacao: p.tipo,
    // hora de máquina não é material guardado: o saldo dela não limita o lançamento
    exigeSaldo: prod.unidade !== UNIDADE_HORA, quantidade: num(p.quantidade), unidade: prod.unidade, casas,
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
  const [consumo] = await tx.insert(consumos).values({
    ...item, encomendaNumero: e.id, encomendaId: e.id, sequencia, data, operacao: p.tipo, requisicao,
    unidade: prod.unidade, quantidade, movimentoId: mov.id,
  }).returning({ id: consumos.id });
  await auditar(tx, autor, "consumo.lancar", `${e.id}/${sequencia}`,
    { produto: prod.id, saldo: prod.saldoDisponivel },
    { produto: prod.id, saldo: saldoDisponivel, tipo: p.tipo, quantidade, valorCentavos: r.valorCentavos });
  return { ok: true, seq: sequencia, valorCentavos: r.valorCentavos, consumoId: consumo.id };
}

// ── Produção pronta, entrega e entrada de material ───────────────────────────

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
export const registrarEntrada = (p: Entrada, autor: string) => gravar((tx) => darEntrada(tx, p, autor));

export type Entrada = {
  produtoId: number; fornecedorId: number; documento: string; numero: string;
  quantidade: number; valor: number; data: string;
};

export async function darEntrada(tx: Tx, p: Entrada, autor: string, pedidoNumero?: number): Promise<Gravado> {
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
    ipiCentavos: ipiCentavos(valorCentavos, prod.classifFiscal, prod.tributaIpi), fornecedorId: forn.id, pedidoNumero,
  });
  await auditar(tx, autor, "estoque.entrada", prod.id,
    { saldo: prod.saldoDisponivel }, { saldo: saldoDisponivel, quantidade, valorCentavos, fornecedor: forn.id, data });
  return { ok: true };
}

/** Desfaz produção, entrega ou entrada lançada pelo site, gravando o movimento contrário. */
export async function estornarMovimento(movimentoId: number, autor: string) {
  return gravar(async (tx): Promise<Gravado> => {
    const porId = () => tx.select().from(movimentosEstoque).where(eq(movimentosEstoque.id, inteiro(movimentoId)));
    const [achado] = await porId();
    if (!achado) throw new Recusa("lancamento nao encontrado");
    if (achado.legadoDia !== null) throw new Recusa("lancamento do sistema antigo nao pode ser desfeito");
    // entrada, perda e ajuste; o consumo da fábrica se corrige com devolução
    const deMaterial =
      achado.itemTipo === "P" && [ENTRADA, SAIDA, PERDA].includes(achado.operacao) && achado.encomendaNumero === null;
    const daEncomenda = achado.itemTipo === "E" && (achado.operacao === ENTRADA || achado.operacao === SAIDA);
    if (!deMaterial && !daEncomenda) throw new Recusa("este lancamento nao pode ser desfeito aqui");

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
      ipiCentavos: achado.ipiCentavos, fornecedorId: achado.fornecedorId, pedidoNumero: achado.pedidoNumero, estornoDe: achado.id,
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
