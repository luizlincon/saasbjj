import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { CampoDeBusca, ResultadosDaBusca } from "@/components/layout/BuscaDoMenu";
import { useQuery } from "@tanstack/react-query";
import { academiaAtualFn } from "@/services/academia.functions";
import { supabase } from "@/integrations/supabase/client";
import {
  LayoutDashboard,
  Users,
  CalendarDays,
  Wallet,
  AlertTriangle,
  TrendingUp,
  Crown,
  BadgeDollarSign,
  Store,
  GraduationCap,
  Settings,
  ScanFace,
  Menu,
  X,
  LogOut,
  UserRound,
  ShieldCheck,
  FileText,
  BarChart3,
  BellRing,
  Trophy,
  Repeat,
  MessageCircle,
  Megaphone,
  Newspaper,
  Plug,
  QrCode,
  ListChecks,
  ShoppingBag,
  UserCog,
  UserX,
  UserCheck,
  Shirt,
  Dumbbell,
  Share2,
  ChevronDown,
  Eye,
  Gamepad2,
} from "lucide-react";
import { NOME_MODULO } from "@/lib/consorcio/regras";
import { BannerAnuncios } from "@/components/anuncios/BannerAnuncios";
import { Logo } from "@/components/brand/Logo";
import { FaixaDeCobranca } from "@/components/layout/FaixaDeCobranca";
import { souDonoDoSaasFn } from "@/services/saas-painel.functions";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";
import { initials } from "@/lib/format";
import { PecaCavalo } from "@/components/xadrez/Pecas";
import { useFrase } from "@/components/xadrez/useFrase";
import { ehTelaSeria } from "@/lib/funnyMessages";
import type { Permissao } from "@/lib/permissoes";
import { limparSessaoDoAdmin, lerSessaoDoAdmin, podeVerComoAluno, sessaoDoAdminValida } from "@/lib/visao-aluno";
import { useSessaoDoAdmin } from "@/hooks/useSessaoDoAdmin";
import { useModoAluno } from "@/hooks/useModoAluno";

type NavItem = { 
  to: string; 
  label: string; 
  icon: typeof Users; 
  roles: Array<"admin" | "admin_master" | "teacher" | "student">;
  /** Para o professor, o item só aparece com esta permissão ligada em Colaboradores. */
  permissao?: Permissao;
};

