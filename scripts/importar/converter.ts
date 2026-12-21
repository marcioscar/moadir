const UTF8 = new TextDecoder("utf-8", { fatal: true });

/** latin1 → texto. Alguns registros feitos pela web foram gravados em UTF-8. */
export function texto(bruto: string | undefined): string | null {
  if (!bruto) return null;
  let s = bruto;
  if (/[\x80-\xff]/.test(s)) {
    try {
      s = UTF8.decode(Buffer.from(s, "latin1"));
    } catch {
      // é latin1 de verdade: já está certo
    }
  }
  s = s.replace(/[\x00-\x1f\x7f]+/g, " ").trim();
  return s === "" ? null : s;
}

/** Registro original, só sem o byte zero que o PostgreSQL não aceita. */
export const legado = (bruto: string) => bruto.replaceAll("\0", "");

/** Inteiro do MUMPS. Vazio vale 0, como no original; outro texto dá null. */
export function inteiro(s: string | undefined): number | null {
  if (s === undefined || s.trim() === "") return 0;
  if (!/^\s*-?\d+(\.0*)?\s*$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) ? n : null;
}

const iso = (ano: number, mes: number, dia: number): string | null => {
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  const certa =
    d.getUTCFullYear() === ano &&
    d.getUTCMonth() === mes - 1 &&
    d.getUTCDate() === dia;
  return certa && ano >= 1950 && ano <= 2035 ? d.toISOString().slice(0, 10) : null;
};

/** DDMMAAAA, DDMMAA ou DD/MM/AAAA → AAAA-MM-DD; null se não for data. */
export function data(s: string | undefined): string | null {
  const m = /^(\d\d)\/?(\d\d)\/?(\d{4}|\d\d)$/.exec((s ?? "").trim());
  if (!m) return null;
  let ano = Number(m[3]);
  if (m[3].length === 2) ano += ano <= 40 ? 2000 : 1900;
  return iso(ano, Number(m[2]), Number(m[1]));
}

const DIA_ZERO = Date.UTC(1840, 11, 31);
/** Dia do $HOROLOG → AAAA-MM-DD */
export const dataHorolog = (dia: number) =>
  new Date(DIA_ZERO + dia * 86_400_000).toISOString().slice(0, 10);
export const horologDe = (dataIso: string) =>
  Math.round((Date.parse(dataIso) - DIA_ZERO) / 86_400_000);

/** Mesma conta de $$ZH: base 37 dos 3 primeiros caracteres. */
export function hashUnidade(u: string): number {
  const v = (c: string | undefined) =>
    c === undefined
      ? 0
      : c >= "A" && c <= "Z"
        ? c.charCodeAt(0) - 64
        : c >= "0" && c <= "9"
          ? c.charCodeAt(0) - 21
          : 0;
  return v(u[0]) * 1369 + v(u[1]) * 37 + v(u[2]);
}

export function unidadeDoHash(h: number): string {
  const c = (n: number) =>
    n === 0 ? "" : n <= 26 ? String.fromCharCode(n + 64) : String.fromCharCode(n + 21);
  return c(Math.floor(h / 1369)) + c(Math.floor(h / 37) % 37) + c(h % 37);
}

export const comCasas = (bruto: number, casas: number) =>
  Number((bruto / 10 ** casas).toFixed(casas));

/** "2559", "162*-162" → número do documento e encomenda em que foi usado */
export function documento(s: string): { numero: string | null; encomenda: number | null } {
  const m = /^(.*?)\*?(?:-(\d{1,6}))?$/.exec(s.trim());
  return {
    numero: m?.[1] ? m[1] : null,
    encomenda: m?.[2] ? Number(m[2]) : null,
  };
}
