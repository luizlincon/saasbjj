import { FotoLoja } from "@/components/loja/FotoLoja";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { BotaoCompartilhar } from "@/components/loja/BotaoCompartilhar";
import { useLoja } from "@/components/loja/LojaContexto";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PrecoLoja } from "@/components/loja/PrecoLoja";
import { money } from "@/lib/format";
import { nomeDaEstampa } from "@/lib/loja";
import { carrinho } from "@/lib/loja-carrinho";
import { cn } from "@/lib/utils";
import { produtoLojaFn } from "@/services/loja.functions";
import { academiaAtualFn } from "@/services/academia.functions";

/** Endereço público do site: a prévia do link (WhatsApp, Instagram) precisa do endereço completo da foto. */
const SITE = "https://www.flowfight.com.br";

export const Route = createFileRoute("/loja/$slug")({
  // Carregado no servidor só para a prévia do link compartilhado (nome, preço e foto do produto).
  loader: async ({ params }) => {
    const [produto, academia] = await Promise.all([
      produtoLojaFn({ data: { slug: params.slug } }).catch(() => null),
      academiaAtualFn().catch(() => null),
    ]);
    return { produto, academia };
  },
  head: ({ loaderData }) => {
    const p = loaderData?.produto;
    if (!p) return {};
    const nomeAcademia = loaderData?.academia?.nome ?? "FlowFight Academy";
    const titulo = `${p.nome} · ${money(p.preco)} — Loja ${nomeAcademia}`;
    const descricao = (p.descricao ?? `Loja oficial — ${nomeAcademia}. Pague com PIX: receba em casa ou retire na academia.`).slice(0, 160);
    return {
      meta: [
        { title: titulo },
        { name: "description", content: descricao },
        { property: "og:title", content: titulo },
        { property: "og:description", content: descricao },
        { property: "og:type", content: "product" },
        { property: "og:url", content: `${SITE}/loja/${p.slug}` },
        ...(p.imagens[0] ? [{ property: "og:image", content: `${SITE}/api/public/loja-imagem/${p.imagens[0]}` }] : []),
      ],
    };
  },
  component: PaginaProduto,
});

