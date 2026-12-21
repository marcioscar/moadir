# moadir — Dashboard EMPAC

Dashboard administrativo da **EMPAC** (clientes, produtos, relatórios de
prejuízo) que consome a API do ERP em YottaDB.

🔗 **Produção:** https://fabrica.empacatacadista.com.br

- **Stack:** React Router 8 (SSR) · React 19 · Tailwind v4 · shadcn/ui · TanStack Table
- **Dados:** API REST do ERP (YottaDB) na VPS, consumida nos `loader`s (server-side, sem CORS)

## Documentação

| Guia | Conteúdo |
|---|---|
| 📄 [Editar e adicionar rotinas na API (YottaDB)](docs/api-yottadb.md) · [PDF](docs/api-yottadb.pdf) | Como editar/criar rotinas MUMPS e expô-las como endpoints |

## Desenvolvimento

```bash
pnpm install
pnpm run dev          # http://localhost:5173
pnpm run typecheck    # valida tipos (roda também no CI)
pnpm run build        # build de produção
```

Os dados ficam no PostgreSQL da VPS, que só responde dentro dela. Para desenvolver,
abra o túnel com `pnpm run tunel` e defina `DATABASE_URL` no `.env` (veja
`scripts/banco/conexao.ts`). Atenção: esse é o banco de produção.

Mudou `app/db/schema.ts`? Rode `pnpm run banco:gerar` e `pnpm run banco:migrar` antes
do push: a publicação não aplica migrações.

## Deploy

**Automático:** basta `git push` na branch `main`. A VPS publica sozinha em
~1 min (deploy *pull* via systemd timer — ver `deploy/`). O GitHub Actions
roda só o typecheck (CI).

**Manual** (na VPS): `ssh Moadir 'bash /opt/moadir/deploy/setup.sh'`

Estrutura de deploy em [`deploy/`](deploy/): `setup.sh` (provisiona/atualiza),
`pull-deploy.sh` + units do `systemd` (timer), `nginx-moadir.conf`,
`moadir.service`.

## Estrutura

```
app/
  routes/           # páginas (dashboard, clientes, produtos, relatorio)
  components/ui/     # shadcn + DataTable reutilizável
  db/                # esquema, consultas e gravações no PostgreSQL
  regras/            # cálculos de custo, preço, guia, orçamento e consumo
  lib/api.ts         # formatos trocados entre servidor e telas
deploy/              # scripts e configs de deploy (systemd, nginx)
docs/                # documentação
```
