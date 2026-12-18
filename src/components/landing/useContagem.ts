import { useEffect, useRef, useState } from "react";

/** Anima um número de 0 até `alvo` quando o elemento aparece na tela (uma vez). Movimento reduzido: já mostra o alvo. */
export function useContagem(alvo: number, duracaoMs = 1400) {
  const ref = useRef<HTMLElement | null>(null);
  const [valor, setValor] = useState(alvo);

  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches || typeof IntersectionObserver === "undefined") return;
    setValor(0);
    let raf = 0;
    const obs = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      obs.disconnect();
      const t0 = performance.now();
      const passo = (t: number) => {
        const p = Math.min(1, (t - t0) / duracaoMs);
        setValor(Math.round(alvo * (1 - Math.pow(1 - p, 3))));
        if (p < 1) raf = requestAnimationFrame(passo);
      };
      raf = requestAnimationFrame(passo);
    }, { threshold: 0.4 });
    obs.observe(el);
    return () => {
      obs.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [alvo, duracaoMs]);

  return { ref, valor };
}
