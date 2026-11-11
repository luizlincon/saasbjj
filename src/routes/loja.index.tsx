import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";
import { vitrineFn } from "@/services/loja.functions";
import type { ProdutoVitrine } from "@/services/loja.server";

export const Route = createFileRoute("/loja/")({
  component: Vitrine,
});

const TODAS = "Todos";

function Vitrine() {
  const buscar = useServerFn(vitrineFn);
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["loja-vitrine"], queryFn: () => buscar() });
  const [categoria, setCategoria] = useState(TODAS);

  const categorias = useMemo(() => [TODAS, ...new Set((data ?? []).map((p) => p.categoria))], [data]);
  const lista = useMemo(() => (data ?? []).filter((p) => categoria === TODAS || p.categoria === categoria), [data, categoria]);

  return (
    <main className="mx-auto max-w-7xl px-4 pb-8 pt-10 sm:px-6">
      <div className="mb-10 text-center">
        <h1 className="font-display text-fluid-3xl uppercase tracking-tight">Shop</h1>
        <p className="mt-3 text-muted-foreground">Kimonos, camisetas e acessórios da Progressive. Pague com PIX e retire na academia.</p>
      </div>

      {categorias.length > 2 && (
        <nav aria-label="Categorias" className="mb-10 flex flex-wrap justify-center gap-x-8 gap-y-2">
          {categorias.map((c) => (
            <button key={c} type="button" onClick={() => setCategoria(c)} aria-pressed={categoria === c} className={cn("min-h-[44px] border-b-2 text-xs font-medium uppercase tracking-[0.25em] transition-colors", categoria === c ? "border-foreground text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
              {c}
            </button>
          ))}
        </nav>
      )}

      {isLoading ? (
        <Grade>{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="aspect-[4/5] w-full rounded-none" />)}</Grade>
      ) : isError ? (
        <p className="py-20 text-center text-muted-foreground">
          Não consegui carregar a loja agora.{" "}
          <button className="underline underline-offset-4" onClick={() => void refetch()}>Tentar de novo</button>
        </p>
      ) : lista.length === 0 ? (
        <p className="py-20 text-center text-muted-foreground">Em breve, novidades por aqui.</p>
      ) : (
        <Grade>{lista.map((p) => <Cartao key={p.id} p={p} />)}</Grade>
      )}
    </main>
  );
}

const Grade = ({ children }: { children: React.ReactNode }) => <div className="grid grid-cols-2 gap-x-3 gap-y-10 sm:gap-x-5 lg:grid-cols-4">{children}</div>;

function Cartao({ p }: { p: ProdutoVitrine }) {
  const [principal, segunda] = p.imagens;
  return (
    <Link to="/loja/$slug" params={{ slug: p.slug }} className="group block">
      <div className="relative aspect-[4/5] overflow-hidden bg-surface">
        {principal ? (
          <>
            <img src={`/api/public/loja-imagem/${principal}`} alt={p.nome} loading="lazy" className={cn("absolute inset-0 h-full w-full object-cover transition-opacity duration-500", segunda && "group-hover:opacity-0")} />
            {segunda && <img src={`/api/public/loja-imagem/${segunda}`} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover opacity-0 transition-opacity duration-500 group-hover:opacity-100" />}
          </>
        ) : (
          <div className="flex h-full items-center justify-center text-xs uppercase tracking-widest text-muted-foreground">Sem foto</div>
        )}
        {p.esgotado && <span className="absolute left-3 top-3 bg-background px-2 py-1 text-[10px] font-medium uppercase tracking-[0.25em] text-muted-foreground">Esgotado</span>}
      </div>
      <p className="mt-4 text-xs font-medium uppercase leading-relaxed tracking-[0.18em] sm:text-sm">{p.nome}</p>
      <p className="mt-1 text-sm text-muted-foreground">{money(p.preco)}</p>
    </Link>
  );
}
