import {
  type RouteConfig,
  index,
  layout,
  route,
} from "@react-router/dev/routes";

export default [
  // Rotas públicas (sem layout autenticado)
  route("login", "routes/login.tsx"),
  route("logout", "routes/logout.ts"),
  route("trocar-senha", "routes/trocar-senha.tsx"),

  // Leitura do QR da guia no celular (vale o código do QR ou o login)
  route("h/ok/:id", "routes/h.ok.$id.tsx"),
  route("h/:id/:maquina", "routes/h.$id.$maquina.tsx"),

  // Rotas protegidas (dentro do layout autenticado)
  layout("layouts/app-layout.tsx", [
    index("routes/dashboard.tsx"),
    route("clientes", "routes/clientes.tsx"),
    route("clientes/novo", "routes/clientes.novo.tsx"),
    route("clientes/:id/editar", "routes/clientes.$id.editar.tsx"),
    route("clientes/:id", "routes/clientes.$id.tsx"),
    route("produtos", "routes/produtos.tsx"),
    route("produtos/novo", "routes/produtos.novo.tsx"),
    route("produtos/:id/editar", "routes/produtos.$id.editar.tsx"),
    route("fila", "routes/fila.tsx"),
    route("consumo", "routes/consumo.tsx"),
    route("entregas", "routes/entregas.tsx"),
    route("entregas/:id", "routes/entregas.$id.tsx"),
    route("horas", "routes/horas.tsx"),
    route("fornecedores", "routes/fornecedores.tsx"),
    route("fornecedores/novo", "routes/fornecedores.novo.tsx"),
    route("fornecedores/:id", "routes/fornecedores.$id.tsx"),
    route("compras", "routes/compras.tsx"),
    route("compras/nova", "routes/compras.nova.tsx"),
    route("compras/:numero", "routes/compras.$numero.tsx"),
    route("estoque", "routes/estoque.tsx"),
    route("estoque/contagem", "routes/estoque.contagem.tsx"),
    route("estoque/movimento", "routes/estoque.movimento.tsx"),
    route("estoque/:id", "routes/estoque.$id.tsx"),
    route("extrusoras", "routes/extrusoras.tsx"),
    route("extrusoras/relatorio", "routes/extrusoras.relatorio.tsx"),
    route("extrusoras/:id", "routes/extrusoras.$id.tsx"),
    route("entrada-estoque", "routes/entrada-estoque.tsx"),
    route("planilha/:id", "routes/planilha.$id.tsx"),
    route("atualizacao", "routes/atualizacao.tsx"),
    route("prejuizos", "routes/prejuizos.tsx"),
    route("relatorio", "routes/relatorio.tsx"),
    route("admin/usuarios", "routes/admin.usuarios.tsx"),
    route("admin/fator", "routes/admin.fator.tsx"),
    route("encomendas/nova", "routes/encomendas.nova.tsx"),
    route("encomendas/:id/editar", "routes/encomendas.$id.editar.tsx"),
    route("encomendas/:id/consumo", "routes/encomendas.$id.consumo.tsx"),
    route("guia-servico/:id", "routes/guia-servico.$id.tsx"),
    route("orcamento", "routes/orcamento.tsx"),
  ]),

  // API routes (sem layout)
  route("api/cliente", "routes/api.cliente.ts"),
  route("api/clientes", "routes/api.clientes.ts"),
  route("api/produto", "routes/api.produto.ts"),
  route("api/produtos", "routes/api.produtos.ts"),
  route("api/encomendas/detalhe", "routes/api.encomendas.detalhe.ts"),
  route("api/encomenda-estado", "routes/api.encomenda-estado.ts"),
  route("api/planilha", "routes/api.planilha.ts"),
] satisfies RouteConfig;
