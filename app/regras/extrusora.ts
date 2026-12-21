// Escolha da extrusora: a menos carregada entre as que servem para o filme.

/** Último estágio em que a encomenda ainda passa pela extrusão (2 = UniEx). */
export const ULTIMO_ESTAGIO_NA_EXTRUSAO = 2;

export const RESINAS = ["PEAD", "PEBD", "PELBD", "PP"] as const;

/** Resina pela 3ª letra do código do produto: "SLBN ..." é B, PEBD. */
export function resinaDoProduto(produto: string): string | null {
  const letra = /^(?:SS|SC|SL|SF|BT)([ABP])/.exec(produto)?.[1];
  return letra === "A" ? "PEAD" : letra === "B" ? "PEBD" : letra === "P" ? "PP" : null;
}

export type Extrusora = {
  id: number;
  larguraMin: number | null;
  larguraMax: number | null;
  kgPorHora: number | null;
  refileLateral: boolean;
  refileCentral: boolean;
  corona: boolean;
  resinas: string[];
  /** horas de serviço na fila */
  carga: number;
};

export type Servico = { larguraCm: number; resina: string | null; refile: string; tratamento: string };

export const serve = (m: Extrusora, s: Servico): boolean =>
  !!m.kgPorHora &&
  s.larguraCm >= (m.larguraMin ?? 0) &&
  s.larguraCm <= (m.larguraMax ?? Infinity) &&
  (!s.resina || m.resinas.includes(s.resina)) &&
  (!s.tratamento || m.corona) &&
  (s.refile !== "C" || m.refileCentral) &&
  (s.refile !== "1" && s.refile !== "2" ? true : m.refileLateral);

export function sugerirExtrusora(maquinas: Extrusora[], s: Servico): number | null {
  const servem = maquinas.filter((m) => serve(m, s)).sort((a, b) => a.carga - b.carga || a.id - b.id);
  return servem[0]?.id ?? null;
}

export const horasDaCarga = (kg: number, kgPorHora: number) => Math.round((kg / kgPorHora) * 100) / 100;
