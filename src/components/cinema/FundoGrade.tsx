import { useEffect, useRef } from "react";

/**
 * Fundo de grade de quadrados que anda na diagonal e acende sob o cursor/dedo (rastro que some devagar).
 * Canvas fixo atrás da página; não captura cliques. Com "reduzir movimento" fica parado (só o acender continua).
 */
export function FundoGrade({ lado = 56, linha = "rgba(255,255,255,0.07)", acende = "rgba(255,255,255,0.16)", velocidade = 0.25 }: { lado?: number; linha?: string; acende?: string; velocidade?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const parado = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0;
    let h = 0;
    let desloc = 0;
    let raf = 0;
    const rastro = new Map<string, number>(); // "coluna,linha" -> brilho 0..1
    let mouse: { x: number; y: number } | null = null;

    const medir = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const mover = (e: PointerEvent) => {
      mouse = { x: e.clientX, y: e.clientY };
    };
    const sair = () => {
      mouse = null;
    };

    const quadro = () => {
      ctx.clearRect(0, 0, w, h);
      if (!parado) desloc = (desloc + velocidade) % lado;
      if (mouse) {
        const c = Math.floor((mouse.x + desloc) / lado);
        const l = Math.floor((mouse.y + desloc) / lado);
        rastro.set(`${c},${l}`, 1);
      }
      ctx.fillStyle = acende;
      for (const [chave, v] of rastro) {
        const [c, l] = chave.split(",").map(Number) as [number, number];
        ctx.globalAlpha = v;
        ctx.fillRect(c * lado - desloc, l * lado - desloc, lado, lado);
        const novo = v - 0.012;
        if (novo <= 0) rastro.delete(chave);
        else rastro.set(chave, novo);
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = linha;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = -desloc; x <= w; x += lado) {
        ctx.moveTo(Math.round(x) + 0.5, 0);
        ctx.lineTo(Math.round(x) + 0.5, h);
      }
      for (let y = -desloc; y <= h; y += lado) {
        ctx.moveTo(0, Math.round(y) + 0.5);
        ctx.lineTo(w, Math.round(y) + 0.5);
      }
      ctx.stroke();
      raf = requestAnimationFrame(quadro);
    };

    medir();
    window.addEventListener("resize", medir);
    window.addEventListener("pointermove", mover, { passive: true });
    window.addEventListener("pointerleave", sair);
    raf = requestAnimationFrame(quadro);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", medir);
      window.removeEventListener("pointermove", mover);
      window.removeEventListener("pointerleave", sair);
    };
  }, [lado, linha, acende, velocidade]);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 h-full w-full [mask-image:radial-gradient(ellipse_at_50%_35%,#000_30%,transparent_85%)]"
    />
  );
}
