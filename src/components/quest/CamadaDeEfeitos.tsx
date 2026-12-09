import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import type { PerfilDeEfeito } from "@/lib/quest-engine";

// WebGL (three) só baixa no navegador, depois da primeira festa, e só se o aparelho tiver WebGL.
const ParticulasWebGL = lazy(() => import("./ParticulasWebGL"));

export function temWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

export interface EfeitoAtivo {
  id: number;
  perfil: PerfilDeEfeito;
}

/**
 * Camada por cima da tela que não intercepta toque: clarão suave, onda de choque (CSS, baratos) e partículas em WebGL.
 * Sem WebGL só some a parte de partículas; o resto continua.
 */
export function CamadaDeEfeitos({ efeito }: { efeito: EfeitoAtivo | null }) {
  const [gl, setGl] = useState(false);
  useEffect(() => setGl(temWebGL()), []);
  const p = efeito?.perfil;
  const [jaUsou, setJaUsou] = useState(false);
  useEffect(() => {
    if (p && p.particulas > 0) setJaUsou(true);
  }, [p]);
  if (!efeito || !p) return null;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-[55] overflow-hidden">
      {p.flash > 0 && <div key={`f${efeito.id}`} className="quest-flash absolute inset-0" style={{ ["--flash" as string]: String(p.flash) }} />}
      {p.ondaDeChoque && <div key={`o${efeito.id}`} className="quest-onda absolute left-1/2 top-[40%] h-40 w-40 rounded-full border-2 border-[#D8C08E]" />}
      {gl && (p.particulas > 0 || jaUsou) && (
        <SemFalhar><Suspense fallback={null}>
          <ParticulasWebGL efeito={efeito} />
        </Suspense></SemFalhar>
      )}
    </div>
  );
}

/** Se o WebGL falhar (driver, memória), as partículas somem e a tela do Quest segue normal. */
class SemFalhar extends Component<{ children: ReactNode }, { falhou: boolean }> {
  override state = { falhou: false };
  static getDerivedStateFromError() {
    return { falhou: true };
  }
  override componentDidCatch(e: Error) {
    console.error("[quest] efeitos WebGL falharam:", e.message);
  }
  override render() {
    return this.state.falhou ? null : this.props.children;
  }
}
