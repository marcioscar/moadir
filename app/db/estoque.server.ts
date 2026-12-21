// Posição do estoque, cartão por produto, movimento do dia, perda e contagem.
import { and, asc, desc, eq, gt, gte, ne, sql } from "drizzle-orm";
import { paraBruto } from "../regras/decimal.ts";
import { ENTRADA, SAIDA, valorDaQuantidade } from "../regras/entrega.ts";
import { UNIDADE_HORA } from "../regras/horas.ts";
import { comSaldo, INVENTARIO, nomeDoMovimento, PERDA } from "../regras/movimento.ts";
import { precoDoIndice } from "../regras/precos.ts";
import { banco } from "./cliente.server.ts";
import { hoje } from "./hoje.server.ts";
import { clientes, encomendas, fornecedores, grupos, movimentosEstoque, produtos, unidades } from "./schema.ts";
import {
  auditar, casasDaUnidade, dataDoMovimento, fatorEm, gravar, inteiro, num, quantidadeDoMovimento, Recusa, textoOuNulo,
  type Gravado, type Tx,
} from "./transacao.server.ts";

type Produto = typeof produtos.$inferSelect;

async function lancar(tx: Tx, prod: Produto, m: {
  operacao: number; documento: string; data: string; bruta: number; saldoBruto: number; casas: number; motivo: string;
}) {
  const quantidade = m.bruta / 10 ** m.casas;
  const valor = valorDaQuantidade(precoDoIndice(prod.indiceCusto, await fatorEm(tx, m.data)), m.bruta, m.casas);
  await tx.update(produtos).set({ saldoDisponivel: m.saldoBruto / 10 ** m.casas }).where(eq(produtos.id, prod.id));
  await tx.insert(movimentosEstoque).values({
    data: m.data, operacao: m.operacao, documento: m.documento, documentoNumero: m.data.slice(8, 10) + m.data.slice(5, 7),
    itemTipo: "P", itemNumero: prod.id, produtoId: prod.id, quantidade, valorCentavos: valor, custoCentavos: valor,
    ipiCentavos: 0, observacao: textoOuNulo(m.motivo),
  });
}

/** Material estragado ou perdido: sai do estoque sem ir para encomenda. */
export async function registrarPerda(p: { produtoId: number; quantidade: number; data: string; motivo: string }, autor: string) {
  return gravar(async (tx): Promise<Gravado> => {
    const [prod] = await tx.select().from(produtos).where(eq(produtos.id, inteiro(p.produtoId))).for("update");
    if (!prod) throw new Recusa("produto nao encontrado");
    if (!p.motivo.trim()) throw new Recusa("informe o motivo da perda");
    const casas = await casasDaUnidade(tx, prod.unidade);
    const bruta = quantidadeDoMovimento(p.quantidade, casas);
    const saldoBruto = paraBruto(prod.saldoDisponivel, casas) - bruta;
    if (saldoBruto < 0) throw new Recusa("a perda e maior que o saldo em estoque");
    await lancar(tx, prod, { operacao: PERDA, documento: "RE", data: dataDoMovimento(p.data), bruta, saldoBruto, casas, motivo: p.motivo });
    await auditar(tx, autor, "estoque.perda", prod.id, { saldo: prod.saldoDisponivel }, p);
    return { ok: true };
  });
}

export type Contado = { produtoId: number; contado: number; saldoVisto: number };

/**
 * Acerta o saldo pelo que foi contado. Se o saldo mudou desde que a tela foi aberta, aquele
 * produto fica de fora: a diferença calculada já não valeria.
 */
