// Leituras do site no PostgreSQL. Mesmos nomes, parâmetros e formatos de app/lib/api.ts,
// para uma fonte poder substituir a outra.
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lte, ne, sql, type SQL } from "drizzle-orm";
import type {
  ClienteDetalhe, ClientesResposta, ComposicaoItem, DcpResposta, Encomenda, EncomendaDetalhe,
  EncomendasResposta, FatoresResposta, GuiaServicoResposta, OrcamentoItemInput, OrcamentoResposta,
  PlanilhaCusto, Produto, ProdutoDetalhe, ProdutosResposta, RelatorioResposta, SemanaDcp,
} from "../lib/api.ts";
import { calcularItemOrcamento, PRODUTO_DO_MATERIAL } from "../regras/orcamento.ts";
import { calcularPlanilha } from "../regras/planilha.ts";
import { fatorOuBase, precoDoIndice } from "../regras/precos.ts";
import { semanaDaData } from "../regras/semana.ts";
import { banco } from "./cliente.server.ts";
import { hoje } from "./hoje.server.ts";
import {
  clientes, consumos, encomendas, fatoresSemana, fornecedores, guiaItens, guias, movimentosEstoque, parametros,
  prejuizosHistorico, prejuizosSemana, produtos, unidades,
} from "./schema.ts";

const ESTADOS = [
  "Na Fila", "Coordenacao", "UniEx", "UniFlexo", "UniCorte", "UniPac", "UniMat",
  "Entregue parte", "Entregue tudo",
];
const SEM_CLIENTE = "Excluido do Cadastro";

const reais = (centavos: number) => centavos / 100;
const bruto = (valor: number, casas: number) => Math.round(valor * 10 ** casas);
const dataBr = (iso: string) => iso.split("-").reverse().join("/");
/** "A000" → "A-0-00" */
const local = (s: string | null) => (s ? `${s.slice(0, 1)}-${s.slice(1, 2)}-${s.slice(2, 4)}` : "");
/** A embalagem é texto livre no cadastro; as telas usam só o número do começo. */
const numeroDaEmbalagem = (s: string | null) => Number(/^\d+(\.\d+)?/.exec(s ?? "")?.[0] ?? 0);
const contem = (coluna: SQL | typeof clientes.nome | typeof produtos.descricao, texto?: string) =>
  texto ? sql`strpos(upper(${coluna}), upper(${texto})) > 0` : undefined;

async function fatorDaSemana(chave: string): Promise<number> {
  const [f] = await banco().select().from(fatoresSemana).where(eq(fatoresSemana.semana, chave));
  return f?.fator ?? 0;
}

// ── Clientes ─────────────────────────────────────────────────────────────────

export async function listarClientes(p: { nome?: string; limite?: number }): Promise<ClientesResposta> {
  const consulta = banco()
    .select({ id: clientes.id, nome: clientes.nome, cidade: clientes.cidade, uf: clientes.uf, cnpj: clientes.cnpj })
    .from(clientes)
    .where(contem(clientes.nome, p.nome))
    .orderBy(asc(clientes.id))
    .$dynamic();
  const linhas = await (p.limite ? consulta.limit(p.limite) : consulta);
  return {
    total: linhas.length,
    clientes: linhas.map((c) => ({ ...c, cidade: c.cidade ?? "", uf: c.uf ?? "", cnpj: c.cnpj ?? "" })),
  };
}

export async function obterCliente(id: number): Promise<ClienteDetalhe> {
  const [c] = await banco().select().from(clientes).where(eq(clientes.id, id));
  // as telas procuram por "erro" na resposta
  if (!c) return { erro: "cliente nao encontrado", id } as unknown as ClienteDetalhe;
  return {
    id: c.id, nome: c.nome, endereco: c.endereco ?? "", bairro: c.bairro ?? "", cidade: c.cidade ?? "",
    cep: c.cep ?? "", uf: c.uf ?? "", cnpj: c.cnpj ?? "", inscricao: c.inscricao ?? "",
    telefone1: c.telefone1 ?? "", telefone2: c.telefone2 ?? "", fantasia: c.nomeGuerra ?? "",
  };
}

// ── Fatores e produtos ───────────────────────────────────────────────────────

