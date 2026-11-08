import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import { ExternalLink, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { assinaturaDoConjunto, noAr, proximoIndice, type Anuncio } from "@/lib/anuncios";
import { cn } from "@/lib/utils";

const TROCA_MS = 8000;
const COLUNAS = "id, titulo, texto, tem_imagem, link_url, rotulo_link, publico, inicio, fim, ativo, ordem";

/**
 * Um anúncio, no formato do rodapé. A tela de gestão usa o mesmo cartão para a prévia.
 * Proporção por tela:
 *  - celular: imagem quadrada pequena + texto lado a lado; o botão ocupa a largura toda embaixo (alvo de toque grande);
 *  - tablet e desktop: imagem, texto e botão na mesma linha, a imagem cresce com a tela.
 * A altura mínima é fixa por faixa de tela para o rodapé não "pular" quando o rodízio troca de anúncio.
 */
export function CartaoAnuncio({
  a,
  imagem,
  className,
}: {
  a: Pick<Anuncio, "titulo" | "texto" | "link_url" | "rotulo_link">;
  /** vazio = sem imagem; texto = imagem pronta; "carregando" = reserva o espaço. */
  imagem?: string | null;
  className?: string;
}) {
  const temImagem = !!imagem;
  const temLink = !!(a.link_url && a.rotulo_link);
  return (
    <div
      className={cn(
        "grid min-w-0 items-center gap-x-3 gap-y-3 sm:gap-x-4",
        temImagem
          ? temLink
            ? "grid-cols-[auto_minmax(0,1fr)] sm:grid-cols-[auto_minmax(0,1fr)_auto]"
            : "grid-cols-[auto_minmax(0,1fr)]"
          : temLink
            ? "grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto]"
            : "grid-cols-1",
        className,
      )}
    >
      {temImagem &&
        (imagem === "carregando" ? (
          <div className="aspect-square h-12 w-12 shrink-0 animate-pulse rounded-lg bg-muted sm:h-14 sm:w-14 lg:h-16 lg:w-16" aria-hidden />
        ) : (
          <img
            src={imagem!}
            alt=""
            className="aspect-square h-12 w-12 shrink-0 rounded-lg border border-border object-cover sm:h-14 sm:w-14 lg:h-16 lg:w-16"
          />
        ))}
      <div className="min-w-0">
        <p className="line-clamp-1 font-display text-fluid-base leading-tight text-foreground">{a.titulo}</p>
        <p className="mt-0.5 line-clamp-2 text-fluid-sm text-muted-foreground">{a.texto}</p>
      </div>
      {temLink && (
        <a
          href={a.link_url!}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            "inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-accent px-4 text-fluid-sm font-semibold text-accent-foreground transition-opacity hover:opacity-90",
            "w-full sm:w-auto sm:min-h-[40px]",
            temImagem ? "col-span-2 sm:col-span-1" : "",
          )}
        >
          {a.rotulo_link}
          <ExternalLink className="h-3.5 w-3.5" aria-hidden />
        </a>
      )}
    </div>
  );
}

/** Cartão de um anúncio já salvo: busca a imagem dele só quando precisa (a lista não carrega imagens). */
export function CartaoAnuncioSalvo({ a, className }: { a: Pick<Anuncio, "id" | "titulo" | "texto" | "link_url" | "rotulo_link" | "tem_imagem">; className?: string }) {
  const { data } = useQuery({
    queryKey: ["anuncio-imagem", a.id],
    enabled: a.tem_imagem,
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await supabase.from("anuncios").select("imagem_data").eq("id", a.id).maybeSingle();
      if (error) throw error;
      return (data as { imagem_data: string | null } | null)?.imagem_data ?? null;
    },
  });
  return <CartaoAnuncio a={a} imagem={a.tem_imagem ? (data ?? "carregando") : null} {...(className ? { className } : {})} />;
}

/**
 * Faixa de anúncios da Progressive no rodapé do sistema. Só aparece para quem está logado (fica dentro do AppShell) e só
 * mostra o que o banco libera ao perfil da pessoa (ativo, no período, dirigido a ela). Troca sozinha a cada 8 s, para ao
 * passar o mouse ou focar, não troca para quem pediu menos movimento e pode ser fechada até aparecer um anúncio novo.
 */
