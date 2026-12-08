import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Search, User, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { buscarNoMenu, normalizar, type ItemBuscavel } from "@/lib/busca-menu";
import { cn } from "@/lib/utils";

type ItemComIcone = ItemBuscavel & { icon: React.ComponentType<{ className?: string }> };

export function CampoDeBusca({ valor, onChange }: { valor: string; onChange: (v: string) => void }) {
  return (
    <div className="px-3 pb-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sidebar-foreground/60" />
        <input
          type="search"
          value={valor}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") onChange("");
          }}
          placeholder="Buscar no sistema…"
          aria-label="Buscar no sistema"
          autoComplete="off"
          className="min-h-11 w-full rounded-xl border border-sidebar-border bg-sidebar-accent/40 py-2 pl-9 pr-9 text-fluid-sm text-sidebar-foreground placeholder:text-sidebar-foreground/50 focus:border-sidebar-ring focus:outline-none focus:ring-1 focus:ring-sidebar-ring [&::-webkit-search-cancel-button]:hidden"
        />
        {valor && (
          <button
            type="button"
            onClick={() => onChange("")}
            aria-label="Limpar busca"
            className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-sidebar-foreground/70 hover:text-sidebar-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}

/** Alunos pelo nome (só para quem já vê a tela de Alunos; a RLS do banco continua valendo). */
function useAlunosDaBusca(consulta: string, habilitado: boolean) {
  const [atrasado, setAtrasado] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setAtrasado(consulta.trim()), 250);
    return () => clearTimeout(t);
  }, [consulta]);
  // Tira o que tem sentido para o filtro do PostgREST (vírgula, parênteses, curingas); nome de pessoa não tem.
  const termo = atrasado.replace(/[%_,()*\\]/g, " ").replace(/\s+/g, " ").trim();
  return useQuery({
    queryKey: ["busca-alunos", termo],
    enabled: habilitado && termo.length >= 3,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("students").select("id, full_name").ilike("full_name", `%${termo}%`).order("full_name").limit(6);
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function ResultadosDaBusca({
  consulta,
  itens,
  buscarAlunos,
  pathname,
  onNavigate,
}: {
  consulta: string;
  itens: ItemComIcone[];
  buscarAlunos: boolean;
  pathname: string;
  onNavigate: () => void;
}) {
  const resultados = useMemo(() => buscarNoMenu(itens, consulta), [itens, consulta]);
  const icones = useMemo(() => new Map(itens.map((i) => [i.to, i.icon] as const)), [itens]);
  const alunos = useAlunosDaBusca(consulta, buscarAlunos);
  const diretos = resultados.filter((r) => r.tipo === "direto");
  const relacionados = resultados.filter((r) => r.tipo === "relacionado");
  const listaDeAlunos = alunos.data ?? [];
  const vazio = diretos.length === 0 && relacionados.length === 0 && listaDeAlunos.length === 0;
  const aindaBuscando = buscarAlunos && alunos.isFetching;

  const Linha = ({ to, label, grupo, relacionado }: { to: string; label: string; grupo?: string | undefined; relacionado?: boolean }) => {
    const Icone = icones.get(to);
    const ativo = pathname === to || pathname.startsWith(`${to}/`);
    return (
      <Link
        to={to}
        onClick={onNavigate}
        className={cn(
          "nav-item flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-fluid-sm transition-colors",
          ativo ? "bg-sidebar-accent text-sidebar-accent-foreground" : "text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
          relacionado && "opacity-80",
        )}
      >
        {Icone && <Icone className="h-4 w-4 shrink-0" />}
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {grupo && <span className="shrink-0 text-xs text-sidebar-foreground/50">{grupo}</span>}
      </Link>
    );
  };

  return (
    <div className="flex-1 space-y-3 overflow-y-auto px-3 py-2" role="region" aria-label="Resultados da busca" aria-live="polite">
      {diretos.length > 0 && (
        <div className="space-y-1">
          <p className="px-3 text-xs font-medium uppercase tracking-wide text-sidebar-foreground/50">Telas</p>
          {diretos.map((r) => (
            <Linha key={r.to} to={r.to} label={r.label} grupo={r.grupo} />
          ))}
        </div>
      )}
      {listaDeAlunos.length > 0 && (
        <div className="space-y-1">
          <p className="px-3 text-xs font-medium uppercase tracking-wide text-sidebar-foreground/50">Alunos</p>
          {listaDeAlunos.map((a) => (
            <Link
              key={a.id}
              to="/alunos/$id"
              params={{ id: a.id }}
              onClick={onNavigate}
              className="nav-item flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-fluid-sm text-sidebar-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground"
            >
              <User className="h-4 w-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate">{a.full_name}</span>
            </Link>
          ))}
        </div>
      )}
      {relacionados.length > 0 && (
        <div className="space-y-1">
          <p className="px-3 text-xs font-medium uppercase tracking-wide text-sidebar-foreground/50">Relacionado</p>
          {relacionados.map((r) => (
            <Linha key={r.to} to={r.to} label={r.label} grupo={r.grupo} relacionado />
          ))}
        </div>
      )}
      {vazio && !aindaBuscando && normalizar(consulta).length > 0 && (
        <p className="px-3 py-2 text-fluid-sm text-sidebar-foreground/70">Nada encontrado para “{consulta.trim()}”. Tente outra palavra, como “cobrança”, “faixa” ou “loja”.</p>
      )}
    </div>
  );
}
