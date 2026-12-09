import { animate } from "motion";
import { useEffect, useRef, useState } from "react";

/** Número que sobe até o valor em ~0,8 s. Com "reduzir movimento" (ou sem janela), mostra o valor direto. */
export function ContadorAnimado({ valor, className }: { valor: number; className?: string }) {
  const [mostrado, setMostrado] = useState(valor);
  const anterior = useRef(valor);

  useEffect(() => {
    const de = anterior.current;
    anterior.current = valor;
    const quieto = typeof window === "undefined" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (quieto || de === valor) {
      setMostrado(valor);
      return;
    }
    const controle = animate(de, valor, {
      duration: 0.8,
      ease: "easeOut",
      onUpdate: (v) => setMostrado(Math.round(v)),
      onComplete: () => setMostrado(valor),
    });
    return () => controle.stop();
  }, [valor]);

  return <span className={className}>{mostrado}</span>;
}
