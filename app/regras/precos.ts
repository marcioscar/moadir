import { dec, paraBruto } from "./decimal.ts";

/** Fator que não altera o preço; vale também quando a semana não tem fator. */
export const FATOR_BASE = 10_000;

export const fatorOuBase = (fator: number | null | undefined) => fator || FATOR_BASE;

/** Índice do cadastro → preço em centavos na semana do fator. */
export const precoDoIndice = (indice: number, fator: number) =>
  dec(indice).vezes(fator).dividirInteiro(FATOR_BASE).numero();

/** Preço de hoje, em reais → índice gravado no cadastro (inverso de precoDoIndice). */
export function indiceDoPreco(reais: number | string, fator: number): number {
  return dec(paraBruto(reais, 2))
    .vezes(FATOR_BASE)
    .mais(Math.floor(fator / 2))
    .dividirInteiro(fator)
    .numero();
}
