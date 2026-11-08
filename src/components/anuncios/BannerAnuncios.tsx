import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import { ExternalLink, Play, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { assinaturaDoConjunto, noAr, proximoIndice, type Anuncio, type FormatoAnuncio, type TipoMidia } from "@/lib/anuncios";
import { cn } from "@/lib/utils";

const TROCA_MS = 8000;
const COLUNAS = "id, titulo, texto, formato, tem_imagem, tem_imagem_celular, tem_midia, midia_tipo, link_url, rotulo_link, publico, inicio, fim, ativo, ordem";

/** Mídia animada já pronta para tocar (`url` = endereço local do arquivo) ou `"carregando"` (reserva o espaço). */
export type MidiaPronta = { tipo: TipoMidia; url: string } | "carregando" | null;

const reduzMovimento = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * Banner completo: a imagem (ou GIF/vídeo) já traz o texto e ocupa a largura toda da faixa, na proporção original, sem nada por
 * cima. Se houver link, a imagem inteira é clicável. No celular usa a versão própria, se foi enviada.
 */
function BannerCompleto({ titulo, link, imagem, imagemCelular, midia }: { titulo: string; link: string | null; imagem: string | null | undefined; imagemCelular?: string | null | undefined; midia: MidiaPronta | undefined }) {
  const pronta = midia && midia !== "carregando" && midia.url ? midia : null;
  const capa = typeof imagem === "string" && imagem !== "carregando" ? imagem : undefined;
  const temCelular = typeof imagemCelular === "string" && imagemCelular !== "carregando";
  const base = "mx-auto h-auto max-h-48 w-full rounded-lg object-contain";
  const corpo = (
    <>
      {temCelular && <img src={imagemCelular!} alt={titulo} className="mx-auto h-auto max-h-64 w-full rounded-lg object-contain sm:hidden" />}
      <div className={cn(temCelular && "hidden sm:block")}>
        {pronta ? (
          pronta.tipo === "video" ? (
            <video src={pronta.url} poster={capa} autoPlay muted loop playsInline preload="auto" aria-label={titulo} className={base} />
          ) : (
            <img src={pronta.url} alt={titulo} className={base} />
          )
        ) : capa ? (
          <img src={capa} alt={titulo} className={base} />
        ) : (
          <div className="mx-auto h-20 w-full animate-pulse rounded-lg bg-muted" aria-hidden />
        )}
      </div>
    </>
  );
  return link ? (
    <a href={link} target="_blank" rel="noopener noreferrer" aria-label={`${titulo} (abre em outra aba)`} className="block w-full">
      {corpo}
    </a>
  ) : (
    <div className="w-full">{corpo}</div>
  );
}

/**
 * Um anúncio, no formato do rodapé. A tela de gestão usa o mesmo cartão para a prévia.
 * Proporção por tela:
 *  - celular: imagem quadrada pequena (ou mídia em 16:9) + texto lado a lado; o botão ocupa a largura toda embaixo;
 *  - tablet e desktop: tudo na mesma linha, e a imagem/mídia cresce com a tela.
 * GIF e vídeo tocam mudos e em repetição (estilo trailer); clicar amplia, com som e controles. Quem pediu menos movimento
 * vê só a capa. A altura mínima é fixa por faixa de tela para o rodapé não "pular" quando o rodízio troca de anúncio.
 */
export function CartaoAnuncio({
  a,
  imagem,
  midia,
  formato = "padrao",
  imagemCelular,
  className,
}: {
  a: Pick<Anuncio, "titulo" | "texto" | "link_url" | "rotulo_link">;
  formato?: FormatoAnuncio;
  /** Só no banner completo: versão da imagem para celular. */
  imagemCelular?: string | null;
  /** Imagem estática (a própria imagem do anúncio, ou a capa da mídia). vazio = sem imagem; "carregando" = reserva o espaço. */
  imagem?: string | null;
  midia?: MidiaPronta;
  className?: string;
}) {
  const [ampliado, setAmpliado] = useState(false);
  const temMidia = !!midia;
  const temImagem = !!imagem || temMidia;
  const temLink = !!(a.link_url && a.rotulo_link);
  const midiaPronta = midia && midia !== "carregando" && midia.url ? midia : null;
  const capa = typeof imagem === "string" && imagem !== "carregando" ? imagem : undefined;

  if (formato === "banner") {
    return (
      <div className={cn("w-full", className)}>
        <BannerCompleto titulo={a.titulo} link={a.link_url} imagem={imagem} imagemCelular={imagemCelular} midia={midia} />
      </div>
    );
  }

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
      {temMidia ? (
        <button
          type="button"
          onClick={() => (midiaPronta || capa) && setAmpliado(true)}
          aria-label={`Ampliar ${a.titulo}`}
          className="group relative aspect-video w-24 shrink-0 overflow-hidden rounded-lg border border-border bg-muted sm:w-32 lg:w-40"
        >
          {midiaPronta ? (
            midiaPronta.tipo === "video" ? (
              <video src={midiaPronta.url} poster={capa} autoPlay muted loop playsInline preload="auto" className="h-full w-full object-cover" />
            ) : (
              <img src={midiaPronta.url} alt="" className="h-full w-full object-cover" />
            )
          ) : capa ? (
            <img src={capa} alt="" className="h-full w-full object-cover" />
          ) : (
            <span className="block h-full w-full animate-pulse bg-muted" />
          )}
          <span className="absolute bottom-1 right-1 grid h-6 w-6 place-items-center rounded-full bg-black/60 text-white opacity-90 transition-opacity group-hover:opacity-100" aria-hidden>
            <Play className="h-3 w-3" fill="currentColor" />
          </span>
        </button>
      ) : (
        imagem &&
        (imagem === "carregando" ? (
          <div className="aspect-square h-12 w-12 shrink-0 animate-pulse rounded-lg bg-muted sm:h-14 sm:w-14 lg:h-16 lg:w-16" aria-hidden />
        ) : (
          <img
            src={imagem}
            alt=""
            className="aspect-square h-12 w-12 shrink-0 rounded-lg border border-border object-cover sm:h-14 sm:w-14 lg:h-16 lg:w-16"
          />
        ))
      )}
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

      {temMidia && (
        <Dialog open={ampliado} onOpenChange={setAmpliado}>
          <DialogContent className="max-w-3xl overflow-hidden p-0">
            <DialogTitle className="sr-only">{a.titulo}</DialogTitle>
            <DialogDescription className="sr-only">{a.texto}</DialogDescription>
            {midiaPronta?.tipo === "video" ? (
              <video src={midiaPronta.url} poster={capa} controls autoPlay playsInline className="max-h-[80vh] w-full bg-black" />
            ) : (
              (midiaPronta?.url ?? capa) && <img src={midiaPronta?.url ?? capa} alt={a.titulo} className="max-h-[80vh] w-full object-contain" />
            )}
            <div className="p-4">
              <p className="font-display text-fluid-lg">{a.titulo}</p>
              <p className="mt-1 text-sm text-muted-foreground">{a.texto}</p>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

/** Cartão de um anúncio já salvo: busca imagem e mídia só quando precisa (a lista não carrega arquivos). */
export function CartaoAnuncioSalvo({
  a,
  className,
}: {
  a: Pick<Anuncio, "id" | "titulo" | "texto" | "link_url" | "rotulo_link" | "tem_imagem" | "tem_midia" | "midia_tipo" | "formato" | "tem_imagem_celular">;
  className?: string;
}) {
  const celular = useQuery({
    queryKey: ["anuncio-imagem-celular", a.id],
    enabled: a.formato === "banner" && a.tem_imagem_celular,
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await supabase.from("anuncios").select("imagem_celular_data").eq("id", a.id).maybeSingle();
      if (error) throw error;
      return (data as { imagem_celular_data: string | null } | null)?.imagem_celular_data ?? null;
    },
  });
  const imagem = useQuery({
    queryKey: ["anuncio-imagem", a.id],
    enabled: a.tem_imagem,
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await supabase.from("anuncios").select("imagem_data").eq("id", a.id).maybeSingle();
      if (error) throw error;
      return (data as { imagem_data: string | null } | null)?.imagem_data ?? null;
    },
  });

  // Quem pediu menos movimento não baixa o GIF/vídeo: fica só a capa.
  const queroMidia = a.tem_midia && !reduzMovimento();
  const arquivo = useQuery({
    queryKey: ["anuncio-midia", a.id],
    enabled: queroMidia,
    staleTime: Infinity,
    gcTime: 10 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("anuncios").select("midia_data").eq("id", a.id).maybeSingle();
      if (error) throw error;
      const dataUrl = (data as { midia_data: string | null } | null)?.midia_data;
      if (!dataUrl) return null;
      // Guarda o arquivo (não o endereço): cada vez que o anúncio volta ao rodízio ele cria um endereço novo e o libera ao sair.
      return await (await fetch(dataUrl)).blob();
    },
  });
  // Endereço local do arquivo (blob): toca em qualquer navegador, inclusive no iPhone, sem pedir o arquivo de novo.
  const [urlMidia, setUrlMidia] = useState<string | null>(null);
  useEffect(() => {
    if (!arquivo.data) {
      setUrlMidia(null);
      return;
    }
    const url = URL.createObjectURL(arquivo.data);
    setUrlMidia(url);
    return () => URL.revokeObjectURL(url);
  }, [arquivo.data]);

  const midia: MidiaPronta = !a.tem_midia
    ? null
    : !queroMidia
      ? { tipo: a.midia_tipo ?? "video", url: "" }
      : urlMidia && a.midia_tipo
        ? { tipo: a.midia_tipo, url: urlMidia }
        : "carregando";
  const capa = a.tem_imagem ? (imagem.data ?? "carregando") : null;
  return (
    <CartaoAnuncio
      a={a}
      imagem={capa}
      midia={midia}
      formato={a.formato}
      imagemCelular={a.formato === "banner" && a.tem_imagem_celular ? (celular.data ?? "carregando") : null}
      {...(className ? { className } : {})}
    />
  );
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

  useEffect(() => {
    if (pausado || reduzMovimento() || lista.length < 2) return;
    const id = window.setInterval(() => setIndice((i) => proximoIndice(i, lista.length)), TROCA_MS);
    return () => window.clearInterval(id);
  }, [pausado, lista.length]);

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
        {atual.formato !== "banner" && <span className="eyebrow hidden shrink-0 text-accent md:block">Progressive</span>}
        {/* Altura mínima por faixa de tela: o rodapé não muda de tamanho a cada troca de anúncio. */}
        <div
          key={atual.id}
          className={cn(
            "relative flex min-w-0 flex-1 items-center animate-in fade-in duration-500",
            atual.formato === "banner" ? "" : "min-h-[7rem] sm:min-h-[5rem] lg:min-h-[6.5rem]",
          )}
          aria-live="polite"
        >
          <CartaoAnuncioSalvo a={atual} className="w-full" />
          {atual.formato === "banner" && (
            <button
              onClick={fechar}
              aria-label="Fechar anúncios"
              className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-black/55 text-white backdrop-blur hover:bg-black/75"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        {atual.formato !== "banner" && (
          <button
            onClick={fechar}
            aria-label="Fechar anúncios"
            className="grid min-h-[44px] min-w-[44px] shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        )}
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
