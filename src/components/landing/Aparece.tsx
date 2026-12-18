import { useEffect, useRef, useState, type ElementType, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Entrada ao rolar: o bloco sobe e aparece uma vez quando entra na tela. O servidor renderiza o conteúdo VISÍVEL (sem JS
 * nada some); só no navegador, e só para o que está abaixo da dobra, o bloco é escondido e revelado pelo observador.
 * `atraso` (ms) escalona irmãos. Movimento reduzido: nada é escondido.
 */
export function Aparece({ children, atraso = 0, className, como: Tag = "div" }: { children: ReactNode; atraso?: number; className?: string; como?: ElementType }) {
  const ref = useRef<HTMLElement | null>(null);
  const [estado, setEstado] = useState<"visivel" | "escondido" | "revelado">("visivel");

  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches || typeof IntersectionObserver === "undefined") return;
    const r = el.getBoundingClientRect();
    if (r.top < window.innerHeight * 0.9) return; // já está na primeira tela: não pisca
    setEstado("escondido");
    const obs = new IntersectionObserver(
      (entradas) => {
        if (entradas.some((e) => e.isIntersecting)) {
          setEstado("revelado");
          obs.disconnect();
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -6% 0px" },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  return (
    <Tag
      ref={ref as never}
      data-aparece={estado}
      style={atraso ? { transitionDelay: `${atraso}ms` } : undefined}
      className={cn("aparece", className)}
    >
      {children}
    </Tag>
  );
}
