import { lazy, Suspense, useEffect, useState } from "react";

// A biblioteca 3D (three + react-three-fiber) é pesada: só baixa no navegador, depois da página abrir, e só se houver WebGL.
const Moeda3D = lazy(() => import("./Moeda3D"));

function temWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

/** Moeda 3D decorativa do Quest. Nunca no servidor, nunca sem WebGL, nunca atrapalha a tela (sem WebGL, some). */
export function Moeda3DLazy({ className = "" }: { className?: string }) {
  const [pronto, setPronto] = useState(false);
  const [parada, setParada] = useState(false);
  useEffect(() => {
    setParada(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    const t = window.setTimeout(() => setPronto(temWebGL()), 1500);
    return () => window.clearTimeout(t);
  }, []);
  if (!pronto) return null;
  return (
    <div aria-hidden className={className}>
      <Suspense fallback={null}>
        <Moeda3D parada={parada} />
      </Suspense>
    </div>
  );
}
