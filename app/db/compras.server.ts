// Pedidos de compra de material. A chegada vira entrada de estoque ligada ao pedido.
import { and, asc, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { paraBruto } from "../regras/decimal.ts";
import { banco } from "./cliente.server.ts";
import { darEntrada, type Entrada } from "./gravacoes.server.ts";
import { hoje } from "./hoje.server.ts";
import { fornecedores, movimentosEstoque, parametros, pedidoCompraItens, pedidosCompra, produtos, unidades } from "./schema.ts";
import {
  auditar, casasDaUnidade, dataValida, gravar, inteiro, lerContador, num, Recusa, salvarContador, textoOuNulo,
  type Gravado, type Tx,
} from "./transacao.server.ts";

/**
 * No sistema antigo o pedido usava o número da encomenda e servia para repor o estoque da
 * própria fábrica. Os de compra começam depois daqui, para não se misturarem.
 */
const ULTIMO_NUMERO_ANTIGO = 20_000;
const CONTADOR = "ultimo_pedido_compra";

export type NovaCompra = {
  fornecedorId: number; fornecedorNovo: string; dataPedido: string; dataEntrega: string; observacao: string;
  itens: { produtoId: number; quantidade: number; valorUnitario: number }[];
};

async function fornecedorDaCompra(tx: Tx, p: NovaCompra, autor: string): Promise<number> {
  const nome = p.fornecedorNovo.trim().replace(/\s+/g, " ");
  if (!nome) {
    const [f] = await tx.select().from(fornecedores).where(eq(fornecedores.id, inteiro(p.fornecedorId)));
    if (!f) throw new Recusa("escolha o fornecedor");
    return f.id;
  }
  await tx.execute(sql`LOCK TABLE fornecedores IN SHARE ROW EXCLUSIVE MODE`);
  const [igual] = await tx.select().from(fornecedores).where(sql`upper(${fornecedores.nome}) = upper(${nome})`);
  if (igual) return igual.id;
  const [{ proximo }] = await tx.select({ proximo: sql<number>`coalesce(max(${fornecedores.id}), 0)::int + 1` }).from(fornecedores);
  await tx.insert(fornecedores).values({ id: proximo, nome });
  await auditar(tx, autor, "fornecedor.criar", proximo, null, { nome });
  return proximo;
}

export async function criarCompra(p: NovaCompra, autor: string) {
  return gravar(async (tx): Promise<Gravado & { numero?: number }> => {
    const dataPedido = dataValida(p.dataPedido);
    if (!dataPedido) throw new Recusa("data do pedido invalida");
    const dataEntrega = p.dataEntrega ? dataValida(p.dataEntrega) : null;
    if (p.dataEntrega && !dataEntrega) throw new Recusa("data de entrega invalida");
    if (dataEntrega && dataEntrega < dataPedido) throw new Recusa("a entrega nao pode ser antes do pedido");
    if (!p.itens.length) throw new Recusa("inclua pelo menos um produto");
    if (new Set(p.itens.map((i) => i.produtoId)).size !== p.itens.length) throw new Recusa("ha produto repetido no pedido");
    const fornecedorId = await fornecedorDaCompra(tx, p, autor);
    const itens = [];
    for (const i of p.itens) {
      const [prod] = await tx.select().from(produtos).where(eq(produtos.id, inteiro(i.produtoId)));
      if (!prod) throw new Recusa("produto nao encontrado");
      const casas = await casasDaUnidade(tx, prod.unidade);
      const quantidade = paraBruto(num(i.quantidade), casas) / 10 ** casas;
      if (quantidade <= 0) throw new Recusa(`informe a quantidade de ${prod.descricao}`);
      if (num(i.valorUnitario) < 0) throw new Recusa("valor invalido");
      itens.push({ produtoNumero: prod.id, produtoId: prod.id, fornecedorId, quantidade, valorUnitario: num(i.valorUnitario) || null });
    }
    await tx.insert(parametros).values({ chave: CONTADOR, valor: String(ULTIMO_NUMERO_ANTIGO) }).onConflictDoNothing();
    const numero = (await lerContador(tx, CONTADOR)) + 1;
    await salvarContador(tx, CONTADOR, numero);
    const pedido = { numero, dataPedido, dataEntrega, fornecedorId, observacao: textoOuNulo(p.observacao) };
    await tx.insert(pedidosCompra).values(pedido);
    await tx.insert(pedidoCompraItens).values(itens.map((i) => ({ pedidoNumero: numero, ...i })));
    await auditar(tx, autor, "compra.criar", numero, null, { ...pedido, itens });
    return { ok: true, numero };
  });
}

async function travarPedido(tx: Tx, numero: number) {
  const [p] = await tx
    .select()
    .from(pedidosCompra)
    .where(and(eq(pedidosCompra.numero, numero), gt(pedidosCompra.numero, ULTIMO_NUMERO_ANTIGO)))
    .for("update");
  if (!p) throw new Recusa("pedido nao encontrado");
  return p;
}

/** Material do pedido chegou, todo ou em parte: entra no estoque. */
export async function receberCompra(numero: number, p: Omit<Entrada, "fornecedorId">, autor: string) {
  return gravar(async (tx): Promise<Gravado> => {
    const pedido = await travarPedido(tx, numero);
    if (pedido.encerrado) throw new Recusa("pedido encerrado");
    const [item] = await tx
      .select()
      .from(pedidoCompraItens)
      .where(and(eq(pedidoCompraItens.pedidoNumero, numero), eq(pedidoCompraItens.produtoNumero, inteiro(p.produtoId))));
    if (!item) throw new Recusa("este produto nao esta no pedido");
    return darEntrada(tx, { ...p, fornecedorId: pedido.fornecedorId! }, autor, numero);
  });
}

export async function encerrarCompra(numero: number, encerrado: boolean, autor: string) {
  return gravar(async (tx): Promise<Gravado> => {
    const antes = await travarPedido(tx, numero);
    await tx.update(pedidosCompra).set({ encerrado }).where(eq(pedidosCompra.numero, numero));
    await auditar(tx, autor, "compra.encerrar", numero, { encerrado: antes.encerrado }, { encerrado });
    return { ok: true };
  });
}

/** Já recebido por item: entradas ligadas ao pedido, menos as desfeitas. */
async function carregar(numeros?: number[]) {
  const pedidos = await banco()
    .select({ p: pedidosCompra, fornecedorNome: fornecedores.nome })
    .from(pedidosCompra)
    .innerJoin(fornecedores, eq(fornecedores.id, pedidosCompra.fornecedorId))
    .where(and(gt(pedidosCompra.numero, ULTIMO_NUMERO_ANTIGO), numeros ? inArray(pedidosCompra.numero, numeros) : undefined))
    .orderBy(desc(pedidosCompra.numero));
  if (!pedidos.length) return [];
  const itens = await banco()
    .select({
      i: pedidoCompraItens, nome: produtos.descricao, unidade: produtos.unidade, casas: unidades.casas,
      recebido: sql<number>`(SELECT coalesce(sum(CASE m.operacao WHEN 1 THEN m.quantidade WHEN 3 THEN -m.quantidade ELSE 0 END), 0)::float8
        FROM ${movimentosEstoque} m WHERE m.pedido_numero = ${pedidoCompraItens.pedidoNumero} AND m.produto_id = ${pedidoCompraItens.produtoNumero})`,
    })
    .from(pedidoCompraItens)
    .innerJoin(produtos, eq(produtos.id, pedidoCompraItens.produtoId))
    .innerJoin(unidades, eq(unidades.codigo, produtos.unidade))
    .where(inArray(pedidoCompraItens.pedidoNumero, pedidos.map((x) => x.p.numero)))
    .orderBy(asc(pedidoCompraItens.produtoNumero));
  return pedidos.map(({ p, fornecedorNome }) => {
    const seus = itens
      .filter((x) => x.i.pedidoNumero === p.numero)
      .map(({ i, nome, unidade, casas, recebido }) => ({
        produtoId: i.produtoNumero, nome, unidade, casas, quantidade: i.quantidade, valorUnitario: i.valorUnitario ?? 0,
        recebido, falta: Math.max(0, Number((i.quantidade - recebido).toFixed(casas))),
      }));
    const completo = seus.every((i) => i.falta === 0);
    const situacao = completo ? "Recebido" : p.encerrado ? "Encerrado" : seus.some((i) => i.recebido > 0) ? "Recebido em parte" : "Aberto";
    return {
      numero: p.numero, fornecedorNome, dataPedido: p.dataPedido ?? "", dataEntrega: p.dataEntrega ?? "",
      observacao: p.observacao ?? "", encerrado: p.encerrado, situacao,
      atrasado: !completo && !p.encerrado && !!p.dataEntrega && p.dataEntrega < hoje(),
      total: seus.reduce((t, i) => t + i.quantidade * i.valorUnitario, 0), itens: seus,
    };
  });
}

export const listarCompras = () => carregar();

export async function obterCompra(numero: number) {
  const [pedido] = await carregar([numero]);
  if (!pedido) return null;
  const entradas = await banco()
    .select({
      id: movimentosEstoque.id, data: movimentosEstoque.data, operacao: movimentosEstoque.operacao,
      documento: movimentosEstoque.documento, numero: movimentosEstoque.documentoNumero,
      produtoNome: produtos.descricao, unidade: produtos.unidade, quantidade: movimentosEstoque.quantidade,
      valorCentavos: movimentosEstoque.valorCentavos,
    })
    .from(movimentosEstoque)
    .innerJoin(produtos, eq(produtos.id, movimentosEstoque.produtoId))
    .where(eq(movimentosEstoque.pedidoNumero, numero))
    .orderBy(asc(movimentosEstoque.id));
  return { pedido, entradas, hoje: hoje() };
}

export async function fornecedoresParaCompra() {
  return {
    hoje: hoje(),
    fornecedores: await banco().select({ id: fornecedores.id, nome: fornecedores.nome }).from(fornecedores).orderBy(asc(fornecedores.nome)),
  };
}