export async function registrarContagem(itens: Contado[], motivo: string, autor: string) {
  return gravar(async (tx): Promise<Gravado & { ajustados?: number; iguais?: number; mudaram?: string[] }> => {
    if (!itens.length) throw new Recusa("preencha a quantidade contada de pelo menos um produto");
    let [ajustados, iguais] = [0, 0];
    const mudaram: string[] = [];
    // sempre na mesma ordem, para duas contagens juntas não travarem uma à outra
    for (const i of [...itens].sort((a, b) => a.produtoId - b.produtoId)) {
      const [prod] = await tx.select().from(produtos).where(eq(produtos.id, inteiro(i.produtoId))).for("update");
      if (!prod) throw new Recusa("produto nao encontrado");
      if (!Number.isFinite(i.contado) || i.contado < 0) throw new Recusa(`quantidade invalida em ${prod.descricao}`);
      const casas = await casasDaUnidade(tx, prod.unidade);
      const antes = paraBruto(prod.saldoDisponivel, casas);
      if (antes !== paraBruto(num(i.saldoVisto), casas)) {
        mudaram.push(prod.descricao);
        continue;
      }
      const saldoBruto = paraBruto(i.contado, casas);
      if (saldoBruto === antes) {
        iguais++;
        continue;
      }
      await lancar(tx, prod, {
        operacao: saldoBruto > antes ? ENTRADA : SAIDA, documento: INVENTARIO, data: hoje(),
        bruta: Math.abs(saldoBruto - antes), saldoBruto, casas, motivo: motivo || "Contagem de estoque",
      });
      await auditar(tx, autor, "estoque.contagem", prod.id, { saldo: prod.saldoDisponivel }, { saldo: i.contado, motivo });
      ajustados++;
    }
    return { ok: true, ajustados, iguais, mudaram };
  });
}

/** Materiais e produtos prontos, com o valor ao custo da semana. Hora de máquina não é material. */
export async function posicaoDoEstoque() {
  const [linhas, nomes, fator, prontos] = await Promise.all([
    banco()
      .select({ p: produtos, casas: unidades.casas })
      .from(produtos)
      .innerJoin(unidades, eq(unidades.codigo, produtos.unidade))
      .where(ne(produtos.unidade, UNIDADE_HORA))
      .orderBy(asc(produtos.descricao)),
    banco().select().from(grupos),
    fatorEm(banco() as unknown as Tx, hoje()),
    banco()
      .select({
        id: encomendas.id, produto: encomendas.produto, clienteNome: clientes.nome, unidade: encomendas.unidade,
        saldo: encomendas.saldoDisponivel, vendaCentavos: encomendas.vendaCentavos,
      })
      .from(encomendas)
      .innerJoin(clientes, eq(clientes.id, encomendas.clienteId))
      .where(gt(encomendas.saldoDisponivel, 0))
      .orderBy(desc(encomendas.id)),
  ]);
  const grupo = new Map(nomes.map((g) => [`${g.grupo}.${g.classe}.${g.familia}`, g.nome]));
  return {
    materiais: linhas.map(({ p, casas }) => {
      const custoCentavos = precoDoIndice(p.indiceCusto, fator);
      return {
        id: p.id, nome: p.descricao, unidade: p.unidade, casas, local: p.local ?? "",
        grupo: grupo.get(`${p.grupo}.${p.classe}.0`) ?? grupo.get(`${p.grupo}.0.0`) ?? "Sem grupo",
        saldo: p.saldoDisponivel, minimo: p.pontoMinimo ?? 0, custoCentavos,
        valorCentavos: valorDaQuantidade(custoCentavos, paraBruto(p.saldoDisponivel, casas), casas),
      };
    }),
    prontos: prontos.map((e) => ({ ...e, valorCentavos: Math.round(e.saldo * e.vendaCentavos) })),
  };
}

const campos = {
  id: movimentosEstoque.id, data: movimentosEstoque.data, operacao: movimentosEstoque.operacao,
  documento: movimentosEstoque.documento, numero: movimentosEstoque.documentoNumero, itemTipo: movimentosEstoque.itemTipo,
  itemNumero: movimentosEstoque.itemNumero, encomendaNumero: movimentosEstoque.encomendaNumero,
  quantidade: movimentosEstoque.quantidade, valorCentavos: movimentosEstoque.valorCentavos,
  observacao: movimentosEstoque.observacao, fornecedorNome: fornecedores.nome,
};

