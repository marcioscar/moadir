// Horas de máquina marcadas pela leitura do QR da guia de serviço.
import { and, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { decidirLeitura, horasEntre, MAQUINAS, type Leitura } from "../regras/horas.ts";
import { banco } from "./cliente.server.ts";
import { consumir, travarEncomenda } from "./gravacoes.server.ts";
import { apontamentosHora, clientes, encomendas, produtos } from "./schema.ts";
import { auditar, gravar, num, Recusa, type Gravado, type Tx } from "./transacao.server.ts";

const ULTIMO_ESTAGIO_EM_PRODUCAO = 5;
type Apontamento = typeof apontamentosHora.$inferSelect;
type LeituraGravada = Gravado & { leitura?: Leitura; apontamentoId?: number };

async function fechar(tx: Tx, a: Apontamento, fim: Date, horas: number, autor: string) {
  const { consumoId } = await consumir(
    tx, { id: a.encomendaId, produtoId: a.produtoId, tipo: 2, quantidade: horas }, autor, true,
  );
  await tx.update(apontamentosHora).set({ fim, horas, autorFim: autor, consumoId }).where(eq(apontamentosHora.id, a.id));
  await auditar(tx, autor, "horas.fim", a.id, { inicio: a.inicio }, { fim, horas, encomenda: a.encomendaId });
}

/** Uma leitura do QR: abre, fecha ou, se for repetida, não faz nada. */
export async function registrarLeitura(
  encomendaId: number, maquina: number, autor: string, agora = new Date(),
): Promise<LeituraGravada> {
  return gravar(async (tx): Promise<LeituraGravada> => {
    if (!MAQUINAS[maquina]) throw new Recusa("maquina desconhecida");
    const e = await travarEncomenda(tx, encomendaId); // duas leituras juntas entram uma de cada vez
    const [ultimo] = await tx
      .select()
      .from(apontamentosHora)
      .where(
        and(
          eq(apontamentosHora.encomendaId, encomendaId), eq(apontamentosHora.produtoId, maquina),
          eq(apontamentosHora.cancelado, false),
        ),
      )
      .orderBy(desc(apontamentosHora.inicio))
      .limit(1);
    const leitura = decidirLeitura(ultimo, agora);
    if (leitura === "repetida" || leitura === "conferir") return { ok: true, leitura, apontamentoId: ultimo!.id };
    if (leitura === "fim") {
      await fechar(tx, ultimo!, agora, horasEntre(ultimo!.inicio, agora), autor);
      return { ok: true, leitura, apontamentoId: ultimo!.id };
    }
    if (e.estado > ULTIMO_ESTAGIO_EM_PRODUCAO) throw new Recusa("esta encomenda ja saiu da producao");
    const [novo] = await tx
      .insert(apontamentosHora)
      .values({ encomendaId, produtoId: maquina, inicio: agora, autorInicio: autor })
      .returning({ id: apontamentosHora.id });
    await auditar(tx, autor, "horas.inicio", novo.id, null, { encomenda: encomendaId, maquina, inicio: agora });
    return { ok: true, leitura, apontamentoId: novo.id };
  });
}

async function travarApontamento(tx: Tx, id: number): Promise<Apontamento> {
  const [a] = await tx.select().from(apontamentosHora).where(eq(apontamentosHora.id, num(id))).for("update");
  if (!a) throw new Recusa("registro de horas nao encontrado");
  if (a.cancelado) throw new Recusa("registro de horas ja cancelado");
  return a;
}

/** Fecha com as horas informadas, para quando esqueceram de ler o QR no fim. */
export async function fecharComHoras(id: number, horas: number, autor: string) {
  return gravar(async (tx): Promise<Gravado> => {
    const a = await travarApontamento(tx, id);
    if (a.fim) throw new Recusa("estas horas ja foram encerradas");
    const agora = new Date();
    if (!(num(horas) >= 0.01) || horas > horasEntre(a.inicio, agora))
      throw new Recusa("horas invalidas: confira a hora de inicio");
    await fechar(tx, a, new Date(a.inicio.getTime() + horas * 3_600_000), horas, autor);
    return { ok: true };
  });
}

/** Anula um registro. Se as horas já foram para a encomenda, lança a devolução delas. */
export async function cancelarHoras(id: number, autor: string) {
  return gravar(async (tx): Promise<Gravado> => {
    const a = await travarApontamento(tx, id);
    if (a.fim && a.horas)
      await consumir(tx, { id: a.encomendaId, produtoId: a.produtoId, tipo: 4, quantidade: a.horas }, autor, true);
    await tx
      .update(apontamentosHora)
      .set({ cancelado: true, fim: a.fim ?? new Date(), autorFim: a.autorFim ?? autor })
      .where(eq(apontamentosHora.id, a.id));
    await auditar(tx, autor, "horas.cancelar", a.id, a, { cancelado: true });
    return { ok: true };
  });
}

const consulta = () =>
  banco()
    .select({
      a: apontamentosHora, produto: encomendas.produto, clienteNome: clientes.nome, maquinaNome: produtos.descricao,
    })
    .from(apontamentosHora)
    .innerJoin(encomendas, eq(encomendas.id, apontamentosHora.encomendaId))
    .innerJoin(clientes, eq(clientes.id, encomendas.clienteId))
    .innerJoin(produtos, eq(produtos.id, apontamentosHora.produtoId));

const montar = ({ a, produto, clienteNome, maquinaNome }: Awaited<ReturnType<typeof consulta>>[number]) => ({
  id: a.id, encomendaId: a.encomendaId, produtoId: a.produtoId, produto, clienteNome,
  maquina: MAQUINAS[a.produtoId] ?? maquinaNome,
  inicio: a.inicio.toISOString(), fim: a.fim?.toISOString() ?? null, horas: a.horas,
  autorInicio: a.autorInicio, autorFim: a.autorFim, cancelado: a.cancelado,
});

export async function obterApontamento(id: number) {
  const [l] = await consulta().where(eq(apontamentosHora.id, num(id)));
  return l ? montar(l) : null;
}

export async function listarApontamentos() {
  const [abertos, fechados] = await Promise.all([
    consulta().where(isNull(apontamentosHora.fim)).orderBy(apontamentosHora.inicio),
    consulta().where(isNotNull(apontamentosHora.fim)).orderBy(desc(apontamentosHora.fim)).limit(100),
  ]);
  return { abertos: abertos.map(montar), fechados: fechados.map(montar) };
}
