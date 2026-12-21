const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export const qty = (v: number, dec: number) =>
  (v / 10 ** dec).toLocaleString("pt-BR", {
    minimumFractionDigits: dec,
    maximumFractionDigits: dec,
  });

export const centavos = (v: number) => brl.format(v / 100);

export const TIPO_MOV: Record<number, string> = {
  1: "Entrada",
  2: "Saída",
  3: "Transferência",
  4: "Devolução/Apara",
  5: "Ajuste",
  6: "Cancelamento",
};

export function fmtData(iso: string) {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

/** Data e hora em Brasília: servidor e celular mostram o mesmo. */
export const fmtHora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
  });

/** 1,5 → "1h30" */
export function fmtDuracao(horas: number) {
  const min = Math.round(horas * 60);
  return `${Math.floor(min / 60)}h${String(min % 60).padStart(2, "0")}`;
}

export const fmtQtd = (v: number, casas = 3) => v.toLocaleString("pt-BR", { maximumFractionDigits: casas });