/** Cartão de estoque: os movimentos do produto desde `desde`, com o saldo depois de cada um. */
export async function cartaoDoProduto(produtoId: number, desde: string) {
  const [[l], linhas] = await Promise.all([
    banco()
      .select({ p: produtos, casas: unidades.casas })
      .from(produtos)
      .innerJoin(unidades, eq(unidades.codigo, produtos.unidade))
      .where(eq(produtos.id, produtoId)),
    banco()
      .select({
        ...campos,
        podeDesfazer: sql<boolean>`movimentos_estoque.legado_dia IS NULL AND movimentos_estoque.encomenda_numero IS NULL
          AND movimentos_estoque.operacao IN (1, 2, 6)
          AND NOT EXISTS (SELECT 1 FROM movimentos_estoque d WHERE d.estorno_de = movimentos_estoque.id)`,
      })
      .from(movimentosEstoque)
      .leftJoin(fornecedores, eq(fornecedores.id, movimentosEstoque.fornecedorId))
      .where(and(eq(movimentosEstoque.produtoId, produtoId), gte(movimentosEstoque.data, desde)))
      .orderBy(asc(movimentosEstoque.data), asc(movimentosEstoque.id)),
  ]);
  if (!l) return null;
  const { p, casas } = l;
  return {
    produto: {
      id: p.id, nome: p.descricao, unidade: p.unidade, casas, local: p.local ?? "", saldo: p.saldoDisponivel,
      minimo: p.pontoMinimo ?? 0,
    },
    hoje: hoje(),
    movimentos: comSaldo(linhas, p.saldoDisponivel, casas).reverse().map((m) => ({ ...m, nome: nomeDoMovimento(m) })),
  };
}

/** Tudo o que entrou e saiu num dia, com o total por tipo. */
export async function movimentoDoDia(data: string) {
  const [linhas, vizinhos] = await Promise.all([
    banco()
      .select({
        ...campos, produtoNome: produtos.descricao, produtoUnidade: produtos.unidade,
        encomendaProduto: encomendas.produto, encomendaUnidade: encomendas.unidade,
      })
      .from(movimentosEstoque)
      .leftJoin(fornecedores, eq(fornecedores.id, movimentosEstoque.fornecedorId))
      .leftJoin(produtos, eq(produtos.id, movimentosEstoque.produtoId))
      .leftJoin(encomendas, eq(encomendas.id, movimentosEstoque.acabadoId))
      .where(eq(movimentosEstoque.data, data))
      .orderBy(asc(movimentosEstoque.itemTipo), asc(movimentosEstoque.operacao), asc(movimentosEstoque.id)),
    banco()
      .select({
        anterior: sql<string | null>`(max(${movimentosEstoque.data}) FILTER (WHERE ${movimentosEstoque.data} < ${data}))::text`,
        proximo: sql<string | null>`(min(${movimentosEstoque.data}) FILTER (WHERE ${movimentosEstoque.data} > ${data}))::text`,
      })
      .from(movimentosEstoque),
  ]);
  const movimentos = linhas.map(({ produtoNome, produtoUnidade, encomendaProduto, encomendaUnidade, ...m }) => ({
    ...m, nome: nomeDoMovimento(m), item: produtoNome ?? encomendaProduto ?? "—", unidade: produtoUnidade ?? encomendaUnidade ?? "",
  }));
  const totais = new Map<string, { nome: string; lancamentos: number; valorCentavos: number }>();
  for (const m of movimentos) {
    const t = totais.get(m.nome) ?? { nome: m.nome, lancamentos: 0, valorCentavos: 0 };
    t.lancamentos++;
    t.valorCentavos += m.valorCentavos ?? 0;
    totais.set(m.nome, t);
  }
  return { data, hoje: hoje(), ...vizinhos[0], movimentos, totais: [...totais.values()] };
}