export async function listarFatores(ultimas = 20): Promise<FatoresResposta> {
  const atual = semanaDaData(hoje());
  const [fatores, [markup], fatorAtual] = await Promise.all([
    banco().select().from(fatoresSemana).orderBy(desc(fatoresSemana.semana)).limit(ultimas || 20),
    banco().select().from(parametros).where(eq(parametros.chave, "markup")),
    fatorDaSemana(atual.chave),
  ]);
  return {
    semanaAtual: atual.rotulo,
    chaveAtual: atual.chave,
    fatorAtual,
    markup: Number(markup?.valor ?? 0),
    fatores: fatores.map((f) => ({
      semana: `${f.semana.slice(0, 2)}/${f.semana.slice(2)}`, chave: f.semana, fator: f.fator,
    })),
  };
}

function produtoDaSemana(p: typeof produtos.$inferSelect, casas: number, fator: number): Produto {
  return {
    id: p.id, descricao: p.descricao, unidade: p.unidade,
    grupo: `${p.grupo ?? 0}.${p.classe ?? 0}.${p.familia ?? 0}`,
    custo: reais(precoDoIndice(p.indiceCusto, fator)),
    venda: reais(precoDoIndice(p.indiceVenda, fator)),
    local: local(p.local),
    disponivel: p.saldoDisponivel, reservado: p.saldoReservado,
    estoque: Number((p.saldoDisponivel + p.saldoReservado).toFixed(casas)),
  };
}

export async function listarProdutos(p: { nome?: string; limite?: number }): Promise<ProdutosResposta> {
  const semana = semanaDaData(hoje());
  const consulta = banco()
    .select({ produto: produtos, casas: unidades.casas })
    .from(produtos)
    .innerJoin(unidades, eq(unidades.codigo, produtos.unidade))
    .where(contem(produtos.descricao, p.nome))
    .orderBy(asc(produtos.id))
    .$dynamic();
  const [linhas, cadastrado] = await Promise.all([
    p.limite ? consulta.limit(p.limite) : consulta,
    fatorDaSemana(semana.chave),
  ]);
  const fator = fatorOuBase(cadastrado);
  return {
    total: linhas.length, semana: semana.rotulo, fator,
    produtos: linhas.map((l) => produtoDaSemana(l.produto, l.casas, fator)),
  };
}

export async function obterProduto(id: number): Promise<ProdutoDetalhe> {
  const [[l], fator] = await Promise.all([
    banco()
      .select({ produto: produtos, casas: unidades.casas })
      .from(produtos)
      .innerJoin(unidades, eq(unidades.codigo, produtos.unidade))
      .where(eq(produtos.id, id)),
    fatorDaSemana(semanaDaData(hoje()).chave),
  ]);
  if (!l) return { erro: "produto nao encontrado", id } as unknown as ProdutoDetalhe;
  return {
    ...produtoDaSemana(l.produto, l.casas, fatorOuBase(fator)),
    peso: l.produto.peso ?? 0, origem: l.produto.origem ?? "", classifFiscal: l.produto.classifFiscal ?? "",
    tributadoIpi: l.produto.tributaIpi ? "S" : "N",
  };
}

// ── Encomendas ───────────────────────────────────────────────────────────────

const camposEncomenda = { e: encomendas, clienteNome: clientes.nome, casas: unidades.casas };
const selecionarEncomendas = () =>
  banco()
    .select(camposEncomenda)
    .from(encomendas)
    .innerJoin(clientes, eq(clientes.id, encomendas.clienteId))
    .innerJoin(unidades, eq(unidades.codigo, encomendas.unidade));

function montarEncomenda({ e, clienteNome }: { e: typeof encomendas.$inferSelect; clienteNome: string }): Encomenda {
  return {
    id: e.id, produto: e.produto, unidade: e.unidade, clienteId: e.clienteId, clienteNome,
    dataPedido: e.dataPedido ?? "", qtdPedida: e.quantidade, qtdProduzida: e.saldoDisponivel,
    embalagem: numeroDaEmbalagem(e.embalagem), precoCusto: reais(e.custoCentavos),
    precoVenda: reais(e.vendaCentavos), valorOrcado: reais(e.orcadoCentavos), pesoKg: e.peso ?? 0,
    aceitaAprox: e.aceitaAprox ? "S" : "N", localizacaoAlmox: e.local ?? "", codOrigem: e.origem ?? "",
    classifFiscal: e.classifFiscal ?? "", tributadoIpi: e.tributaIpi ? "S" : "N",
    comissaoVenda: e.comissaoPct, diasPrazo: e.diasPrazo, icmPct: e.icmsPct,
    estado: e.estado, estadoNome: ESTADOS[e.estado] ?? "Desconhecido",
  };
}