export function BannerAnuncios() {
  const { user } = useAuth();
  // Na própria aba de anúncios a faixa não aparece (a prévia já está na tela); sem anúncio no ar, o rodapé fica como sempre foi.
  const naAbaDeAnuncios = useRouterState({ select: (s) => s.location.pathname.startsWith("/anuncios") });
  const [indice, setIndice] = useState(0);
  const [pausado, setPausado] = useState(false);
  const [fechado, setFechado] = useState<string | null>(null);

  const { data } = useQuery({
    queryKey: ["anuncios-rodape", user?.id],
    enabled: !!user?.id,
    staleTime: 5 * 60_000,
    refetchInterval: 10 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("anuncios").select(COLUNAS).order("ordem").order("created_at", { ascending: false }).limit(10);
      if (error) throw error;
      return (data ?? []) as unknown as Anuncio[];
    },
  });

  // Defesa extra: um anúncio que venceu com a página aberta sai sem esperar a próxima consulta.
  const lista = useMemo(() => (data ?? []).filter((a) => noAr(a, new Date())), [data, indice]);
  const assinatura = assinaturaDoConjunto(lista.map((a) => a.id));

  useEffect(() => {
    try {
      setFechado(sessionStorage.getItem("anuncios-fechado"));
    } catch {
      /* sem armazenamento: só não lembra */
    }
  }, []);

  const reduzirMovimento = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  useEffect(() => {
    if (pausado || reduzirMovimento || lista.length < 2) return;
    const id = window.setInterval(() => setIndice((i) => proximoIndice(i, lista.length)), TROCA_MS);
    return () => window.clearInterval(id);
  }, [pausado, reduzirMovimento, lista.length]);

  if (naAbaDeAnuncios || lista.length === 0 || fechado === assinatura) return null;
  const atual = lista[Math.min(indice, lista.length - 1)]!;

  const fechar = () => {
    setFechado(assinatura);
    try {
      sessionStorage.setItem("anuncios-fechado", assinatura);
    } catch {
      /* sem armazenamento: fecha só agora */
    }
  };

  return (
    <aside
      aria-label="Anúncios da Progressive"
      // Respeita a barra inferior do iPhone; a margem lateral acompanha a do conteúdo (px-4 no celular, px-8 no desktop).
      className="mt-auto border-t border-border bg-card/90 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur lg:px-8"
      onMouseEnter={() => setPausado(true)}
      onMouseLeave={() => setPausado(false)}
      onFocus={() => setPausado(true)}
      onBlur={() => setPausado(false)}
    >
      <div className="mx-auto flex w-full max-w-7xl items-start gap-3 sm:items-center">
        <span className="eyebrow hidden shrink-0 text-accent md:block">Progressive</span>
        {/* Altura mínima por faixa de tela: o rodapé não muda de tamanho a cada troca de anúncio. */}
        <div key={atual.id} className="flex min-h-[7rem] min-w-0 flex-1 items-center animate-in fade-in duration-500 sm:min-h-[4.5rem] lg:min-h-[5rem]" aria-live="polite">
          <CartaoAnuncioSalvo a={atual} className="w-full" />
        </div>
        <button
          onClick={fechar}
          aria-label="Fechar anúncios"
          className="grid min-h-[44px] min-w-[44px] shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      {lista.length > 1 && (
        <div className="mx-auto mt-1 flex justify-center gap-1" role="tablist" aria-label="Escolher anúncio">
          {lista.map((a, i) => (
            <button
              key={a.id}
              role="tab"
              aria-selected={i === indice}
              aria-label={`Anúncio ${i + 1} de ${lista.length}`}
              onClick={() => setIndice(i)}
              className="grid min-h-[28px] min-w-[28px] place-items-center"
            >
              <span className={cn("block h-1.5 rounded-full transition-all", i === indice ? "w-5 bg-accent" : "w-1.5 bg-border")} />
            </button>
          ))}
        </div>
      )}
    </aside>
  );
}
