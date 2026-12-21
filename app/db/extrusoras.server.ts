// Extrusoras: cadastro, fila de serviço de cada uma, baixa e relatório.
import { and, asc, desc, eq, gte, lte, sql } from "drizzle-orm";
import {
  horasDaCarga, resinaDoProduto, RESINAS, sugerirExtrusora, ULTIMO_ESTAGIO_NA_EXTRUSAO, type Extrusora,
} from "../regras/extrusora.ts";
import { banco } from "./cliente.server.ts";
import { hoje } from "./hoje.server.ts";
import { clientes, encomendas, extrusoraCargas, extrusoraResinas, extrusoras, guias } from "./schema.ts";
import { auditar, dataValida, gravar, inteiro, num, Recusa, type Gravado, type Tx } from "./transacao.server.ts";

/** Na fila: sem baixa e com a encomenda ainda na extrusão. Quem já passou adiante saiu da máquina. */
const naFila = sql<boolean>`(NOT ${extrusoraCargas.terminada} AND coalesce(${encomendas.estado}, 0) <= ${ULTIMO_ESTAGIO_NA_EXTRUSAO})`;

const consultaCargas = () =>
  banco()
    .select({
      extrusoraId: extrusoraCargas.extrusoraId, guiaNumero: extrusoraCargas.guiaNumero, data: extrusoraCargas.data,
      kg: extrusoraCargas.quantidadeKg, horas: extrusoraCargas.horas, naFila, produto: encomendas.produto,
      clienteNome: clientes.nome,
    })
    .from(extrusoraCargas)
    .leftJoin(encomendas, eq(encomendas.id, extrusoraCargas.guiaNumero))
    .leftJoin(clientes, eq(clientes.id, encomendas.clienteId));

async function lerMaquinas() {
  const [maquinas, resinas, fila] = await Promise.all([
    banco().select().from(extrusoras).orderBy(asc(extrusoras.id)),
    banco().select().from(extrusoraResinas),
    consultaCargas().where(naFila).orderBy(asc(extrusoraCargas.data), asc(extrusoraCargas.guiaNumero)),
  ]);
  return maquinas.map((m) => {
    const cargas = fila.filter((c) => c.extrusoraId === m.id);
    return {
      ...m, cargas,
      // o sistema antigo deixou espaço e repetição em alguns nomes
      resinas: [...new Set(resinas.filter((r) => r.extrusoraId === m.id).map((r) => r.resina.trim()))].sort(),
      carga: Math.round(cargas.reduce((t, c) => t + c.horas, 0) * 100) / 100,
      kg: cargas.reduce((t, c) => t + c.kg, 0),
    } satisfies Extrusora & Record<string, unknown>;
  });
}

export async function telaDeExtrusoras() {
  const [maquinas, semMaquina] = await Promise.all([
    lerMaquinas(),
    banco()
      .select({
        id: encomendas.id, produto: encomendas.produto, clienteNome: clientes.nome, larguraMm: guias.larguraExtrusaoMm,
        refile: guias.refile, tratamento: guias.tratamento, entrega: guias.dataEntrega,
        gramas: sql<number>`(SELECT coalesce(sum(i.peso_gramas), 0)::float8 FROM guia_itens i WHERE i.guia_numero = guias.numero)`,
      })
      .from(guias)
      .innerJoin(encomendas, eq(encomendas.id, guias.numero))
      .innerJoin(clientes, eq(clientes.id, encomendas.clienteId))
      .where(
        and(
          lte(encomendas.estado, ULTIMO_ESTAGIO_NA_EXTRUSAO),
          sql`NOT EXISTS (SELECT 1 FROM extrusora_cargas c WHERE c.guia_numero = guias.numero)`,
        ),
      )
      .orderBy(desc(encomendas.id)),
  ]);
  return {
    maquinas, hoje: hoje(),
    semMaquina: semMaquina.map((g) => {
      const larguraCm = (g.larguraMm ?? 0) / 10;
      const resina = resinaDoProduto(g.produto);
      return {
        id: g.id, produto: g.produto, clienteNome: g.clienteNome, entrega: g.entrega ?? "", larguraCm, resina,
        kg: Math.round(g.gramas / 100) / 10,
        sugestao: sugerirExtrusora(maquinas, { larguraCm, resina, refile: g.refile ?? "", tratamento: g.tratamento ?? "" }),
      };
    }),
  };
}

export async function darCarga(p: { guia: number; extrusoraId: number; kg: number; data: string }, autor: string) {
  return gravar(async (tx): Promise<Gravado> => {
    // trava a guia: dois cliques não põem o mesmo serviço em duas máquinas
    const [g] = await tx.select().from(guias).where(eq(guias.numero, inteiro(p.guia))).for("update");
    if (!g) throw new Recusa("guia de servico nao encontrada");
    const [m] = await tx.select().from(extrusoras).where(eq(extrusoras.id, inteiro(p.extrusoraId)));
    if (!m) throw new Recusa("escolha a extrusora");
    if (!m.kgPorHora) throw new Recusa("informe a producao por hora no cadastro da extrusora");
    const [ja] = await tx.select().from(extrusoraCargas).where(eq(extrusoraCargas.guiaNumero, g.numero)).limit(1);
    if (ja) throw new Recusa(`esta guia ja esta na extrusora ${ja.extrusoraId}`);
    const data = dataValida(p.data);
    if (!data) throw new Recusa("data invalida");
    const quantidadeKg = Math.round(num(p.kg) * 1000) / 1000;
    if (quantidadeKg <= 0) throw new Recusa("informe os quilos");
    const carga = { extrusoraId: m.id, guiaNumero: g.numero, data, quantidadeKg, horas: horasDaCarga(quantidadeKg, m.kgPorHora) };
    await tx.insert(extrusoraCargas).values(carga);
    await auditar(tx, autor, "extrusora.carga", g.numero, null, carga);
    return { ok: true };
  });
}

