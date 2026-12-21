// Fechamento das planilhas: congela o resultado da encomenda e o soma na semana.
import { desc, eq, sql } from "drizzle-orm";
import { semanaDoFechamento } from "../regras/semana.ts";
import { banco } from "./cliente.server.ts";
import { obterPlanilha } from "./consultas.server.ts";
import { travarEncomenda } from "./gravacoes.server.ts";
import { hoje } from "./hoje.server.ts";
import { clientes, encomendas, fechamentos } from "./schema.ts";
import { auditar, gravar, Recusa, type Gravado } from "./transacao.server.ts";

/** Estágio em que o sistema antigo deixava a encomenda depois da planilha final. */
const FECHADA = 6;

/** Já virou prejuízo no sistema antigo. O lucro ele só somava na semana, sem dizer de qual encomenda. */
const noAntigo = sql<boolean>`EXISTS (SELECT 1 FROM prejuizos_historico h
  WHERE h.encomenda_numero = encomendas.id AND h.data >= encomendas.data_pedido)`;

async function avaliar(id: number) {
  const p = await obterPlanilha(id);
  const { rows: [m] } = await banco().execute<{ repetida: boolean }>(sql`
    SELECT EXISTS (SELECT 1 FROM movimentos_estoque m WHERE m.acabado_id = ${id} AND m.operacao = 1
      AND NOT EXISTS (SELECT 1 FROM movimentos_estoque d WHERE d.estorno_de = m.id)
      GROUP BY m.data, m.quantidade HAVING count(*) > 1) AS repetida`);
  const avisos = [];
  if (!p.movimentos.length) avisos.push("sem consumo de material");
  if (m.repetida) avisos.push("produção igual lançada duas vezes no mesmo dia");
  return {
    id, produto: p.produto, clienteNome: p.clienteNome, estadoNome: p.estadoNome,
    vendaCentavos: p.resumo.vendasTotal, custoCentavos: p.resumo.total, resultadoCentavos: p.resumo.resultado, avisos,
  };
}

/** Encomendas com produção lançada no site e planilha ainda aberta. As do Windows são fechadas lá. */
export async function telaDeFechamento() {
  const data = hoje();
  const [{ rows: abertas }, fechadas] = await Promise.all([
    banco().execute<{ id: number }>(sql`
      SELECT encomendas.id FROM encomendas
      WHERE EXISTS (SELECT 1 FROM movimentos_estoque m WHERE m.acabado_id = encomendas.id AND m.operacao = 1 AND m.legado_dia IS NULL
          AND NOT EXISTS (SELECT 1 FROM movimentos_estoque d WHERE d.estorno_de = m.id))
        AND NOT EXISTS (SELECT 1 FROM fechamentos f WHERE f.encomenda_id = encomendas.id) AND NOT ${noAntigo}
      ORDER BY encomendas.id DESC LIMIT 100`),
    banco()
      .select({ f: fechamentos, produto: encomendas.produto, clienteNome: clientes.nome })
      .from(fechamentos)
      .innerJoin(encomendas, eq(encomendas.id, fechamentos.encomendaId))
      .innerJoin(clientes, eq(clientes.id, encomendas.clienteId))
      .orderBy(desc(fechamentos.data), desc(fechamentos.encomendaId))
      .limit(50),
  ]);
  const abertasAvaliadas = [];
  for (const { id } of abertas) abertasAvaliadas.push(await avaliar(id));
  return {
    ...semanaDoFechamento(data), abertas: abertasAvaliadas,
    fechadas: fechadas.map(({ f, ...x }) => ({ ...f, ...x })),
  };
}

export async function situacaoDoFechamento(id: number) {
  const [f] = await banco().select().from(fechamentos).where(eq(fechamentos.encomendaId, id));
  return f ?? null;
}

export async function fecharPlanilha(id: number, autor: string): Promise<Gravado> {
  return gravar(async (tx): Promise<Gravado> => {
    const e = await travarEncomenda(tx, id);
    const [ja] = await tx.select().from(fechamentos).where(eq(fechamentos.encomendaId, id));
    if (ja) throw new Recusa(`a planilha da encomenda ${id} ja foi fechada`);
    const [antiga] = await tx.select({ sim: noAntigo }).from(encomendas).where(eq(encomendas.id, id));
    if (antiga.sim) throw new Recusa(`a encomenda ${id} ja foi fechada no sistema antigo`);
    const p = await avaliar(id);
    if (p.vendaCentavos <= 0) throw new Recusa(`a encomenda ${id} nao tem producao ou preco de venda`);
    const data = hoje();
    const novo = {
      encomendaId: id, data, ...semanaDoFechamento(data), vendaCentavos: p.vendaCentavos,
      custoCentavos: p.custoCentavos, resultadoCentavos: p.resultadoCentavos, estadoAntes: e.estado, autor,
    };
    await tx.insert(fechamentos).values(novo);
    if (e.estado < FECHADA) await tx.update(encomendas).set({ estado: FECHADA }).where(eq(encomendas.id, id));
    await auditar(tx, autor, "planilha.fechar", id, null, novo);
    return { ok: true };
  });
}

export async function reabrirPlanilha(id: number, autor: string): Promise<Gravado> {
  return gravar(async (tx): Promise<Gravado> => {
    const e = await travarEncomenda(tx, id);
    const [antes] = await tx.delete(fechamentos).where(eq(fechamentos.encomendaId, id)).returning();
    if (!antes) throw new Recusa("esta planilha nao esta fechada");
    if (e.estado === FECHADA && antes.estadoAntes < FECHADA)
      await tx.update(encomendas).set({ estado: antes.estadoAntes }).where(eq(encomendas.id, id));
    await auditar(tx, autor, "planilha.reabrir", id, antes, null);
    return { ok: true };
  });
}
