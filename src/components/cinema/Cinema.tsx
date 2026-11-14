import { createElement, useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Camada de animação "cinema" da landing: acontece ao ROLAR a página, nos elementos que já existem (nada de vídeo).
 *
 * Como usar nos elementos da página:
 *  - `data-cn="subir | zoom | esquerda | direita | cortina | largura | card"`: o elemento entra com esse efeito quando aparece na tela.
 *  - `data-cn-delay="140"`: atraso em ms (para entrar um depois do outro).
 *  - `<CinemaTitulo>`: título que entra palavra por palavra, subindo de uma máscara.
 *  - `data-cn-hero` na seção do topo: a rolagem escurece, afasta e desfoca o conteúdo (progresso em \`--hp\`).
 *
 * Por cima de tudo: curtina preta que abre, granulado de filme, vinheta e uma linha fina de progresso da rolagem.
 * Acessibilidade: com "reduzir movimento" no aparelho nada se mexe e tudo já aparece; um aviso pequeno deixa o visitante ligar mesmo assim.
 * Sem JavaScript o conteúdo fica visível (os efeitos só escondem depois que a camada liga).
 */

const ESTILO = `
@keyframes cn-cortina{0%{opacity:1;visibility:visible}85%{opacity:0}100%{opacity:0;visibility:hidden}}
@keyframes cn-grao{0%{background-position:0 0}20%{background-position:-60px 40px}40%{background-position:30px -70px}60%{background-position:-90px -20px}80%{background-position:50px 60px}100%{background-position:0 0}}
@keyframes cn-titulo{0%{opacity:0;letter-spacing:.34em;filter:blur(14px);transform:scale(1.06)}100%{opacity:1;letter-spacing:-.01em;filter:blur(0);transform:none}}
@keyframes cn-entra{0%{opacity:0;transform:translateY(26px);filter:blur(6px)}100%{opacity:1;transform:none;filter:blur(0)}}

@keyframes cn-flutua{0%,100%{transform:translate3d(0,0,0) rotate(var(--r0,-4deg))}50%{transform:translate3d(0,-16px,0) rotate(var(--r1,4deg))}}
.cn-svg{transition:opacity .8s ease}
.cn-3d-on .cn-svg{opacity:0}
.cn-flutua{animation:cn-flutua var(--dur,9s) ease-in-out var(--atr,0s) infinite;will-change:transform}
.cn-raiz .cn-fx{position:fixed;inset:0;pointer-events:none}
.cn-cortina{background:#000;z-index:90;animation:cn-cortina 1.5s cubic-bezier(.6,0,.2,1) .15s both}
.cn-grao{z-index:80;opacity:.075;mix-blend-mode:screen;background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='220' height='220'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 .6 0'/></filter><rect width='100%25' height='100%25' filter='url(%23n)'/></svg>");animation:cn-grao .9s steps(1) infinite}
.cn-vinheta{z-index:70;background:radial-gradient(ellipse at center,transparent 52%,rgba(0,0,0,.5) 100%)}
.cn-progresso{inset:0 0 auto 0;height:2px;z-index:95;background:rgba(255,255,255,.85);transform-origin:0 50%;transform:scaleX(var(--sp,0))}

/* Topo: entra de dentro do escuro, título "abre" do desfoque; ao rolar, o conteúdo afasta e some */
.cn-raiz .cn-h-titulo{animation:cn-titulo 1.9s cubic-bezier(.16,1,.3,1) .55s both}
.cn-raiz .cn-h-1{animation:cn-entra 1.2s cubic-bezier(.16,1,.3,1) .35s both}
.cn-raiz .cn-h-2{animation:cn-entra 1.2s cubic-bezier(.16,1,.3,1) 1.35s both}
.cn-raiz .cn-h-3{animation:cn-entra 1.2s cubic-bezier(.16,1,.3,1) 1.65s both}
.cn-raiz .cn-h-4{animation:cn-entra 1.2s cubic-bezier(.16,1,.3,1) 1.95s both}
.cn-raiz [data-cn-saida]{opacity:calc(1 - var(--hp,0) * var(--hp,0) * 1.15);scale:calc(1 + var(--hp,0) * .1);translate:0 calc(var(--hp,0) * 60px);filter:blur(calc(var(--hp,0) * var(--hp,0) * 8px));will-change:opacity,scale,translate}
.cn-raiz [data-cn-fundo]{translate:0 calc(var(--hp,0) * 140px);scale:calc(1 + var(--hp,0) * .08)}

/* Entradas ao rolar (só depois que a camada liga; antes disso tudo fica visível) */
.cn-ativo [data-cn]{transition:opacity 1.1s cubic-bezier(.16,1,.3,1),transform 1.1s cubic-bezier(.16,1,.3,1),filter 1.1s cubic-bezier(.16,1,.3,1),clip-path 1.3s cubic-bezier(.65,0,.15,1)}
.cn-ativo [data-cn="subir"]{opacity:0;transform:translateY(54px);filter:blur(8px)}
.cn-ativo [data-cn="zoom"]{opacity:0;transform:scale(.9);filter:blur(8px)}
.cn-ativo [data-cn="esquerda"]{opacity:0;transform:translateX(-70px);filter:blur(6px)}
.cn-ativo [data-cn="direita"]{opacity:0;transform:translateX(70px);filter:blur(6px)}
.cn-ativo [data-cn="cortina"]{clip-path:inset(0 100% 0 0);opacity:.2}
.cn-ativo [data-cn="largura"]{transform:scaleX(0);transform-origin:50% 50%;opacity:.2}
.cn-ativo [data-cn="card"]{opacity:0;transform:perspective(900px) translateY(70px) rotateX(16deg) scale(.95);transform-origin:50% 100%;filter:blur(10px)}
.cn-ativo [data-cn].cn-on{opacity:1;transform:none;filter:none;clip-path:inset(0 0 0 0)}
.cn-ativo [data-cn="palavras"]{opacity:1;transform:none;filter:none}
.cn-w{display:inline-block;overflow:hidden;vertical-align:bottom;padding-bottom:.12em}
.cn-w>span{display:inline-block}
.cn-ativo [data-cn="palavras"] .cn-w>span{transform:translateY(112%);transition:transform 1.15s cubic-bezier(.16,1,.3,1);transition-delay:calc(var(--i,0) * 90ms + var(--d,0ms))}
.cn-ativo [data-cn="palavras"].cn-on .cn-w>span{transform:none}

@media (prefers-reduced-motion:reduce){
  .cn-raiz:not(.cn-forcar) .cn-fx{display:none}
  .cn-raiz:not(.cn-forcar) :is(.cn-h-titulo,.cn-h-1,.cn-h-2,.cn-h-3,.cn-h-4,.cn-flutua){animation:none}
  .cn-raiz:not(.cn-forcar) :is([data-cn-saida],[data-cn-fundo]){opacity:1;scale:1;translate:none;filter:none}
}
`;

/** Título que entra palavra por palavra, subindo de uma máscara quando aparece na tela. */
export function CinemaTitulo({ as = "h2", className, children, atraso = 0 }: { as?: "h1" | "h2" | "h3"; className?: string; children: string; atraso?: number }) {
  const palavras = children.split(" ");
  return createElement(
    as,
    { className, "data-cn": "palavras", style: { "--d": `${atraso}ms` } },
    palavras.map((p, i) => (
      <span key={i}>
        <span className="cn-w">
          <span style={{ "--i": i } as React.CSSProperties}>{p}</span>
        </span>
        {i < palavras.length - 1 ? " " : ""}
      </span>
    )),
  );
}

export function CinemaProvider({ children }: { children: ReactNode }) {
  const raiz = useRef<HTMLDivElement>(null);
  const [pedeMenos, setPedeMenos] = useState(false);
  const [ligadas, setLigadas] = useState(false);
  const [montado, setMontado] = useState(false);

  useEffect(() => {
    setMontado(true);
    setPedeMenos(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    try {
      setLigadas(localStorage.getItem("cn-anim") === "1");
    } catch {
      // sem armazenamento: vale só nesta visita
    }
  }, []);

  const semMovimento = pedeMenos && !ligadas;
  // A classe é do React (e não de classList): o React reescreve o atributo `class` a cada mudança de estado e apagaria uma classe posta à mão.
  const ativo = montado && !semMovimento;

  useEffect(() => {
    const el = raiz.current;
    if (!el || !ativo) return;

    // Entradas: cada [data-cn] acende quando 14% dele aparece; `data-cn-delay` escalona
    const alvos = Array.from(el.querySelectorAll<HTMLElement>("[data-cn]"));
    alvos.forEach((a) => {
      const d = a.getAttribute("data-cn-delay");
      if (d && a.getAttribute("data-cn") !== "palavras") a.style.transitionDelay = `${d}ms`;
    });
    const obs = new IntersectionObserver(
      (lista) => {
        for (const e of lista) {
          if (e.isIntersecting) {
            e.target.classList.add("cn-on");
            obs.unobserve(e.target);
          }
        }
      },
      { threshold: 0.14, rootMargin: "0px 0px -7% 0px" },
    );
    alvos.forEach((a) => obs.observe(a));

    // Rolagem: progresso do topo (--hp) e da página (--sp), em um único quadro por vez
    const topo = el.querySelector<HTMLElement>("[data-cn-hero]");
    const camadas = Array.from(el.querySelectorAll<HTMLElement>("[data-cn-par]"));
    let espera = false;
    const atualizar = () => {
      espera = false;
      const y = window.scrollY;
      if (topo) topo.style.setProperty("--hp", String(Math.min(1, Math.max(0, y / (topo.offsetHeight * 0.85))).toFixed(3)));
      const total = document.documentElement.scrollHeight - window.innerHeight;
      el.style.setProperty("--sp", String(total > 0 ? (y / total).toFixed(4) : 0));
      // Peças de fundo: cada uma desliza num ritmo próprio em relação à rolagem (só as que estão perto da tela)
      for (const c of camadas) {
        const r = c.getBoundingClientRect();
        if (r.bottom < -300 || r.top > window.innerHeight + 300) continue;
        const fator = Number(c.getAttribute("data-cn-par")) || 0;
        const desloc = (r.top + r.height / 2 - window.innerHeight / 2) * -fator;
        const alvo = c.firstElementChild as HTMLElement | null;
        if (alvo) alvo.style.translate = `0 ${desloc.toFixed(1)}px`;
      }
    };
    const aoRolar = () => {
      if (!espera) {
        espera = true;
        requestAnimationFrame(atualizar);
      }
    };
    atualizar();
    window.addEventListener("scroll", aoRolar, { passive: true });
    window.addEventListener("resize", aoRolar);
    return () => {
      obs.disconnect();
      window.removeEventListener("scroll", aoRolar);
      window.removeEventListener("resize", aoRolar);
    };
  }, [ativo]);

  const ligar = () => {
    try {
      localStorage.setItem("cn-anim", "1");
    } catch {
      // idem
    }
    setLigadas(true);
  };

  return (
    <div ref={raiz} className={cn("cn-raiz contents", ligadas && "cn-forcar", ativo && "cn-ativo")}>
      <style>{ESTILO}</style>
      <div aria-hidden="true" className="cn-fx cn-vinheta" />
      <div aria-hidden="true" className="cn-fx cn-grao" />
      <div aria-hidden="true" className="cn-fx cn-progresso" />
      <div aria-hidden="true" className="cn-fx cn-cortina" />
      {children}
      {semMovimento && (
        <div role="status" className="fixed inset-x-3 bottom-4 z-[96] mx-auto flex max-w-md items-center justify-between gap-3 border border-border bg-background/95 px-4 py-3 text-sm text-foreground shadow-2xl backdrop-blur">
          <span>Seu aparelho está com “reduzir movimento”, então as animações estão paradas.</span>
          <button type="button" onClick={ligar} className="shrink-0 bg-foreground px-4 py-2 font-semibold text-background">
            Ativar animações
          </button>
        </div>
      )}
    </div>
  );
}
