import { useFetcher, useNavigate, useLocation } from "react-router";
import {
  UsersIcon,
  PackageIcon,
  FactoryIcon,
  Settings2,
  TrendingDown,
  FileChartColumnIcon,
  ShieldIcon,
  LogOutIcon,
  UserCircle2Icon,
  TrendingUpIcon,
  ClipboardList,
  PackagePlus,
  TruckIcon,
  ClockIcon,
  ShoppingCartIcon,
  ContactIcon,
  BoxesIcon,
  CylinderIcon,
  FolderTreeIcon,
  RulerIcon,
  DownloadIcon,
  LayersIcon,
  ListChecksIcon,
  ArrowLeftRightIcon,
  WarehouseIcon,
  CalculatorIcon,
} from "lucide-react";
import {
  Menubar,
  MenubarContent,
  MenubarItem,
  MenubarMenu,
  MenubarSeparator,
  MenubarTrigger,
} from "~/components/ui/menubar";
import { cn } from "~/lib/utils";
import { ROLE_LABEL, ROLE_LEVEL, type Role } from "~/lib/roles";

type UserInfo = { id: string; nome: string; email: string; role: Role };

const GRUPOS = [
  {
    label: "Cadastros",
    prefixos: ["/clientes", "/produtos", "/grupos", "/unidades", "/fornecedores", "/compras"],
    minRole: "gerente" as Role,
    itens: [
      { label: "Clientes", path: "/clientes", icon: UsersIcon },
      { label: "Produtos", path: "/produtos", icon: PackageIcon },
      { label: "Grupos de Produtos", path: "/grupos", icon: FolderTreeIcon },
      { label: "Unidades", path: "/unidades", icon: RulerIcon },
      { label: "Fornecedores", path: "/fornecedores", icon: ContactIcon },
      { label: "Compras", path: "/compras", icon: ShoppingCartIcon },
    ],
  },
  {
    label: "Produção",
    prefixos: ["/fila", "/atualizacao", "/encomendas", "/consumo", "/extrusoras", "/horas", "/entregas", "/entrada-estoque", "/orcamento"],
    minRole: "operador" as Role,
    itens: [
      { label: "Nova Encomenda", path: "/encomendas/nova", icon: ClipboardList },
      { label: "Fila de Produção", path: "/fila", icon: FactoryIcon },
      { label: "Atualizar Estágio", path: "/atualizacao", icon: Settings2 },
      { label: "Lançar Consumo", path: "/consumo", icon: PackagePlus },
      { label: "Extrusoras", path: "/extrusoras", icon: LayersIcon },
      { label: "Horas de Máquina", path: "/horas", icon: ClockIcon },
      { label: "Produção e Entrega", path: "/entregas", icon: TruckIcon },
      { label: "Entrada de Estoque", path: "/entrada-estoque", icon: WarehouseIcon },
      { label: "Orçamento de Sacos", path: "/orcamento", icon: CalculatorIcon },
      { label: "Orçamento de Bobinas", path: "/orcamento/bobinas", icon: CylinderIcon },
    ],
  },
  {
    label: "Estoque",
    prefixos: ["/estoque"],
    minRole: "gerente" as Role,
    itens: [
      { label: "Posição", path: "/estoque", icon: BoxesIcon },
      { label: "Contagem", path: "/estoque/contagem", icon: ListChecksIcon },
      { label: "Movimento do Dia", path: "/estoque/movimento", icon: ArrowLeftRightIcon },
    ],
  },
  {
    label: "Relatórios",
    prefixos: ["/prejuizos", "/relatorio"],
    minRole: "gerente" as Role,
    itens: [
      { label: "Prejuízo por Semana", path: "/prejuizos", icon: TrendingDown },
      { label: "Fechar Planilhas", path: "/prejuizos/fechar", icon: ListChecksIcon },
      { label: "Relatório", path: "/relatorio", icon: FileChartColumnIcon },
    ],
  },
] as const;

interface Props {
  user: UserInfo;
}

