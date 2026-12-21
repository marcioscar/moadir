// Produção pronta, entrega ao cliente e entrada de material.
import { dec } from "./decimal.ts";

export const PRODUZIDA = 6;
export const ENTREGUE_PARTE = 7;
export const ENTREGUE_TUDO = 8;
/** Último estágio em que a encomenda ainda recebe consumo. */
const ANTES_DE_PRONTA = 5;

/** Operações de estoque: o estorno desfaz a entrada ou a saída sem apagá-la. */
export const ENTRADA = 1;
export const SAIDA = 2;
export const ESTORNO_ENTRADA = 3;
export const ESTORNO_SAIDA = 4;

/** Alíquota de IPI (%) pela letra da classificação fiscal, de A a H. */
const IPI_POR_LETRA = [15, 16, 5, 12, 0, 15, 12, 16];

export function ipiCentavos(valorCentavos: number, classifFiscal: string | null, tributa: boolean): number {
  const letra = (classifFiscal ?? "").charCodeAt(0) - 65;
  const pct = tributa ? (IPI_POR_LETRA[letra] ?? 0) : 0;
  return dec(valorCentavos).vezes(pct).dividirInteiro(100).numero();
}

/** Valor de uma quantidade ao preço unitário, cortando a fração de centavo. */
export const valorDaQuantidade = (precoCentavos: number, quantidadeBruta: number, casas: number): number =>
  dec(precoCentavos).vezes(quantidadeBruta).dividirInteiro(10 ** casas).numero();

export function estadoAposProducao(estado: number, concluida: boolean): number {
  if (estado >= ENTREGUE_PARTE) return estado;
  return concluida ? PRODUZIDA : estado;
}

/** Saiu tudo o que havia em estoque: está entregue, a menos que ainda falte produzir. */
export const estadoAposEntrega = (saldoBruto: number, faltaProduzir: boolean): number =>
  saldoBruto > 0 || faltaProduzir ? ENTREGUE_PARTE : ENTREGUE_TUDO;

/** Estágio depois de desfazer uma produção ou entrega. */
export function estadoAposEstorno(p: { estado: number; saldoBruto: number; entregueBruto: number }): number {
  if (p.estado < PRODUZIDA) return p.estado;
  if (p.entregueBruto > 0) return ENTREGUE_PARTE;
  return p.saldoBruto > 0 ? PRODUZIDA : ANTES_DE_PRONTA;
}