export async function listarEncomendas(p: {
  estado?: number; cliente?: number; abertos?: boolean; limite?: number; desc?: boolean; idMax?: number;
}): Promise<EncomendasResposta> {
  const consulta = selecionarEncomendas()
    .where(
      and(
        p.estado !== undefined ? eq(encomendas.estado, p.estado) : undefined,
        p.cliente ? eq(encomendas.clienteId, p.cliente) : undefined,
        p.abertos ? lte(encomendas.estado, 6) : undefined,
        p.idMax ? lte(encomendas.id, p.idMax) : undefined,
      ),
    )
    .orderBy(p.desc ? desc(encomendas.id) : asc(encomendas.id))
    .$dynamic();
  const linhas = await (p.limite ? consulta.limit(p.limite) : consulta);
  return { total: linhas.length, encomendas: linhas.map(montarEncomenda) };
}

/** Lançamentos pelo número da encomenda, como o sistema antigo os guarda. */
const consumosDaEncomenda = (numero: number) =>
  banco()
    .select({
      c: consumos, casas: unidades.casas, produtoNome: produtos.descricao, indiceCusto: produtos.indiceCusto,
      custoCentavos: movimentosEstoque.custoCentavos,
    })
    .from(consumos)
    .innerJoin(unidades, eq(unidades.codigo, consumos.unidade))
    .leftJoin(produtos, eq(produtos.id, consumos.produtoId))
    .leftJoin(movimentosEstoque, eq(movimentosEstoque.id, consumos.movimentoId))
    .where(eq(consumos.encomendaNumero, numero))
    .orderBy(asc(consumos.sequencia));

export async function buscarDetalheEncomenda(id: number): Promise<EncomendaDetalhe> {
  const [[l], movimentos] = await Promise.all([
    selecionarEncomendas().where(eq(encomendas.id, id)),
    consumosDaEncomenda(id),
  ]);
  if (!l) return { erro: "encomenda nao encontrada" } as unknown as EncomendaDetalhe;
  return {
    ...montarEncomenda(l),
    movimentos: movimentos.map(({ c, produtoNome }) => ({
      seq: c.sequencia, data: c.data, tipo: c.operacao, requisicao: Number(c.requisicao ?? 0) || 0,
      quantidade: c.quantidade, unidade: c.unidade, produtoId: c.itemNumero, produtoNome: produtoNome ?? "",
    })),
  };
}

/** Tudo o que já foi produzido, mesmo depois de entregue (produção menos o que foi desfeito). */
async function totalProduzido(id: number): Promise<number> {
  const [r] = await banco()
    .select({
      total: sql<string>`coalesce(sum(CASE ${movimentosEstoque.operacao} WHEN 1 THEN ${movimentosEstoque.quantidade} WHEN 3 THEN -${movimentosEstoque.quantidade} ELSE 0 END), 0)`,
    })
    .from(movimentosEstoque)
    .where(eq(movimentosEstoque.acabadoId, id));
  return Number(r.total);
}

