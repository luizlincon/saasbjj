import { FotoLoja } from "./FotoLoja";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { money } from "@/lib/format";
import { PrecoLoja } from "./PrecoLoja";
import { cn } from "@/lib/utils";
import type { ProdutoVitrine } from "@/services/loja.server";

/**
 * Camisetas penduradas numa arara. No computador, passar o mouse puxa a peça para a frente e mostra o nome; clicar (ou tocar, no celular)
 * abre a peça em destaque, com o fundo desfocado, setas, contador "04 / 10" e o botão para ver a disponibilidade (página do produto).
 * As fotos entram com `mix-blend-multiply`, então o fundo branco da foto some contra o fundo da página (branco).
 */

const foto = (id: string) => `/api/public/loja-imagem/${id}`;
const pad = (n: number) => String(n).padStart(2, "0");

/** Cabide de madeira com gancho, desenhado em SVG (nenhuma imagem a mais para carregar). */
function Cabide({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 60 34" className={cn("h-7 w-12", className)} aria-hidden="true" focusable="false">
      <path d="M30 1.5c-4 0-6.5 4-3 7l3 2.5" fill="none" stroke="#9ca3af" strokeWidth="2" strokeLinecap="round" />
      <path d="M30 11 5 29.5h50z" fill="none" stroke="#8a4524" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

export function AraraDeCamisetas({ produtos }: { produtos: ProdutoVitrine[] }) {
  const [aberta, setAberta] = useState<number | null>(null);
  if (produtos.length === 0) return null;

  return (
    <section aria-label="Camisetas" className="relative bg-background pb-4 pt-3">
      <div className="overflow-x-auto pb-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div className="relative mx-auto flex min-w-max justify-center px-10 pt-5 md:px-16">
          {/* A barra da arara */}
          <div aria-hidden="true" className="absolute inset-x-3 top-[18px] h-[9px] rounded-full bg-gradient-to-b from-zinc-100 via-zinc-400 to-zinc-500 shadow-[0_2px_3px_rgba(0,0,0,0.25)]">
            <span className="absolute -left-2 -top-[3px] h-[15px] w-3 rounded-sm bg-zinc-400" />
            <span className="absolute -right-2 -top-[3px] h-[15px] w-3 rounded-sm bg-zinc-400" />
          </div>
          <ul className="relative flex items-start gap-1 sm:gap-3">
            {produtos.map((p, i) => (
              <li key={p.id} className="group/peca relative w-[132px] shrink-0 sm:w-[168px]">
                <button
                  type="button"
                  onClick={() => setAberta(i)}
                  aria-label={`${p.nome}, ${money(p.preco)}. Abrir em destaque`}
                  className="flex w-full flex-col items-center outline-none"
                >
                  <Cabide className="relative z-10" />
                  <span className="relative -mt-3 block aspect-[4/5] w-full origin-top transition-transform duration-300 ease-out group-hover/peca:z-20 group-hover/peca:scale-[1.28] group-focus-within/peca:scale-[1.28]">
                    {p.imagens[0] ? (
                      <>
                        <FotoLoja
                          src={foto(p.imagens[0])}
                          alt=""
                          loading="lazy"
                          draggable={false}
                          className={cn("h-full w-full object-contain mix-blend-multiply [filter:brightness(1.03)] transition-opacity duration-300", p.imagens[1] && "group-hover/peca:opacity-0 group-focus-within/peca:opacity-0")}
                        />
                        {p.imagens[1] && (
                          <FotoLoja
                            src={foto(p.imagens[1])}
                            alt=""
                            loading="lazy"
                            draggable={false}
                            className="absolute inset-0 h-full w-full object-contain opacity-0 mix-blend-multiply [filter:brightness(1.03)] transition-opacity duration-300 group-hover/peca:opacity-100 group-focus-within/peca:opacity-100"
                          />
                        )}
                      </>
                    ) : (
                      <span className="flex h-full items-center justify-center text-[10px] uppercase tracking-widest text-muted-foreground">Sem foto</span>
                    )}
                  </span>
                  {p.esgotado && <span className="mt-1 text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Esgotado</span>}
                </button>
                {/* Nome só aparece com o mouse em cima (no celular o toque abre a peça) */}
                <p className="pointer-events-none absolute inset-x-0 top-full z-20 mt-3 px-2 text-center font-display text-sm italic text-foreground opacity-0 transition-opacity duration-200 group-hover/peca:opacity-100 group-focus-within/peca:opacity-100">
                  {p.nome}
                </p>
              </li>
            ))}
          </ul>
        </div>
      </div>
      {aberta !== null && <PecaEmDestaque produtos={produtos} indice={aberta} aoMudar={setAberta} aoFechar={() => setAberta(null)} />}
    </section>
  );
}

function PecaEmDestaque({ produtos, indice, aoMudar, aoFechar }: { produtos: ProdutoVitrine[]; indice: number; aoMudar: (i: number) => void; aoFechar: () => void }) {
  const total = produtos.length;
  const p = produtos[indice]!;
  const inicioToque = useRef<number | null>(null);
  const [lado, setLado] = useState(0);
  useEffect(() => setLado(0), [indice]);
  const fotos = p.imagens;
  const rotulo = (i: number) => (i === 0 ? "Frente" : i === 1 ? "Verso" : `Foto ${i + 1}`);
  const irPara = useCallback((i: number) => aoMudar((i + total) % total), [aoMudar, total]);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") aoFechar();
      if (e.key === "ArrowRight") irPara(indice + 1);
      if (e.key === "ArrowLeft") irPara(indice - 1);
    };
    window.addEventListener("keydown", tecla);
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", tecla);
      document.body.style.overflow = antes;
    };
  }, [aoFechar, indice, irPara]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={p.nome}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-background/90 backdrop-blur-xl animate-in fade-in duration-200"
      onClick={(e) => e.target === e.currentTarget && aoFechar()}
      onTouchStart={(e) => (inicioToque.current = e.touches[0]?.clientX ?? null)}
      onTouchEnd={(e) => {
        const x0 = inicioToque.current;
        const x1 = e.changedTouches[0]?.clientX;
        inicioToque.current = null;
        if (x0 == null || x1 == null || Math.abs(x1 - x0) < 50) return;
        irPara(indice + (x1 < x0 ? 1 : -1));
      }}
    >
      <button type="button" onClick={aoFechar} autoFocus className="absolute right-5 top-5 text-[11px] font-medium uppercase tracking-[0.25em] hover:opacity-60 sm:right-10 sm:top-8">
        Fechar
      </button>

      <div className="flex w-full max-w-3xl items-center justify-center gap-2 px-3 sm:gap-8">
        <button type="button" onClick={() => irPara(indice - 1)} aria-label="Peça anterior" className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-foreground/40 transition-colors hover:bg-foreground hover:text-background", total < 2 && "invisible")}>
          <ArrowLeft className="h-4 w-4" />
        </button>
        <div key={p.id} className="flex w-full max-w-[420px] flex-col items-center animate-in fade-in zoom-in-95 duration-300">
          <Cabide className="h-10 w-16" />
          <div className="-mt-4 aspect-[4/5] w-full">
            {fotos[lado] ? (
              <FotoLoja
                key={fotos[lado]}
                src={foto(fotos[lado]!)}
                alt={`${p.nome} (${rotulo(lado).toLowerCase()})`}
                draggable={false}
                onClick={() => fotos.length > 1 && setLado((lado + 1) % fotos.length)}
                className={cn("h-full w-full object-contain mix-blend-multiply [filter:brightness(1.03)] animate-in fade-in duration-300", fotos.length > 1 && "cursor-pointer")}
              />
            ) : (
              <div className="flex h-full items-center justify-center text-xs uppercase tracking-widest text-muted-foreground">Sem foto</div>
            )}
          </div>
        </div>
        <button type="button" onClick={() => irPara(indice + 1)} aria-label="Próxima peça" className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-foreground/40 transition-colors hover:bg-foreground hover:text-background", total < 2 && "invisible")}>
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>

      {fotos.length > 1 && (
        <div className="mt-2 flex items-center gap-3" role="group" aria-label="Fotos da peça">
          {fotos.map((id, i) => (
            <button
              key={id}
              type="button"
              onClick={() => setLado(i)}
              aria-pressed={lado === i}
              aria-label={rotulo(i)}
              className={cn("flex flex-col items-center gap-1 text-[10px] uppercase tracking-[0.2em] text-muted-foreground transition-colors", lado === i && "text-foreground")}
            >
              <span className={cn("block h-14 w-12 overflow-hidden border bg-background", lado === i ? "border-foreground" : "border-border")}>
                <FotoLoja src={foto(id)} alt="" loading="lazy" draggable={false} className="h-full w-full object-contain mix-blend-multiply [filter:brightness(1.03)]" />
              </span>
              {rotulo(i)}
            </button>
          ))}
        </div>
      )}

      <div className="mt-4 flex flex-col items-center gap-2 px-6 text-center">
        <span className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
          {pad(indice + 1)} / {pad(total)}
        </span>
        <h2 className="font-display text-2xl italic leading-tight sm:text-3xl">{p.nome}</h2>
        <PrecoLoja className="text-sm tracking-[0.08em]" preco={p.preco} original={p.precoOriginal} />
        <Link
          to="/loja/$slug"
          params={{ slug: p.slug }}
          className="mt-2 rounded-full border border-foreground px-6 py-2.5 text-[11px] font-semibold uppercase tracking-[0.25em] transition-colors hover:bg-foreground hover:text-background"
        >
          {p.esgotado ? "Ver peça" : "Ver disponibilidade"}
        </Link>
      </div>
    </div>
  );
}
