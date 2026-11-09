import { useEffect, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { KnightLoader } from "./KnightLoader";
import { LIMITE_DEMORADO_MS, SERIO, TROCA_FRASE_MS, ehTelaSeria, sortearFrase } from "@/lib/funnyMessages";

/**
 * Espera com o cavalo e uma frase descontraída. A frase troca a cada 3 s e, passados 8 s, passa a usar as frases de "demora".
 * Em telas de pagamento/financeiro (`serio`, ou detectado pelo endereço) fica só "Carregando…". A área é `aria-live="polite"`
 * (vem do KnightLoader) e o cavalo para para quem desativou animações.
 */
export function CarregandoDivertido({ serio, className }: { serio?: boolean; className?: string }) {
  const caminho = useRouterState({ select: (s) => s.location.pathname });
  const sem = serio ?? ehTelaSeria(caminho);
  // Começa em "Carregando…" (igual no servidor e no navegador) e sorteia depois de montar, para não divergir na hidratação.
  const [frase, setFrase] = useState<string>(SERIO.loading);

  useEffect(() => {
    if (sem) {
      setFrase(SERIO.loading);
      return;
    }
    setFrase(sortearFrase("loading"));
    const inicio = Date.now();
    const id = window.setInterval(() => {
      const demorou = Date.now() - inicio >= LIMITE_DEMORADO_MS;
      setFrase(sortearFrase(demorou ? "loadingDemorado" : "loading"));
    }, TROCA_FRASE_MS);
    return () => window.clearInterval(id);
  }, [sem]);

  return <KnightLoader rotulo={frase} {...(className ? { className } : {})} />;
}