const NAV: NavItem[] = [
  { to: "/painel", label: "Painel", icon: LayoutDashboard, roles: ["admin", "admin_master", "teacher", "student"] },
  { to: "/minhas-aulas", label: "Minhas aulas", icon: CalendarDays, roles: ["student"] },
  { to: "/checkmat-quest", label: "FlowFight Quest", icon: Gamepad2, roles: ["admin", "admin_master", "teacher", "student"] },
  { to: "/ranking", label: "Ranking", icon: Trophy, roles: ["student"] },
  { to: "/compra-coletiva", label: "Compra coletiva", icon: ShoppingBag, roles: ["student", "admin_master"] },
  { to: "/meus-avisos", label: "Meus avisos", icon: BellRing, roles: ["student"] },
  { to: "/regularizacao", label: "Financeiro", icon: Wallet, roles: ["student"] },
  { to: "/quest-admin", label: "Quest (desafios)", icon: Gamepad2, roles: ["admin_master"] },
  { to: "/ceo", label: "CEO", icon: Crown, roles: ["admin", "admin_master"] },
  { to: "/alunos", label: "Alunos", icon: Users, roles: ["admin", "admin_master", "teacher"], permissao: "alunos_ver" },
  { to: "/matriculas-do-mes", label: "Matrículas do mês", icon: UserCheck, roles: ["admin", "admin_master"] },
  { to: "/matricula-nova", label: "Nova matrícula", icon: FileText, roles: ["admin", "admin_master"] },
  { to: "/matricula-massa", label: "Matrícula em massa", icon: Users, roles: ["admin", "admin_master"] },
  { to: "/turmas", label: "Turmas", icon: CalendarDays, roles: ["admin", "admin_master", "teacher"] },
  { to: "/experimentais", label: "Aulas experimentais", icon: CalendarDays, roles: ["admin", "admin_master", "teacher"] },
  { to: "/oportunidades", label: "Oportunidades", icon: TrendingUp, roles: ["admin", "admin_master"] },
  { to: "/professores", label: "Professores", icon: GraduationCap, roles: ["admin", "admin_master"] },
  { to: "/equipe", label: "Colaboradores", icon: UserCog, roles: ["admin", "admin_master"] },
  { to: "/financeiro", label: "Financeiro", icon: Wallet, roles: ["admin", "admin_master"] },
  { to: "/inadimplencia", label: "Inadimplência", icon: AlertTriangle, roles: ["admin", "admin_master"] },
  { to: "/avisos", label: "Avisos", icon: BellRing, roles: ["admin", "admin_master"] },
  { to: "/whatsapp", label: "WhatsApp", icon: MessageCircle, roles: ["admin", "admin_master"] },
  { to: "/recados", label: "Recados", icon: Megaphone, roles: ["admin", "admin_master"] },
  { to: "/anuncios", label: "Anúncios", icon: Newspaper, roles: ["admin", "admin_master"] },
  { to: "/trafego-pago", label: "Tráfego pago", icon: Plug, roles: ["admin", "admin_master"] },
  { to: "/produtos", label: "Produtos", icon: ShoppingBag, roles: ["admin", "admin_master"] },
  { to: "/loja-admin", label: "+FlowFight Shop", icon: Store, roles: ["admin", "admin_master"] },
  { to: "/compra-coletiva-admin", label: "Compra coletiva (admin)", icon: ShoppingBag, roles: ["admin_master"] },
  { to: "/wellhub", label: "Wellhub", icon: Dumbbell, roles: ["admin", "admin_master"] },
  { to: "/cupons", label: "Cupons", icon: BadgeDollarSign, roles: ["admin", "admin_master"] },
  { to: "/afiliados", label: "Afiliados", icon: Share2, roles: ["admin", "admin_master"] },
  { to: "/regras-graduacao", label: "Regras de faixa", icon: ListChecks, roles: ["admin", "admin_master"] },
  { to: "/cartaz-matricula", label: "Cartaz de matrícula", icon: QrCode, roles: ["admin", "admin_master"] },
  { to: "/planos", label: "Planos", icon: BadgeDollarSign, roles: ["admin", "admin_master"] },
  { to: "/graduacao", label: "Graduação", icon: BarChart3, roles: ["admin", "admin_master"] },
  { to: "/terminal", label: "Terminal facial", icon: ScanFace, roles: ["admin", "admin_master", "teacher"], permissao: "terminal" },
  { to: "/nao-identificados", label: "Não identificados", icon: UserX, roles: ["admin", "admin_master", "teacher"], permissao: "terminal" },
  { to: "/visao-aluno", label: "Visão do aluno", icon: Eye, roles: ["admin_master"] },
  { to: "/assinatura", label: "Assinatura", icon: BadgeDollarSign, roles: ["admin_master"] },
  { to: "/saas", label: "Plataforma (SaaS)", icon: Crown, roles: ["admin_master"] },
  { to: "/usuarios", label: "Usuários", icon: ShieldCheck, roles: ["admin_master"] },
  { to: "/configuracoes", label: "Configurações", icon: Settings, roles: ["admin_master"] },
];

/**
 * Agrupamento do menu da administração/professores (só visual: cada tela continua sendo a mesma, nada foi unido).
 * Item que não está aqui fica solto no topo; o aluno nunca vê grupos. A ordem dos itens dentro do grupo é a do NAV.
 */
