import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import type { Belt } from "@/lib/checkmat";
import { FRENZY_MODELO_URL } from "@/lib/frenzy-3d";

const FrenzyModelo3D = lazy(() => import("./FrenzyModelo3D"));

function temWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

/**
 * Flowzinho em 3D, se o arquivo `frenzy.glb` existir e o aparelho tiver WebGL; senão mostra `fallback` (a imagem 2D de sempre).
 * O botão deixa o aluno alternar. Nunca roda no servidor e nunca derruba a tela.
 */
export function FrenzyModelo3DLazy({ faixa, fallback }: { faixa: Belt; fallback: ReactNode }) {
  const [existe, setExiste] = useState(false);
  const [ligado, setLigado] = useState(true);
  const [parado, setParado] = useState(false);
  useEffect(() => {
    setParado(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    if (!temWebGL()) return;
    let vivo = true;
    fetch(FRENZY_MODELO_URL, { method: "HEAD" })
      .then((r) => vivo && setExiste(r.ok && !(r.headers.get("content-type") ?? "").includes("text/html")))
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, []);
  if (!existe) return <>{fallback}</>;
  return (
    <div className="relative">
      {ligado ? (
        <div className="aspect-[3/4] w-full" role="img" aria-label="Flowzinho em 3D">
          <Suspense fallback={fallback}>
            <FrenzyModelo3D faixa={faixa} parado={parado} />
          </Suspense>
        </div>
      ) : (
        fallback
      )}
      <button type="button" onClick={() => setLigado((v) => !v)} className="absolute bottom-1 right-1 min-h-11 rounded-full border border-border bg-background/80 px-3 text-xs md:min-h-0 md:py-1">
        {ligado ? "Ver em 2D" : "Ver em 3D"}
      </button>
    </div>
  );
}
