/** Deixa só letras e números, em maiúsculas. */
export const limparDocumento = (s: string) => s.replace(/[^0-9a-z]/gi, "").toUpperCase();

function digito(texto: string, pesos: number[]): number {
  // o CNPJ pode ter letras: cada caractere vale seu código menos 48 (nos números, o próprio número)
  const soma = pesos.reduce((t, p, i) => t + p * (texto.charCodeAt(i) - 48), 0);
  return soma % 11 < 2 ? 0 : 11 - (soma % 11);
}

const repetido = (d: string) => /^(.)\1*$/.test(d);
const PESOS_CNPJ = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
const PESOS_CPF = [11, 10, 9, 8, 7, 6, 5, 4, 3, 2];

export function documentoValido(d: string): boolean {
  if (repetido(d)) return false;
  if (/^\d{11}$/.test(d))
    return digito(d, PESOS_CPF.slice(1)) === Number(d[9]) && digito(d, PESOS_CPF) === Number(d[10]);
  if (/^[0-9A-Z]{12}\d\d$/.test(d))
    return digito(d, PESOS_CNPJ.slice(1)) === Number(d[12]) && digito(d, PESOS_CNPJ) === Number(d[13]);
  return false;
}

export function formatarDocumento(d: string): string {
  if (/^\d{11}$/.test(d)) return d.replace(/^(...)(...)(...)(..)$/, "$1.$2.$3-$4");
  if (/^[0-9A-Z]{14}$/.test(d)) return d.replace(/^(..)(...)(...)(....)(..)$/, "$1.$2.$3/$4-$5");
  return d;
}