const GRUPOS: Array<{ id: string; label: string; icon: typeof Users; itens: string[] }> = [
  { id: "alunos", label: "Alunos e matrículas", icon: Users, itens: ["/alunos", "/matriculas-do-mes", "/matricula-nova", "/matricula-massa", "/oportunidades", "/experimentais", "/cartaz-matricula"] },
  { id: "aulas", label: "Aulas e graduação", icon: CalendarDays, itens: ["/turmas", "/graduacao", "/regras-graduacao", "/terminal", "/nao-identificados", "/wellhub"] },
  { id: "financeiro", label: "Financeiro", icon: Wallet, itens: ["/financeiro", "/inadimplencia", "/planos", "/cupons", "/afiliados"] },
  { id: "comunicacao", label: "Comunicação", icon: MessageCircle, itens: ["/avisos", "/whatsapp", "/recados", "/anuncios", "/trafego-pago"] },
  { id: "loja", label: "Loja e compras", icon: Store, itens: ["/produtos", "/loja-admin", "/compra-coletiva", "/compra-coletiva-admin"] },
  { id: "equipe", label: "Equipe", icon: GraduationCap, itens: ["/professores", "/equipe"] },
  { id: "admin", label: "Administração", icon: ShieldCheck, itens: ["/quest-admin", "/visao-aluno", "/assinatura", "/saas", "/usuarios", "/configuracoes"] },
];
const GRUPO_DO_ITEM = new Map(GRUPOS.flatMap((g) => g.itens.map((to) => [to, g.id] as const)));

const noCaminho = (pathname: string, to: string) => pathname === to || pathname.startsWith(`${to}/`);