export async function obterPlanilha(id: number): Promise<PlanilhaCusto> {
  const [[l], linhas, produzido] = await Promise.all([
    selecionarEncomendas().where(eq(encomendas.id, id)),
    consumosDaEncomenda(id),
    totalProduzido(id),
  ]);
  if (!l) return { erro: "encomenda nao encontrada" } as unknown as PlanilhaCusto;
  const { e, casas } = l;
  const semana = semanaDaData(e.dataPedido ?? hoje());
  const fator = fatorOuBase(await fatorDaSemana(semana.chave));
  const qtdPedida = bruto(e.quantidade, casas);
  // o saldo zera na entrega e faria a venda sumir; só serve se não houver produção lançada
  const qtdProduzida = bruto(produzido || e.saldoDisponivel, casas);
  const pesoKgUnit = bruto(e.peso ?? 0, 1);
  const r = calcularPlanilha({
    casas, fator, quantidadeBruta: qtdPedida, produzidaBruta: qtdProduzida, aceitaAprox: e.aceitaAprox,
    vendaCentavos: e.vendaCentavos, pesoDecimos: pesoKgUnit, comissaoPct: e.comissaoPct,
    diasPrazo: e.diasPrazo, icmsPct: e.icmsPct,
    consumos: linhas.map((x) => ({
      operacao: x.c.operacao, unidade: x.c.unidade, casas: x.casas,
      quantidadeBruta: bruto(x.c.quantidade, x.casas), indiceCusto: x.indiceCusto ?? 0, custoCentavos: x.custoCentavos,
    })),
  });
  return {
    id: e.id, produto: e.produto, unidade: e.unidade, clienteId: e.clienteId, clienteNome: l.clienteNome,
    dataPedido: e.dataPedido ?? "", qtdPedida, qtdProduzida, aceitaAprox: e.aceitaAprox ? "S" : "N",
    precoVenda: e.vendaCentavos, precoCusto: e.custoCentavos, pesoKgUnit, estado: e.estado,
    semProducao: e.estado >= 7 && qtdProduzida === 0,
    estadoNome: ESTADOS[e.estado] ?? "Desconhecido", semana: semana.rotulo, fator, qtdBase: r.qtdBase,
    movimentos: linhas.map((x, i) => ({
      seq: x.c.sequencia, data: x.c.data, tipo: x.c.operacao, reg: Number(x.c.requisicao ?? 0) || 0,
      qtdRaw: bruto(x.c.quantidade, x.casas), qtdDec: x.casas, unidade: x.c.unidade,
      produtoCod: `${x.c.itemTipo}${x.c.itemNumero}`, produtoId: x.c.itemNumero,
      produtoNome: x.produtoNome ?? "", valorCentavos: r.consumos[i],
    })),
    resumo: r.resumo,
    origem: e.origem ?? "", classifFiscal: e.classifFiscal ?? "", ipi: e.tributaIpi ? "S" : "N",
  };
}

// ── Entrega e entrada de material ────────────────────────────────────────────

const camposMovimento = {
  id: movimentosEstoque.id, data: movimentosEstoque.data, operacao: movimentosEstoque.operacao,
  documento: movimentosEstoque.documento, numero: movimentosEstoque.documentoNumero,
  quantidade: movimentosEstoque.quantidade, valorCentavos: movimentosEstoque.valorCentavos,
  /** lançado pelo site e ainda não desfeito */
  podeDesfazer: sql<boolean>`${movimentosEstoque.legadoDia} IS NULL AND ${movimentosEstoque.operacao} IN (1, 2)
    AND NOT EXISTS (SELECT 1 FROM movimentos_estoque d WHERE d.estorno_de = movimentos_estoque.id)`,
};

/** Encomendas que ainda não foram entregues por completo. */
export async function listarParaEntrega() {
  const linhas = await selecionarEncomendas()
    .where(lte(encomendas.estado, 7))
    .orderBy(desc(encomendas.estado), desc(encomendas.id));
  return linhas.map(montarEncomenda);
}

export async function buscarEntrega(id: number) {
  const [[l], movimentos] = await Promise.all([
    selecionarEncomendas().where(eq(encomendas.id, id)),
    banco().select(camposMovimento).from(movimentosEstoque)
      .where(eq(movimentosEstoque.acabadoId, id))
      .orderBy(asc(movimentosEstoque.data), asc(movimentosEstoque.id)),
  ]);
  if (!l) return null;
  const somar = (mais: number, menos: number) => {
    const total = movimentos.reduce(
      (t, m) => t + (m.operacao === mais ? 1 : m.operacao === menos ? -1 : 0) * bruto(m.quantidade, l.casas), 0);
    return total / 10 ** l.casas;
  };
  return {
    encomenda: montarEncomenda(l), casas: l.casas, hoje: hoje(),
    produzida: somar(1, 3), entregue: somar(2, 4), emEstoque: l.e.saldoDisponivel, movimentos,
  };
}

