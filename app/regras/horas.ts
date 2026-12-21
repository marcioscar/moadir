// Horas de máquina pela leitura do QR da guia: a primeira leitura marca o início, a seguinte o fim.

/** Hora centesimal: 1,50 é uma hora e meia. */
export const UNIDADE_HORA = "HC";

/** Código do produto hora-máquina de cada etapa. */
export const MAQUINAS: Record<number, string> = {
  1: "Extrusão",
  5: "Setup da impressão",
  2: "Impressão",
  4: "Corte e solda",
  3: "Refiladeira",
};

const HORA_MS = 3_600_000;
/** Duas leituras tão próximas são a mesma, feita sem querer. */
export const RELEITURA_MS = 60_000;
/** Acima disso, o mais provável é que tenham esquecido de ler no fim. */
export const LIMITE_HORAS = 24;

export const horasEntre = (inicio: Date, fim: Date): number =>
  Math.max(0.01, Math.round(((fim.getTime() - inicio.getTime()) / HORA_MS) * 100) / 100);

export type Leitura = "inicio" | "fim" | "repetida" | "conferir";

export function decidirLeitura(ultimo: { inicio: Date; fim: Date | null } | undefined, agora: Date): Leitura {
  if (!ultimo) return "inicio";
  if (agora.getTime() - (ultimo.fim ?? ultimo.inicio).getTime() < RELEITURA_MS) return "repetida";
  if (ultimo.fim) return "inicio";
  return horasEntre(ultimo.inicio, agora) > LIMITE_HORAS ? "conferir" : "fim";
}
