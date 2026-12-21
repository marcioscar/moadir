export type Semana = {
  /** AASS, como na tabela fatores_semana */
  chave: string;
  /** AA/SS, como aparece nas telas */
  rotulo: string;
};

/**
 * Semana do sistema: conta a partir de 1º de janeiro e vira no 7º dia do ano
 * (dias 1 a 6 = semana 01). Não é a semana ISO.
 */
export function semanaDaData(dataIso: string): Semana {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(dataIso);
  if (!m) throw new RangeError(`Data inválida: ${dataIso}`);
  const dia = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const diaDoAno = Math.round((dia - Date.UTC(+m[1], 0, 1)) / 86_400_000) + 1;
  const semana = String(Math.floor((diaDoAno + 7) / 7)).padStart(2, "0");
  const ano = m[1].slice(2);
  return { chave: ano + semana, rotulo: `${ano}/${semana}` };
}

/** Semana do fechamento das planilhas: vira no 8º dia do ano, uma conta diferente da semana do fator. */
export function semanaDoFechamento(dataIso: string): { ano: number; semana: number } {
  const ano = Number(dataIso.slice(0, 4));
  const dia = Math.round((Date.parse(dataIso) - Date.UTC(ano, 0, 1)) / 86_400_000) + 1;
  return { ano, semana: Math.floor((dia + 6) / 7) };
}