export async function telaDeEntrada() {
  const [lista, entradas] = await Promise.all([
    banco().select({ id: fornecedores.id, nome: fornecedores.nome }).from(fornecedores).orderBy(asc(fornecedores.nome)),
    banco()
      .select({
        ...camposMovimento, produtoId: movimentosEstoque.produtoId, produtoNome: produtos.descricao,
        unidade: produtos.unidade, fornecedorNome: fornecedores.nome,
      })
      .from(movimentosEstoque)
      .innerJoin(produtos, eq(produtos.id, movimentosEstoque.produtoId))
      .leftJoin(fornecedores, eq(fornecedores.id, movimentosEstoque.fornecedorId))
      .where(
        and(
          inArray(movimentosEstoque.operacao, [1, 3]), ne(movimentosEstoque.quantidade, 0),
          isNull(movimentosEstoque.encomendaNumero), isNotNull(movimentosEstoque.fornecedorId),
        ),
      )
      .orderBy(desc(movimentosEstoque.data), desc(movimentosEstoque.id))
      .limit(50),
  ]);
  return { fornecedores: lista, entradas, hoje: hoje() };
}

// ── Prejuízos ────────────────────────────────────────────────────────────────

export async function listarDcp(p: { ini?: number; fim?: number }): Promise<DcpResposta> {
  const ini = p.ini && p.ini > 0 ? p.ini : 1;
  const fim = p.fim ?? 0;
  const faixa = (coluna: typeof prejuizosSemana.semana | typeof prejuizosHistorico.semana) =>
    and(gte(coluna, ini), fim > 0 ? lte(coluna, fim) : undefined);
  const [semanas, registros] = await Promise.all([
    banco().select().from(prejuizosSemana).where(faixa(prejuizosSemana.semana)).orderBy(asc(prejuizosSemana.semana)),
    banco()
      .select({ r: prejuizosHistorico, clienteNome: clientes.nome })
      .from(prejuizosHistorico)
      .leftJoin(clientes, eq(clientes.id, prejuizosHistorico.clienteId))
      .where(faixa(prejuizosHistorico.semana))
      .orderBy(asc(prejuizosHistorico.semana), asc(prejuizosHistorico.registro)),
  ]);
  const porSemana = new Map<number, SemanaDcp & { centavos: number }>(
    semanas.map((s) => [
      s.semana,
      { semana: s.semana, numGS: s.guias, totalLP: reais(s.totalCentavos), subtotal: 0, registros: [], centavos: 0 },
    ]),
  );
  let total = 0;
  for (const { r, clienteNome } of registros) {
    const s = porSemana.get(r.semana)!;
    s.centavos += r.valorCentavos;
    total += r.valorCentavos;
    s.registros.push({
      id: r.registro, data: dataBr(r.data), produtoId: r.encomendaNumero, clienteId: r.clienteNumero,
      clienteNome: clienteNome ?? SEM_CLIENTE, descricao: r.descricao ?? "", valor: reais(r.valorCentavos),
    });
  }
  return {
    filtro: { ini, fim },
    totalGeral: reais(total),
    semanas: [...porSemana.values()].map(({ centavos, ...s }) => ({ ...s, subtotal: reais(centavos) })),
  };
}

export async function obterRelatorio(p: { dini: string; dfim: string }): Promise<RelatorioResposta> {
  const linhas = await banco()
    .select({
      id: prejuizosHistorico.clienteNumero, nome: clientes.nome,
      centavos: sql<string>`sum(${prejuizosHistorico.valorCentavos})`.mapWith(Number),
    })
    .from(prejuizosHistorico)
    .leftJoin(clientes, eq(clientes.id, prejuizosHistorico.clienteId))
    .where(
      and(
        p.dini ? gte(prejuizosHistorico.data, p.dini) : undefined,
        p.dfim ? lte(prejuizosHistorico.data, p.dfim) : undefined,
      ),
    )
    .groupBy(prejuizosHistorico.clienteNumero, clientes.nome)
    .orderBy(asc(prejuizosHistorico.clienteNumero));
  return {
    periodo: { dini: p.dini, dfim: p.dfim },
    totalGeral: reais(linhas.reduce((t, l) => t + l.centavos, 0)),
    clientes: linhas.map((l) => ({ id: l.id, nome: l.nome ?? SEM_CLIENTE, total: reais(l.centavos) })),
  };
}

