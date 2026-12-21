import { createHmac, timingSafeEqual } from "node:crypto";
import { getUsuarioLogado, requireUsuario, SESSION_SECRET } from "~/lib/auth.server";

/**
 * Código que vai no QR de cada etapa. Quem tem a guia na mão registra sem login; quem só
 * adivinha o endereço, não. Depende do SESSION_SECRET: trocá-lo invalida as guias impressas.
 */
export const codigoDoQr = (encomendaId: number, maquina: number) =>
  createHmac("sha256", SESSION_SECRET).update(`qr-horas:${encomendaId}:${maquina}`).digest("base64url").slice(0, 16);

export function enderecosDoQr(encomendaId: number, maquinas: number[]): Record<number, string> {
  // o papel precisa do endereço público, mesmo que a guia seja aberta por outro
  const site = process.env.SITE_URL ?? "https://fabrica.empacatacadista.com.br";
  return Object.fromEntries(
    maquinas.map((m) => [m, `${site}/h/${encomendaId}/${m}?c=${codigoDoQr(encomendaId, m)}`]),
  );
}

/** Quem está registrando: o usuário, se houver login; senão, basta o código certo do QR. */
export async function autorDaLeitura(request: Request, encomendaId: number, maquina: number): Promise<string> {
  const usuario = await getUsuarioLogado(request);
  if (usuario) return usuario.email;
  const lido = Buffer.from(new URL(request.url).searchParams.get("c") ?? "");
  const certo = Buffer.from(codigoDoQr(encomendaId, maquina));
  if (lido.length === certo.length && timingSafeEqual(lido, certo)) return "QR da guia";
  return (await requireUsuario(request)).email;
}
