import { FotoLoja } from "@/components/loja/FotoLoja";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BotaoCompartilhar } from "@/components/loja/BotaoCompartilhar";
import { AraraLoja } from "@/components/loja/AraraLoja";
import { Skeleton } from "@/components/ui/skeleton";
import { agruparPorEstampa, ehCamiseta, nomeDaEstampa, type CorDaEstampa } from "@/lib/loja";
import { PrecoLoja } from "@/components/loja/PrecoLoja";
import { cn } from "@/lib/utils";
import { vitrineFn } from "@/services/loja.functions";
import type { ProdutoVitrine } from "@/services/loja.server";

export const Route = createFileRoute("/loja/")({
  validateSearch: (s: Record<string, unknown>): { categoria?: string | undefined } => ({
    categoria: typeof s["categoria"] === "string" && s["categoria"] ? s["categoria"].slice(0, 40) : undefined,
  }),
  component: Vitrine,
});

function Vitrine() {
  const { categoria } = Route.useSearch();
  const buscar = useServerFn(vitrineFn);
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["loja-vitrine"], queryFn: () => buscar() });
  // Cores da mesma estampa viram um cartão só (o primeiro na ordem da loja); a cor se escolhe na página do produto.
  const lista = agruparPorEstampa((data ?? []).filter((p) => !categoria || p.categoria === categoria)).map((p) => ({ ...p, nome: p.rotuloGenero ? `${nomeDaEstampa(p)} · ${p.rotuloGenero}` : nomeDaEstampa(p) }));

  return (
    <main className="mx-auto max-w-[1600px] px-5 pb-8 pt-6 sm:px-10">
      {categoria && <p className="mb-8 text-xs font-medium uppercase tracking-[0.25em] text-muted-foreground">{categoria}</p>}

      {isLoading ? (
        <Grade>{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="aspect-[4/5] w-full rounded-none" />)}</Grade>
      ) : isError ? (
        <p className="py-24 text-center text-muted-foreground">
          Não consegui carregar a loja agora.{" "}
          <button className="underline underline-offset-4" onClick={() => void refetch()}>Tentar de novo</button>
        </p>
      ) : lista.length === 0 ? (
        <p className="py-24 text-center text-sm uppercase tracking-[0.2em] text-muted-foreground">Em breve, novidades por aqui.</p>
      ) : (
        <>
          <AraraLoja produtos={lista.filter((p) => ehCamiseta(p.categoria))} />
          {lista.some((p) => !ehCamiseta(p.categoria)) && (
            <div className={lista.some((p) => ehCamiseta(p.categoria)) ? "mt-14" : ""}>
              <Grade>{lista.filter((p) => !ehCamiseta(p.categoria)).map((p) => <Cartao key={p.id} p={p} />)}</Grade>
            </div>
          )}
        </>
      )}
    </main>
  );
}

const Grade = ({ children }: { children: React.ReactNode }) => <div className="grid grid-cols-2 gap-x-[5%] gap-y-14 sm:gap-x-8 lg:grid-cols-4">{children}</div>;

function Cartao({ p }: { p: ProdutoVitrine & { cores: CorDaEstampa[]; precoMinimo?: number | null; variosPrecos?: boolean; rotuloGenero?: string | null; emOferta?: boolean } }) {
  const [principal, segunda] = p.imagens;
  return (
    <Link to="/loja/$slug" params={{ slug: p.slug }} className="group block">
      <div className="relative aspect-[4/5] overflow-hidden bg-background">
        {principal ? (
          <>
            <FotoLoja src={`/api/public/loja-imagem/${principal}`} alt={p.nome} loading="lazy" className={cn("absolute inset-0 h-full w-full object-contain mix-blend-multiply [filter:brightness(1.03)] transition-opacity duration-500", segunda && "group-hover:opacity-0")} />
            {segunda && <FotoLoja src={`/api/public/loja-imagem/${segunda}`} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-contain opacity-0 mix-blend-multiply [filter:brightness(1.03)] transition-opacity duration-500 group-hover:opacity-100" />}
          </>
        ) : (
          <div className="flex h-full items-center justify-center text-xs uppercase tracking-widest text-muted-foreground">Sem foto</div>
        )}
        <BotaoCompartilhar compacto slug={p.slug} nome={p.nome} preco={p.preco} className="absolute bottom-3 right-3" />
        {p.esgotado && <span className="absolute left-3 top-3 bg-background px-3 py-1.5 text-[11px] uppercase tracking-[0.2em] text-muted-foreground">Esgotado</span>}
      </div>
      <p className="mt-5 text-[13px] uppercase leading-[1.9] tracking-[0.1em] sm:text-[15px]">{p.nome}</p>
      <p className="mt-1 text-[13px] tracking-[0.08em] sm:text-[15px]">
        {p.variosPrecos && p.precoMinimo != null ? (
          <>
            <PrecoLoja preco={p.precoMinimo} aPartirDe />
            {p.emOferta && <span className="ml-2 rounded-sm bg-foreground px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-background">Oferta</span>}
          </>
        ) : (
          <PrecoLoja preco={p.preco} original={p.precoOriginal} />
        )}
      </p>
      {p.cores.length > 1 && <Cores cores={p.cores} />}
    </Link>
  );
}

/** Bolinhas das cores da estampa no cartão (só informativas: a escolha é na página do produto). */
function Cores({ cores }: { cores: CorDaEstampa[] }) {
  const visiveis = cores.slice(0, 8);
  return (
    <p className="mt-2 flex flex-wrap items-center gap-1.5" aria-label={`${cores.length} cores: ${cores.map((c) => c.cor).join(", ")}`}>
      {visiveis.map((c) => (
        <span key={c.slug} title={c.cor} className="h-3.5 w-3.5 rounded-full border border-border" style={{ backgroundColor: c.corHex ?? "transparent" }} />
      ))}
      {cores.length > visiveis.length && <span className="text-[11px] text-muted-foreground">+{cores.length - visiveis.length}</span>}
    </p>
  );
}