// ── Guia de serviço ──────────────────────────────────────────────────────────

export async function buscarGuiaServico(encomendaId: number): Promise<GuiaServicoResposta> {
  const [[l], [g], itens] = await Promise.all([
    selecionarEncomendas().where(eq(encomendas.id, encomendaId)),
    banco().select().from(guias).where(eq(guias.numero, encomendaId)),
    banco()
      .select({ i: guiaItens, nome: produtos.descricao, local: produtos.local })
      .from(guiaItens)
      .leftJoin(produtos, eq(produtos.id, guiaItens.produtoId))
      .where(eq(guiaItens.guiaNumero, encomendaId)),
  ]);
  if (!l) return { erro: "encomenda nao encontrada" } as unknown as GuiaServicoResposta;
  const item = (papel: "pigmento" | "polietileno" | "mistura"): ComposicaoItem => {
    const x = itens.find((y) => y.i.papel === papel);
    return x
      ? { produtoId: x.i.produtoNumero, produtoNome: x.nome ?? "", pesoKg: x.i.pesoGramas / 1000, localizacao: local(x.local) }
      : null;
  };
  const extrusao = g?.larguraExtrusaoMm ?? 0;
  const { e } = l;
  return {
    encomendaId,
    existeGuia: !!g,
    encomenda: {
      produto: e.produto, unidade: e.unidade, clienteId: e.clienteId, clienteNome: l.clienteNome,
      dataPedido: e.dataPedido ?? "", qtdPedida: e.quantidade, embalagem: numeroDaEmbalagem(e.embalagem),
    },
    guia: g
      ? {
          dataPrevisaoEntrega: g.dataEntrega ?? "",
          composicao: { pigmento: item("pigmento"), polietileno: item("polietileno"), mistura: item("mistura") },
          sanfona: { tipo: g.sanfonaTipo === "L" || g.sanfonaTipo === "F" ? g.sanfonaTipo : "N", mm: g.sanfonaMm ?? 0 },
          larguraDupla: g.solda === "SL" && extrusao > 0 && extrusao === (g.comprimentoMm ?? 0) * 2,
          metrosExtrudar: g.metros ?? 0,
          larguraExtrusaoCm: extrusao / 10,
          pesoMetroGramas: Math.floor((extrusao * (g.espessura ?? 0)) / 94),
          pacotes: g.pacotes ?? 0,
          cintados: g.cintados ?? 0,
          via: g.vias ?? 0,
          refile: (g.refile ?? "") as "" | "C" | "1" | "2",
          tratamento: (g.tratamento ?? "") as "" | "F" | "FV",
          requisicaoNumero: g.requisicao || null,
        }
      : null,
  };
}

// ── Orçamento ────────────────────────────────────────────────────────────────

export async function calcularOrcamento(itens: OrcamentoItemInput[]): Promise<OrcamentoResposta> {
  const pedidos = itens.slice(0, 4);
  const ids = [
    ...Object.values(PRODUTO_DO_MATERIAL),
    ...pedidos.flatMap((i) => [i.pigId ?? 0, i.tintaId ?? 0]),
  ];
  const [linhas, fator] = await Promise.all([
    banco().select({ id: produtos.id, indice: produtos.indiceCusto }).from(produtos).where(inArray(produtos.id, ids)),
    fatorDaSemana(semanaDaData(hoje()).chave),
  ]);
  const indices = new Map(linhas.map((l) => [l.id, l.indice]));
  return {
    status: "sucesso",
    itens: pedidos.flatMap((i, n) => {
      if (!i.cod) return [];
      const r = calcularItemOrcamento(
        { codigo: i.cod, quantidadeKg: i.qtd, larguraCm: i.l, pigmentoId: i.pigId, tintaId: i.tintaId },
        (id) => indices.get(id) ?? 0,
        fator,
      );
      if (!r) return [];
      return {
        item: n + 1, codigo: i.cod, dimensoes: `${i.l}x${i.c}x${i.e}`, qtd_kg: r.quantidadeKg,
        preco_kg: reais(r.precoKgCentavos).toFixed(2), valor_item: reais(r.valorCentavos).toFixed(2),
      };
    }),
  };
}
