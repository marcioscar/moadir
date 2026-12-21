import pg from "pg";

export function urlDoBanco(): URL {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "Defina DATABASE_URL no .env (com o túnel aberto: postgres://moadir:SENHA@127.0.0.1:5433/moadir)",
    );
  }
  return new URL(url);
}

export const nomeDoBanco = (url: URL) => url.pathname.slice(1);

export function novoCliente(url: URL) {
  return new pg.Client({
    connectionString: url.href,
    connectionTimeoutMillis: 10_000,
  });
}