async function travarCarga(tx: Tx, extrusoraId: number, guia: number) {
  const daCarga = and(eq(extrusoraCargas.extrusoraId, inteiro(extrusoraId)), eq(extrusoraCargas.guiaNumero, inteiro(guia)));
  const [c] = await tx.select().from(extrusoraCargas).where(daCarga).for("update");
  if (!c) throw new Recusa("servico nao encontrado nesta extrusora");
  if (c.terminada) throw new Recusa("este servico ja teve baixa");
  return { c, daCarga };
}

export const darBaixa = (extrusoraId: number, guia: number, autor: string) =>
  gravar(async (tx): Promise<Gravado> => {
    const { c, daCarga } = await travarCarga(tx, extrusoraId, guia);
    await tx.update(extrusoraCargas).set({ terminada: true }).where(daCarga);
    await auditar(tx, autor, "extrusora.baixa", c.guiaNumero, c, { terminada: true });
    return { ok: true };
  });

/** Volta para a lista sem extrusora, para pôr em outra. */
export const tirarCarga = (extrusoraId: number, guia: number, autor: string) =>
  gravar(async (tx): Promise<Gravado> => {
    const { c, daCarga } = await travarCarga(tx, extrusoraId, guia);
    await tx.delete(extrusoraCargas).where(daCarga);
    await auditar(tx, autor, "extrusora.tirar", c.guiaNumero, c, null);
    return { ok: true };
  });

export type DadosExtrusora = {
  id: number; larguraMin: number; larguraMax: number; kgPorHora: number;
  refileLateral: boolean; refileCentral: boolean; corona: boolean; resinas: string[];
};

export const salvarExtrusora = (p: DadosExtrusora, nova: boolean, autor: string) =>
  gravar(async (tx): Promise<Gravado> => {
    const id = inteiro(p.id);
    if (id < 1 || id > 999) throw new Recusa("numero da extrusora invalido");
    const [antes] = await tx.select().from(extrusoras).where(eq(extrusoras.id, id)).for("update");
    if (nova && antes) throw new Recusa("ja existe extrusora com este numero");
    if (!nova && !antes) throw new Recusa("extrusora nao encontrada");
    if (!(p.larguraMax > 0) || !(num(p.larguraMin) >= 0) || num(p.larguraMin) > p.larguraMax) throw new Recusa("larguras invalidas");
    if (!(p.kgPorHora > 0)) throw new Recusa("informe a producao por hora");
    const resinas = RESINAS.filter((r) => p.resinas.includes(r));
    if (!resinas.length) throw new Recusa("marque pelo menos uma resina");
    const { refileLateral, refileCentral, corona, larguraMax, kgPorHora } = p;
    const dados = { larguraMin: num(p.larguraMin) || null, larguraMax, kgPorHora, refileLateral, refileCentral, corona };
    await tx.insert(extrusoras).values({ id, ...dados }).onConflictDoUpdate({ target: extrusoras.id, set: dados });
    await tx.delete(extrusoraResinas).where(eq(extrusoraResinas.extrusoraId, id));
    await tx.insert(extrusoraResinas).values(resinas.map((resina) => ({ extrusoraId: id, resina })));
    await auditar(tx, autor, nova ? "extrusora.criar" : "extrusora.alterar", id, antes ?? null, { ...dados, resinas });
    return { ok: true };
  });

export async function obterExtrusora(id: number) {
  const m = (await lerMaquinas()).find((x) => x.id === id);
  if (!m) return null;
  const { cargas: _c, ...dados } = m;
  return dados;
}

export async function relatorioDasExtrusoras(de: string, ate: string) {
  const cargas = await consultaCargas()
    .where(and(gte(extrusoraCargas.data, de), lte(extrusoraCargas.data, ate)))
    .orderBy(asc(extrusoraCargas.extrusoraId), asc(extrusoraCargas.data), asc(extrusoraCargas.guiaNumero));
  const porMaquina = new Map<number, { extrusoraId: number; servicos: number; kgFeitos: number; kgNaFila: number; horas: number }>();
  for (const c of cargas) {
    const t = porMaquina.get(c.extrusoraId) ?? { extrusoraId: c.extrusoraId, servicos: 0, kgFeitos: 0, kgNaFila: 0, horas: 0 };
    t.servicos++;
    t.horas += c.horas;
    if (c.naFila) t.kgNaFila += c.kg;
    else t.kgFeitos += c.kg;
    porMaquina.set(c.extrusoraId, t);
  }
  return { cargas, totais: [...porMaquina.values()] };
}
