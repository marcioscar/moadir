/**
 * Decimal exato. O MUMPS calcula em decimal; em ponto flutuante, 1.005 * 100
 * vira 100.49999 e o centavo muda. Aqui o valor é n / 10^casas.
 */
export class Decimal {
  readonly n: bigint;
  readonly casas: number;

  constructor(n: bigint, casas = 0) {
    while (casas > 0 && n % 10n === 0n) {
      n /= 10n;
      casas--;
    }
    this.n = n;
    this.casas = casas;
  }

  static de(v: Decimal | number | string): Decimal {
    if (v instanceof Decimal) return v;
    const m = /^(-?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(String(v).trim());
    if (!m || (!m[2] && !m[3])) throw new RangeError(`Número inválido: ${v}`);
    const fracao = m[3] ?? "";
    const casas = fracao.length - Number(m[4] ?? 0);
    const n = BigInt(`${m[1]}${m[2]}${fracao}`);
    return casas >= 0 ? new Decimal(n, casas) : new Decimal(n * 10n ** BigInt(-casas));
  }

  vezes(outro: Decimal | number): Decimal {
    const o = Decimal.de(outro);
    return new Decimal(this.n * o.n, this.casas + o.casas);
  }

  mais(outro: Decimal | number): Decimal {
    const o = Decimal.de(outro);
    const c = Math.max(this.casas, o.casas);
    return new Decimal(this.escalado(c) + o.escalado(c), c);
  }

  /** Divisão inteira do MUMPS (`\`): corta a fração, em direção ao zero. */
  dividirInteiro(por: Decimal | number): Decimal {
    const o = Decimal.de(por);
    if (o.n === 0n) throw new RangeError("Divisão por zero");
    const c = Math.max(this.casas, o.casas);
    return new Decimal(this.escalado(c) / o.escalado(c));
  }

  /** Arredonda para `casas`, com 5 para longe do zero, e devolve o inteiro escalado. */
  arredondar(casas = 0): number {
    const sobra = this.casas - casas;
    if (sobra <= 0) return inteiroSeguro(this.escalado(casas));
    const p = 10n ** BigInt(sobra);
    const abs = this.n < 0n ? -this.n : this.n;
    const r = (abs + p / 2n) / p;
    return inteiroSeguro(this.n < 0n ? -r : r);
  }

  get positivo() {
    return this.n > 0n;
  }

  numero(): number {
    return this.casas === 0 ? inteiroSeguro(this.n) : Number(this.toString());
  }

  toString(): string {
    const abs = (this.n < 0n ? -this.n : this.n).toString().padStart(this.casas + 1, "0");
    const corte = abs.length - this.casas;
    return (this.n < 0n ? "-" : "") + abs.slice(0, corte) + (this.casas ? `.${abs.slice(corte)}` : "");
  }

  private escalado(casas: number): bigint {
    return this.n * 10n ** BigInt(casas - this.casas);
  }
}

function inteiroSeguro(n: bigint): number {
  const v = Number(n);
  if (!Number.isSafeInteger(v)) throw new RangeError(`Valor grande demais: ${n}`);
  return v;
}

export const dec = Decimal.de;

/** Quantidade ou valor digitado → inteiro na menor unidade (2,5 com 3 casas → 2500). */
export const paraBruto = (valor: number | string, casas: number) => dec(valor).arredondar(casas);
