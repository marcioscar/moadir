/** Dia de hoje em Brasília: o servidor roda em UTC e viraria o dia às 21h. */
export const hoje = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
