import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { nomeDoBanco, novoCliente, urlDoBanco } from "./conexao.ts";

const url = urlDoBanco();
const cliente = novoCliente(url);
await cliente.connect();
try {
  await migrate(drizzle(cliente), { migrationsFolder: "app/db/migracoes" });
  console.log(`Migrações aplicadas em ${nomeDoBanco(url)}.`);
} finally {
  await cliente.end();
}