function PaginaProduto() {
  const { slug } = Route.useParams();
  const buscar = useServerFn(produtoLojaFn);
  const { abrirCarrinho } = useLoja();
  const { data: p, isLoading } = useQuery({ queryKey: ["loja-produto", slug], queryFn: () => buscar({ data: { slug } }) });
  const [foto, setFoto] = useState(0);
  const [tamanho, setTamanho] = useState<string | null>(null);
  // Trocar de cor troca de produto (outro endereço): volta para a primeira foto e mantém o tamanho, se a cor nova tiver.
  useEffect(() => setFoto(0), [slug]);
  useEffect(() => {
    if (p && tamanho && !p.tamanhos.includes(tamanho)) setTamanho(null);
  }, [p, tamanho]);

  if (isLoading) {
    return (
      <main className="mx-auto grid max-w-6xl gap-10 px-4 py-10 sm:px-6 md:grid-cols-2">
        <Skeleton className="aspect-[4/5] w-full rounded-none" />
        <Skeleton className="h-64 w-full rounded-none" />
      </main>
    );
  }
  if (!p) {
    return (
      <main className="px-6 py-24 text-center">
        <p className="text-muted-foreground">Produto não encontrado.</p>
        <Button asChild variant="outline" className="mt-6 rounded-none"><Link to="/loja">Voltar à loja</Link></Button>
      </main>
    );
  }

  const precisaTamanho = p.tamanhos.length > 0;
  const adicionar = () => {
    if (precisaTamanho && !tamanho) return void toast.error("Escolha o tamanho.");
    carrinho.adicionar({ produtoId: p.id, slug: p.slug, nome: p.nome, preco: p.preco, tamanho: precisaTamanho ? tamanho : null, quantidade: 1, imagemId: p.imagens[0] ?? null, entregaEmCasa: p.entregaEmCasa });
    abrirCarrinho();
  };

  return (
    <main className="mx-auto grid max-w-6xl gap-8 px-4 py-8 sm:px-6 md:grid-cols-2 md:gap-14 md:py-12">
      <div>
        <div className="aspect-[4/5] overflow-hidden bg-background">
          {p.imagens[foto] ? <FotoLoja src={`/api/public/loja-imagem/${p.imagens[foto]}`} alt={p.nome} className="h-full w-full object-contain mix-blend-multiply [filter:brightness(1.03)]" /> : <div className="flex h-full items-center justify-center text-xs uppercase tracking-widest text-muted-foreground">Sem foto</div>}
        </div>
        {p.imagens.length > 1 && (
          <div className="mt-3 grid grid-cols-5 gap-2">
            {p.imagens.map((id, i) => (
              <button key={id} type="button" onClick={() => setFoto(i)} aria-label={`Foto ${i + 1}`} aria-pressed={foto === i} className={cn("aspect-square overflow-hidden border border-border bg-background ring-offset-2 ring-offset-background", foto === i && "ring-2 ring-foreground")}>
                <FotoLoja src={`/api/public/loja-imagem/${id}`} alt="" loading="lazy" className="h-full w-full object-cover mix-blend-multiply [filter:brightness(1.03)]" />
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="md:pt-6">
        <Link to="/loja" className="text-xs uppercase tracking-[0.25em] text-muted-foreground hover:text-foreground">← {p.categoria}</Link>
        <h1 className="mt-4 font-sans text-xl font-medium uppercase leading-snug tracking-[0.12em] md:text-2xl">{nomeDaEstampa(p)}</h1>
        {p.modelo && <p className="mt-1 text-sm uppercase tracking-[0.15em] text-muted-foreground">{p.modelo}</p>}
        <p className="mt-3 text-xl"><PrecoLoja preco={p.preco} original={p.precoOriginal} /></p>

        {(p.generos?.length ?? 0) > 1 && (
          <fieldset className="mt-8">
            <legend className="mb-3 text-xs uppercase tracking-[0.25em] text-muted-foreground">Para quem</legend>
            <div className="flex flex-wrap gap-2">
              {p.generos.map((g) => (
                <Link
                  key={g.genero}
                  to="/loja/$slug"
                  params={{ slug: g.slug }}
                  replace
                  resetScroll={false}
                  aria-current={g.atual ? "true" : undefined}
                  className={cn("min-h-[44px] border px-5 py-2.5 text-sm uppercase tracking-[0.15em] transition-colors", g.atual ? "border-foreground bg-foreground text-background" : "border-border/50 hover:border-foreground")}
                >
                  {g.rotulo}
                </Link>
              ))}
            </div>
          </fieldset>
        )}

        {(p.modelos?.length ?? 0) > 1 && (
          <fieldset className="mt-8">
            <legend className="mb-3 text-xs uppercase tracking-[0.25em] text-muted-foreground">Modelo</legend>
            <div className="flex flex-wrap gap-2">
              {p.modelos.map((m) => {
                const atual = m.modelo === p.modelo;
                return (
                  <Link
                    key={m.slug}
                    to="/loja/$slug"
                    params={{ slug: m.slug }}
                    replace
                    resetScroll={false}
                    aria-current={atual ? "true" : undefined}
                    className={cn("min-h-[44px] border px-4 py-2 text-left text-sm uppercase transition-colors", atual ? "border-foreground bg-foreground text-background" : "border-border/50 hover:border-foreground", m.esgotado && "opacity-40")}
                  >
                    {m.modelo}
                    {m.preco != null && <span className="block text-[11px] normal-case tracking-normal opacity-70">{m.precoOriginal != null && <s className="mr-1">{money(m.precoOriginal)}</s>}{money(m.preco)}</span>}
                  </Link>
                );
              })}
            </div>
          </fieldset>
        )}

        {p.cores.length > 1 && (
          <fieldset className="mt-8">
            <legend className="mb-3 text-xs uppercase tracking-[0.25em] text-muted-foreground">
              Cor: <span className="text-foreground">{p.cor ?? p.nome}</span>
            </legend>
            <div className="flex flex-wrap gap-2">
              {p.cores.map((c) => {
                const atual = c.slug === p.slug;
                return (
                  <Link
                    key={c.slug}
                    to="/loja/$slug"
                    params={{ slug: c.slug }}
                    replace
                    resetScroll={false}
                    aria-label={`${c.cor}${c.esgotado ? " (esgotado)" : ""}`}
                    aria-current={atual ? "true" : undefined}
                    title={c.cor}
                    className={cn("flex h-11 w-11 items-center justify-center rounded-full border ring-offset-2 ring-offset-background transition", atual ? "border-foreground ring-2 ring-foreground" : "border-border hover:border-foreground", c.esgotado && "opacity-40")}
                  >
                    <span className="h-8 w-8 rounded-full border border-black/10" style={{ backgroundColor: c.corHex ?? "transparent" }}>
                      {!c.corHex && <span className="flex h-full items-center justify-center text-[10px] uppercase">{c.cor.slice(0, 2)}</span>}
                    </span>
                  </Link>
                );
              })}
            </div>
          </fieldset>
        )}

        {precisaTamanho && (
          <fieldset className="mt-8">
            <legend className="mb-3 text-xs uppercase tracking-[0.25em] text-muted-foreground">Tamanho</legend>
            <div className="flex flex-wrap gap-2">
              {p.tamanhos.map((t) => {
                const fora = p.tamanhosEsgotados.includes(t);
                return (
                  <button key={t} type="button" disabled={fora || p.esgotado} aria-pressed={tamanho === t} onClick={() => setTamanho(t)} className={cn("min-h-[44px] min-w-[52px] border px-4 text-sm uppercase transition-colors", tamanho === t ? "border-foreground bg-foreground text-background" : "border-border/50 hover:border-foreground", (fora || p.esgotado) && "cursor-not-allowed text-muted-foreground line-through opacity-40 hover:border-border/50")}>
                    {t}
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}

        <Button onClick={adicionar} disabled={p.esgotado} className="mt-8 h-14 w-full rounded-none text-sm font-bold uppercase tracking-[0.25em]">
          {p.esgotado ? "Esgotado" : "Adicionar ao carrinho"}
        </Button>
        <BotaoCompartilhar slug={p.slug} nome={p.nome} preco={p.preco} className="mt-3" />
        <p className="mt-3 text-xs text-muted-foreground">{p.entregaEmCasa ? "Entrega em todo o Brasil · pagamento por PIX." : "Retirada na academia · pagamento por PIX."}</p>

        {p.descricao && <p className="mt-10 whitespace-pre-line leading-relaxed text-muted-foreground">{p.descricao}</p>}
      </div>
    </main>
  );
}
