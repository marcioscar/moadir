// Base das gravações: transação, auditoria, contadores e leitura dos campos de formulário.
import { eq } from "drizzle-orm";
import { paraBruto } from "../regras/decimal.ts";
import { fatorOuBase } from "../regras/precos.ts";
import { semanaDaData } from "../regras/semana.ts";
import { banco } from "./cliente.server.ts";
import { hoje } from "./hoje.server.ts";
import { auditoria, fatoresSemana, parametros, unidades } from "./schema.ts";

export type Tx = Parameters<Parameters<ReturnType<typeof banco>["transaction"]>[0]>[0];

/** Recusa por regra de negócio: desfaz a transação e vira mensagem na tela. */
export class Recusa extends Error {}

export async function gravar<T extends { ok: boolean; erro?: string }>(acao: (tx: Tx) => Promise<T>): Promise<T> {
  try {
    return await banco().transaction(acao);
  } catch (e) {
    if (e instanceof Recusa) return { ok: false, erro: e.message } as T;
    throw e;
  }
}

export const auditar = (tx: Tx, autor: string, acao: string, chave: string | number, antes: unknown, depois: unknown) =>
  tx.insert(auditoria).values({ autor, acao, chave: String(chave), antes: antes ?? null, depois: depois ?? null });

/** Campo numérico vazio ou inválido vale 0, como sempre valeu nestas telas. */
export const num = (v: number) => (Number.isFinite(v) ? v : 0);
export const inteiro = (v: number) => Math.trunc(num(v));
export const centavos = (reais: number) => paraBruto(num(reais), 2);
export const comCasas = (v: number, casas: number) => paraBruto(num(v), casas) / 10 ** casas;
export const textoOuNulo = (s: string) => s.trim() || null;

export function dataValida(s: string | undefined): string | null {
  if (!s || !/^\d{4}-\d\d-\d\d$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s) ? s : null;
}

export async function casasDaUnidade(tx: Tx, codigo: string): Promise<number> {
  const [u] = await tx.select().from(unidades).where(eq(unidades.codigo, codigo));
  if (!u) throw new Recusa("unidade nao cadastrada");
  return u.casas;
}

export async function fatorEm(tx: Tx, data: string): Promise<number> {
  const [f] = await tx.select().from(fatoresSemana).where(eq(fatoresSemana.semana, semanaDaData(data).chave));
  return fatorOuBase(f?.fator);
}

/** Lê um contador travando a linha: dois pedidos ao mesmo tempo não pegam o mesmo número. */
export async function lerContador(tx: Tx, chave: string): Promise<number> {
  const [p] = await tx.select().from(parametros).where(eq(parametros.chave, chave)).for("update");
  if (!p) throw new Error(`Contador ${chave} não existe`);
  return Number(p.valor);
}
export const salvarContador = (tx: Tx, chave: string, valor: number) =>
  tx.update(parametros).set({ valor: String(valor) }).where(eq(parametros.chave, chave));

export type Gravado = { ok: boolean; erro?: string };

/** Data de um movimento físico: precisa existir e não pode estar no futuro. */
export function dataDoMovimento(s: string): string {
  const data = dataValida(s);
  if (!data) throw new Recusa("data invalida");
  if (data > hoje()) throw new Recusa("a data nao pode ser futura");
  return data;
}

export function quantidadeDoMovimento(q: number, casas: number): number {
  const bruta = paraBruto(num(q), casas);
  if (bruta <= 0) throw new Recusa("quantidade deve ser maior que zero");
  return bruta;
}