function GrupoDoMenu({ label, icon: Icone, itens, pathname, onNavigate }: { label: string; icon: typeof Users; itens: NavItem[]; pathname: string; onNavigate: () => void }) {
  const dentro = itens.some((i) => noCaminho(pathname, i.to));
  const [aberto, setAberto] = useState(dentro);
  useEffect(() => {
    if (dentro) setAberto(true);
  }, [dentro]);
  return (
    <div className="pt-1">
      <button
        type="button"
        onClick={() => setAberto((a) => !a)}
        aria-expanded={aberto}
        data-active={dentro}
        className={cn(
          "nav-item flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-fluid-sm font-medium transition-colors",
          dentro && !aberto ? "bg-sidebar-accent text-sidebar-accent-foreground" : "text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
        )}
      >
        <Icone className="h-5 w-5 shrink-0" />
        <span className="flex-1">{label}</span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform", aberto && "rotate-180")} />
      </button>
      {aberto && (
        <div className="mt-1 space-y-1 border-l border-sidebar-border pl-3 ml-5">
          {itens.map((i) => {
            const ativo = noCaminho(pathname, i.to);
            return (
              <Link
                key={i.to}
                to={i.to}
                onClick={onNavigate}
                data-active={ativo}
                className={cn(
                  "nav-item flex min-h-[40px] items-center rounded-lg px-3 py-2 text-fluid-sm transition-colors",
                  ativo ? "bg-sidebar-accent text-sidebar-accent-foreground" : "text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
                )}
              >
                {i.label}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Submenus do módulo de consórcio; cada item entra aqui quando a sua fase fica pronta. */
const NAV_CONSORCIO: { to: string; label: string }[] = [
  { to: "/consorcio/dashboard", label: "Dashboard" },
  { to: "/consorcio/grupos", label: "Grupos" },
  { to: "/consorcio/participantes", label: "Participantes" },
  { to: "/consorcio/cotas", label: "Cotas" },
  { to: "/consorcio/financeiro", label: "Financeiro" },
  { to: "/consorcio/contemplacoes", label: "Contemplações" },
  { to: "/consorcio/entregas", label: "Entregas" },
  { to: "/consorcio/relatorios", label: "Relatórios" },
];
const NAV_CONSORCIO_ROLES = ["admin", "admin_master"];

function ConsorcioMenu({ pathname, onNavigate }: { pathname: string; onNavigate: () => void }) {
  const dentro = pathname.startsWith("/consorcio");
  const [aberto, setAberto] = useState(dentro);
  useEffect(() => {
    if (dentro) setAberto(true);
  }, [dentro]);
  return (
    <div className="pt-1">
      <button
        type="button"
        onClick={() => setAberto((a) => !a)}
        aria-expanded={aberto}
        data-active={dentro}
        className={cn(
          "nav-item flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-fluid-sm font-medium transition-colors",
          dentro
            ? "bg-sidebar-accent text-sidebar-accent-foreground"
            : "text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
        )}
      >
        <Shirt className="h-5 w-5 shrink-0" />
        <span className="flex-1">{NOME_MODULO}</span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform", aberto && "rotate-180")} />
      </button>
      {aberto && (
        <div className="mt-1 space-y-1 border-l border-sidebar-border pl-3 ml-5">
          {NAV_CONSORCIO.map((s) => {
            const ativo = pathname === s.to || pathname.startsWith(`${s.to}/`);
            return (
              <Link
                key={s.to}
                to={s.to}
                onClick={onNavigate}
                data-active={ativo}
                className={cn(
                  "nav-item flex min-h-[40px] items-center rounded-lg px-3 py-2 text-fluid-sm transition-colors",
                  ativo
                    ? "bg-sidebar-accent text-sidebar-accent-foreground"
                    : "text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
                )}
              >
                {s.label}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { isAdmin, isAdminMaster, isTeacher, user, signOut, pode } = useAuth();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [open, setOpen] = useState(false);

  // Liga a aparência premium (ver styles.css) enquanto o sistema interno estiver aberto; páginas públicas ficam como são.
  useEffect(() => {
    document.documentElement.classList.add("app-premium");
    return () => document.documentElement.classList.remove("app-premium");
  }, []);

  // Admin master dentro da conta de um aluno (só vale para o login atual e no prazo; ver useSessaoDoAdmin). Nesse estado não se força a
  // troca da senha inicial do aluno, e "Voltar" restaura a sessão do admin.
  const { sessao: sessaoAdmin, verificado } = useSessaoDoAdmin();
  const [voltando, setVoltando] = useState(false);
  const voltarParaMinhaConta = async () => {
    if (voltando) return; // duplo clique: duas trocas ao mesmo tempo poderiam derrubar a sessão errada
    setVoltando(true);
    const guardada = lerSessaoDoAdmin();
    limparSessaoDoAdmin();
    try {
      if (!sessaoDoAdminValida(guardada, user?.id)) throw new Error("sem sessão");
      // Encerra SÓ a sessão do aluno aberta por este acesso (escopo local); o aluno real segue logado nos aparelhos dele.
      await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
      const { error } = await supabase.auth.setSession({ access_token: guardada.access_token, refresh_token: guardada.refresh_token });
      if (error) throw error;
      window.location.assign("/visao-aluno");
    } catch {
      // A sessão do admin expirou: sai desta conta (só deste navegador) e pede o login de novo.
      await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
      window.location.assign("/auth");
    }
  };

  // Primeiro acesso: senha inicial precisa ser trocada antes de usar o painel.
  const { data: mustChangePassword } = useQuery({
    queryKey: ["must-change-password", user?.id],
    enabled: !!user?.id,
    // O menu remonta a cada aba: sem isto a pergunta ia ao servidor em toda troca de tela. Quem troca a senha já invalida (ver trocar-senha).
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data } = await supabase
        .from("profiles")
        .select("must_change_password")
        .eq("id", user!.id)
        .maybeSingle();
      return data?.must_change_password ?? false;
    },
  });

  useEffect(() => {
    // Espera a conferência da sessão do admin (`verificado`) antes de decidir: senão a troca de senha dispara por um instante.
    if (mustChangePassword && verificado && !sessaoAdmin && pathname !== "/trocar-senha") {
      navigate({ to: "/trocar-senha", replace: true });
    }
  }, [mustChangePassword, pathname, navigate, sessaoAdmin, verificado]);

  const papelReal = isAdminMaster ? "admin_master" : isAdmin ? "admin" : isTeacher ? "teacher" : "student";
  // "Ver como aluno": quem tem cadastro de aluno no próprio login alterna o menu e o painel entre os dois papéis (só a visão).
  const { podeAlternar: podeVerComoAlunoDoLogin, ativo: vendoComoAluno, papel: role, alternar: alternarVisao } = useModoAluno(papelReal);
  const trocarVisao = () => {
    alternarVisao();
    setOpen(false);
    void navigate({ to: "/painel" });
  };
  // "Visão do aluno" é de uma pessoa só (o dono): some do menu de qualquer outro, mesmo Admin master. O servidor confere de novo.
  // "Plataforma (SaaS)" é só do dono da plataforma (`saas_donos`): some do menu das academias. O servidor confere de novo.
  const buscarDono = useServerFn(souDonoDoSaasFn);
  const { data: donoDoSaas } = useQuery({ queryKey: ["dono-do-saas", user?.id], enabled: !!user?.id && isAdminMaster, staleTime: 10 * 60_000, retry: false, queryFn: () => buscarDono() });
  const items = NAV.filter(
    (i) =>
      i.roles.includes(role) &&
      (!i.permissao || pode(i.permissao)) &&
      (i.to !== "/visao-aluno" || podeVerComoAluno(user?.email)) &&
      (i.to !== "/saas" || donoDoSaas?.dono === true),
  );

  // Aluno vê a lista corrida de sempre; equipe/administração vê os itens agrupados (soltos = os que não pertencem a nenhum grupo).
  const agrupar = role !== "student";
  const soltos = agrupar ? items.filter((i) => !GRUPO_DO_ITEM.has(i.to)) : items;
  const gruposVisiveis = agrupar
    ? GRUPOS.map((g) => ({ ...g, itens: items.filter((i) => GRUPO_DO_ITEM.get(i.to) === g.id) })).filter((g) => g.itens.length > 0)
    : [];

  // Busca do menu: só acha telas que a pessoa já vê (o grupo vira o assunto das "correlações"). Mudar de tela limpa a busca.
  const [busca, setBusca] = useState("");
  const buscando = busca.trim().length > 0;
  const itensBuscaveis = useMemo(
    () =>
      items.map((i) => ({
        to: i.to,
        label: i.to === "/painel" && role === "student" ? "Início" : i.label,
        icon: i.icon,
        grupo: agrupar ? GRUPOS.find((g) => g.id === GRUPO_DO_ITEM.get(i.to))?.label : undefined,
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [role, agrupar, items.map((i) => i.to).join("|")],
  );

  const handleSignOut = async () => {
    // Dentro da conta de um aluno, "Sair" é "Voltar para minha conta": um logout global derrubaria as sessões REAIS do aluno.
    if (sessaoAdmin) {
      await voltarParaMinhaConta();
      return;
    }
    await signOut();
    navigate({ to: "/auth", replace: true });
  };

  return (
    <div className="flex min-h-dvh bg-background">
      <aside
        className={cn(
          "app-sidebar surface-ink fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-sidebar-border transition-transform lg:static lg:translate-x-0",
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

        <CampoDeBusca valor={busca} onChange={setBusca} />

        {buscando ? (
          <ResultadosDaBusca
            consulta={busca}
            itens={itensBuscaveis}
            buscarAlunos={items.some((i) => i.to === "/alunos")}
            pathname={pathname}
            onNavigate={() => {
              setBusca("");
              setOpen(false);
            }}
          />
        ) : (
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2">
          {soltos.map((item) => {
            const active = pathname === item.to || pathname.startsWith(`${item.to}/`);
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setOpen(false)}
                data-active={active}
                className={cn(
                  "nav-item flex items-center gap-3 rounded-xl px-3 py-3 text-fluid-sm font-medium transition-colors min-h-[48px]",
                  active
                    ? "bg-sidebar-accent text-sidebar-accent-foreground"
                    : "text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
                )}
              >
                <item.icon className="h-5 w-5 shrink-0" />
                {item.to === "/painel" && role === "student" ? "Início" : item.label}
              </Link>
            );
          })}
          {gruposVisiveis.map((g) =>
            g.itens.length === 1 ? (
              // Grupo com um item só não precisa de pasta: vira link solto.
              <Link
                key={g.id}
                to={g.itens[0]!.to}
                onClick={() => setOpen(false)}
                data-active={noCaminho(pathname, g.itens[0]!.to)}
                className={cn(
                  "nav-item flex items-center gap-3 rounded-xl px-3 py-3 text-fluid-sm font-medium transition-colors min-h-[48px]",
                  noCaminho(pathname, g.itens[0]!.to) ? "bg-sidebar-accent text-sidebar-accent-foreground" : "text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
                )}
              >
                <g.icon className="h-5 w-5 shrink-0" />
                {g.itens[0]!.label}
              </Link>
            ) : (
              <GrupoDoMenu key={g.id} label={g.label} icon={g.icon} itens={g.itens} pathname={pathname} onNavigate={() => setOpen(false)} />
            ),
          )}
          {NAV_CONSORCIO_ROLES.includes(role) && (
            <ConsorcioMenu pathname={pathname} onNavigate={() => setOpen(false)} />
          )}
        </nav>
        )}

        <div className="border-t border-sidebar-border p-3">
          {podeVerComoAlunoDoLogin && (
            <button
              type="button"
              onClick={trocarVisao}
              className="mb-1 flex w-full items-center gap-3 rounded-md border border-sidebar-border px-2 py-2 text-left text-sm text-sidebar-foreground hover:bg-sidebar-accent"
            >
              <Repeat className="h-4 w-4 shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{vendoComoAluno ? "Voltar ao administrador" : "Ver como aluno"}</span>
                <span className="block text-xs opacity-70">{vendoComoAluno ? "Você está na visão do aluno" : "Sua conta de aluno"}</span>
              </span>
            </button>
          )}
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
              <span className="eyebrow text-accent">Meus dados</span>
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
        {sessaoAdmin && (
          <div className="sticky top-0 z-40 flex flex-wrap items-center justify-between gap-3 bg-primary px-4 py-2 text-sm text-primary-foreground">
            <span>
              Visão do aluno: você está na conta de <strong>{sessaoAdmin.aluno || "um aluno"}</strong>. O que fizer aqui vale de verdade.
            </span>
            <button type="button" disabled={voltando} onClick={() => void voltarParaMinhaConta()} className="rounded-md bg-background px-3 py-1 font-semibold text-foreground disabled:opacity-60">
              {voltando ? "Voltando…" : "Voltar para minha conta"}
            </button>
          </div>
        )}
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border bg-background/85 px-4 backdrop-blur lg:px-8">
          <button
            className="flex items-center justify-center rounded-md p-2 text-foreground hover:bg-muted lg:hidden min-h-[44px] min-w-[44px]"
            onClick={() => setOpen(true)}
            aria-label="Abrir menu"
          >
            <Menu className="h-6 w-6" />
          </button>
          <MarcaNoTopo />
        </header>
        <main className="min-w-0 flex-1 px-4 py-6 lg:px-8 lg:py-8">
          {role !== "student" && <FaixaDeCobranca />}
          {children}
        </main>
        <BannerAnuncios />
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
    <div className="mb-8 flex flex-wrap items-end justify-between gap-6">
      <div className="max-w-2xl">
        <h1 className="page-title font-display text-fluid-2xl leading-none text-foreground text-balance">{title}</h1>
        {description && <p className="mt-2 text-fluid-sm text-muted-foreground text-balance">{description}</p>}
      </div>
      {action && <div className="flex shrink-0 items-center gap-3">{action}</div>}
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
  // Telas de pagamento e dados financeiros ficam sem humor.
  const caminho = useRouterState({ select: (r) => r.location.pathname });
  const frase = useFrase("vazio", ehTelaSeria(caminho));
  return (
    <div className="rounded-lg border border-dashed border-border bg-card px-6 py-14 text-center">
      <PecaCavalo className="mx-auto mb-3 h-9 w-9 text-muted-foreground/50" />
      <p className="font-display text-xl text-foreground">{title}</p>
      {frase && <p className="mt-1 text-sm italic text-muted-foreground/80">{frase}</p>}
      {description && <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

/** Nome e logo da academia (a do usuário logado). Sem a marca cadastrada, mantém o texto de sempre. */
function MarcaNoTopo() {
  const { data } = useQuery({ queryKey: ["academia-atual"], queryFn: () => academiaAtualFn(), staleTime: 5 * 60_000 });
  return (
    <span className="flex items-center gap-2">
      {data?.logoUrl && <img src={data.logoUrl} alt="" className="h-7 w-auto max-w-[6rem] object-contain" />}
      <span className="eyebrow text-muted-foreground" style={data?.corPrimaria ? { color: data.corPrimaria } : undefined}>
        {data?.nome ?? "FlowFight Academy"} · Sistema interno
      </span>
    </span>
  );
}
