import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import {
  LayoutDashboard,
  Users,
  CalendarDays,
  Wallet,
  AlertTriangle,
  BadgeDollarSign,
  GraduationCap,
  Settings,
  ScanFace,
  Menu,
  X,
  LogOut,
  UserRound,
  ShieldCheck,
} from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";
import { initials } from "@/lib/format";

type NavItem = { to: string; label: string; icon: typeof Users; roles: Array<"admin" | "teacher" | "student"> };

const NAV: NavItem[] = [
  { to: "/painel", label: "Painel", icon: LayoutDashboard, roles: ["admin", "teacher", "student"] },
  { to: "/alunos", label: "Alunos", icon: Users, roles: ["admin", "teacher"] },
  { to: "/turmas", label: "Turmas", icon: CalendarDays, roles: ["admin", "teacher"] },
  { to: "/financeiro", label: "Financeiro", icon: Wallet, roles: ["admin"] },
  { to: "/inadimplencia", label: "Inadimplência", icon: AlertTriangle, roles: ["admin"] },
  { to: "/planos", label: "Planos", icon: BadgeDollarSign, roles: ["admin"] },
  { to: "/professores", label: "Professores", icon: GraduationCap, roles: ["admin"] },
  { to: "/usuarios", label: "Usuários", icon: ShieldCheck, roles: ["admin"] },
  { to: "/terminal", label: "Terminal facial", icon: ScanFace, roles: ["admin", "teacher"] },
  { to: "/configuracoes", label: "Configurações", icon: Settings, roles: ["admin"] },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { isAdmin, isTeacher, user, signOut } = useAuth();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [open, setOpen] = useState(false);

  const role = isAdmin ? "admin" : isTeacher ? "teacher" : "student";
  const items = NAV.filter((i) => i.roles.includes(role));

  const handleSignOut = async () => {
    await signOut();
    navigate({ to: "/auth", replace: true });
  };

  return (
    <div className="flex min-h-screen bg-background">
      <aside
        className={cn(
          "surface-ink fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-sidebar-border transition-transform lg:static lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex h-16 items-center justify-between px-5">
          <Logo variant="light" />
          <button
            className="text-sidebar-foreground lg:hidden"
            onClick={() => setOpen(false)}
            aria-label="Fechar menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2">
          {items.map((item) => {
            const active = pathname === item.to || pathname.startsWith(`${item.to}/`);
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setOpen(false)}
                className={cn(
                  "flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors",
                  active
                    ? "bg-primary text-primary-foreground"
                    : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                )}
              >
                <item.icon className="h-4 w-4 shrink-0" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-sidebar-border p-3">
          <Link
            to="/perfil"
            onClick={() => setOpen(false)}
            className="flex items-center gap-3 rounded-md px-2 py-2 text-sidebar-foreground hover:bg-sidebar-accent"
          >
            <span className="grid h-8 w-8 place-items-center rounded-full bg-sidebar-accent text-xs font-semibold text-sidebar-accent-foreground">
              {initials(user?.user_metadata?.["full_name"] ?? user?.email ?? "?")}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs">{user?.email}</span>
              <span className="eyebrow text-primary">Minha conta</span>
            </span>
            <UserRound className="h-4 w-4 opacity-60" />
          </Link>
          <button
            onClick={handleSignOut}
            className="mt-1 flex w-full items-center gap-3 rounded-md px-2 py-2 text-sm text-sidebar-foreground hover:bg-sidebar-accent"
          >
            <LogOut className="h-4 w-4" />
            Sair
          </button>
        </div>
      </aside>

      {open && (
        <div
          className="fixed inset-0 z-40 bg-ink/60 lg:hidden"
          onClick={() => setOpen(false)}
          aria-hidden
        />
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border bg-background/85 px-4 backdrop-blur lg:px-8">
          <button
            className="rounded-md p-2 text-foreground hover:bg-muted lg:hidden"
            onClick={() => setOpen(true)}
            aria-label="Abrir menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="eyebrow text-muted-foreground">Progressive BJJ · Sistema interno</span>
        </header>
        <main className="min-w-0 flex-1 px-4 py-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}

export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="font-display text-3xl leading-tight text-foreground lg:text-4xl">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-lg border border-dashed border-border bg-card px-6 py-14 text-center">
      <p className="font-display text-xl text-foreground">{title}</p>
      {description && <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}