export function AppMenubar({ user }: Props) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const nivel = ROLE_LEVEL[user.role];
  const gruposVisiveis = GRUPOS.filter((g) => nivel >= ROLE_LEVEL[g.minRole]);

  return (
    <Menubar className="border-none bg-transparent p-0 shadow-none">
      {gruposVisiveis.map((grupo) => {
        const ativo = grupo.prefixos.some((p) => pathname.startsWith(p));
        return (
          <MenubarMenu key={grupo.label}>
            <MenubarTrigger
              className={cn(
                "cursor-pointer text-sm",
                ativo && "bg-accent font-medium text-accent-foreground",
              )}
            >
              {grupo.label}
            </MenubarTrigger>
            <MenubarContent>
              {grupo.itens.map((item, i) => (
                <span key={item.path}>
                  {i > 0 && <MenubarSeparator />}
                  <MenubarItem
                    onClick={() => navigate(item.path)}
                    className={cn(
                      "cursor-pointer gap-2",
                      pathname.startsWith(item.path) && "bg-accent text-accent-foreground",
                    )}
                  >
                    <item.icon className="size-4 text-muted-foreground" />
                    {item.label}
                  </MenubarItem>
                </span>
              ))}
            </MenubarContent>
          </MenubarMenu>
        );
      })}

      {user.role === "admin" && (
        <MenubarMenu>
          <MenubarTrigger
            className={cn(
              "cursor-pointer text-sm",
              pathname.startsWith("/admin") && "bg-accent font-medium text-accent-foreground",
            )}
          >
            Administração
          </MenubarTrigger>
          <MenubarContent>
            <MenubarItem
              onClick={() => navigate("/admin/usuarios")}
              className={cn(
                "cursor-pointer gap-2",
                pathname.startsWith("/admin/usuarios") && "bg-accent text-accent-foreground",
              )}
            >
              <ShieldIcon className="size-4 text-muted-foreground" />
              Usuários
            </MenubarItem>
            <MenubarSeparator />
            <MenubarItem
              onClick={() => navigate("/admin/fator")}
              className={cn(
                "cursor-pointer gap-2",
                pathname.startsWith("/admin/fator") && "bg-accent text-accent-foreground",
              )}
            >
              <TrendingUpIcon className="size-4 text-muted-foreground" />
              Fatores de Preço
            </MenubarItem>
            <MenubarSeparator />
            <MenubarItem
              onClick={() => navigate("/admin/importar")}
              className={cn(
                "cursor-pointer gap-2",
                pathname.startsWith("/admin/importar") && "bg-accent text-accent-foreground",
              )}
            >
              <DownloadIcon className="size-4 text-muted-foreground" />
              Importar do Windows
            </MenubarItem>
          </MenubarContent>
        </MenubarMenu>
      )}
    </Menubar>
  );
}

export function UserMenu({ user }: Props) {
  const fetcher = useFetcher();

  return (
    <Menubar className="border-none bg-transparent p-0 shadow-none">
      <MenubarMenu>
        <MenubarTrigger className="cursor-pointer gap-1.5 text-sm">
          <UserCircle2Icon className="size-4 text-muted-foreground" />
          <span className="max-w-36 truncate">{user.nome}</span>
        </MenubarTrigger>
        <MenubarContent align="end">
          <div className="px-2 py-1.5">
            <p className="text-xs font-medium">{user.nome}</p>
            <p className="text-xs text-muted-foreground">{user.email}</p>
            <span className="mt-1 inline-block rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium">
              {ROLE_LABEL[user.role]}
            </span>
          </div>
          <MenubarSeparator />
          <MenubarItem
            className="cursor-pointer gap-2 text-destructive focus:text-destructive"
            onSelect={() => fetcher.submit({}, { method: "post", action: "/logout" })}
          >
            <LogOutIcon className="size-4" />
            Sair
          </MenubarItem>
        </MenubarContent>
      </MenubarMenu>
    </Menubar>
  );
}
