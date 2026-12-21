import { dec, paraBruto } from "./decimal.ts";

export const CONSUMO = 2;
export const DEVOLUCAO = 4;
/** Da UniMat (6) em diante a encomenda não recebe mais lançamentos. */
const ULTIMO_ESTADO_ABERTO = 5;

/** Operações que devolvem valor à encomenda: entrada, estorno de saída e perda. */
const creditaEncomenda = (operacao: number) =>
  operacao === 1 || operacao === 4 || operacao === 6;

/** Custo da encomenda: positivo quando gasta, negativo quando devolve. */
export const comSinal = (operacao: number, valor: number): number =>
  creditaEncomenda(operacao) && valor !== 0 ? -valor : valor;

/** Valor em centavos de um material ou hora-máquina; negativo quando é devolução. */
export function valorDoConsumo(c: {
  operacao: number;
  quantidadeBruta: number;
  casas: number;
  indiceCusto: number;
  fator: number;
}): number {
  // as duas divisões cortam a fração, nesta ordem: juntá-las muda centavos
  const valor = dec(c.indiceCusto)
    .vezes(c.fator)
    .dividirInteiro(10 ** c.casas)
    .vezes(c.quantidadeBruta)
    .dividirInteiro(10_000)
    .numero();
  return comSinal(c.operacao, valor);
}

export type ResultadoConsumo =
  | { ok: true; quantidadeBruta: number; saldoBruto: number; valorCentavos: number }
  | { ok: false; erro: string };

/** Confere e calcula um lançamento de consumo, sem gravar nada. */
export function calcularConsumo(p: {
  estadoEncomenda: number;
  operacao: number;
  quantidade: number | string;
  unidade: string;
  casas: number;
  saldoBruto: number;
  indiceCusto: number;
  fator: number;
  exigeSaldo?: boolean;
}): ResultadoConsumo {
  const erro = (texto: string) => ({ ok: false as const, erro: texto });
  if (p.operacao !== CONSUMO && p.operacao !== DEVOLUCAO)
    return erro("tipo deve ser 2 (Consumo) ou 4 (Devolucao)");
  if (!dec(p.quantidade).positivo) return erro("quantidade deve ser maior que zero");
  if (p.estadoEncomenda > ULTIMO_ESTADO_ABERTO)
    return erro(`encomenda ja fechada (estado ${p.estadoEncomenda}) - nao aceita novos lancamentos`);
  const quantidadeBruta = paraBruto(p.quantidade, p.casas);
  if (quantidadeBruta <= 0) return erro("quantidade invalida para a unidade do produto");
  if (p.exigeSaldo !== false && p.operacao === CONSUMO && quantidadeBruta > p.saldoBruto) {
    const saldo = (p.saldoBruto / 10 ** p.casas).toFixed(p.casas);
    return erro(`quantidade maior que o disponivel (${saldo} ${p.unidade})`);
  }
  return {
    ok: true,
    quantidadeBruta,
    saldoBruto: p.saldoBruto + (p.operacao === CONSUMO ? -quantidadeBruta : quantidadeBruta),
    valorCentavos: valorDoConsumo({ ...p, quantidadeBruta }),
  };
}
