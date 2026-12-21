import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";

function conectar() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida: não há como ler do PostgreSQL.");
  const pool = new pg.Pool({ connectionString: url, max: 5, connectionTimeoutMillis: 10_000 });
  // conexão ociosa que cai não pode derrubar o site
  pool.on("error", (e) => console.error("PostgreSQL:", e.message));
  return drizzle(pool);
}

// no desenvolvimento o módulo recarrega; o pool fica guardado para não acumular conexões
const guarda = globalThis as { bancoMoadir?: ReturnType<typeof conectar> };
export const banco = () => (guarda.bancoMoadir ??= conectar());
