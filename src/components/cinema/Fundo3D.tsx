import { useEffect, useRef, useState, type ReactNode } from "react";
import type { NomePeca } from "./pecas3d";

/**
 * Fundo 3D de uma seção: as `PecaFlutuante` filhas (já posicionadas e dimensionadas por classes responsivas) viram peças de xadrez
 * em 3D de verdade, desenhadas num canvas WebGL que cobre a seção, ATRÁS do conteúdo. Cada peça gira devagar, balança, flutua e
 * desliza ao rolar (`data-cn-par`), com perspectiva e reflexo de marfim polido.
 *
 * Sem WebGL, sem JavaScript ou até a biblioteca carregar, continuam valendo as silhuetas (fallback). Só desenha enquanto a seção
 * está na tela. Com "reduzir movimento" (e sem ter ativado as animações) desenha um quadro parado.
 */
export function Fundo3D({ children }: { children: ReactNode }) {
  const caixa = useRef<HTMLDivElement>(null);
  const tela = useRef<HTMLCanvasElement>(null);
  const [ativo, setAtivo] = useState(false);

  useEffect(() => {
    const el = caixa.current;
    const canvas = tela.current;
    if (!el || !canvas) return;
    let parar = false;
    let limpar: (() => void) | null = null;

    (async () => {
      let T: typeof import("./pecas3d");
      try {
        T = await import("./pecas3d");
      } catch {
        return;
      }
      if (parar) return;
      const { THREE, construirPeca, RoomEnvironment } = T;

      let renderer: InstanceType<typeof THREE.WebGLRenderer>;
      try {
        renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
      } catch {
        return; // sem WebGL: ficam as silhuetas
      }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.outputColorSpace = THREE.SRGBColorSpace;

      const cena = new THREE.Scene();
      const pmrem = new THREE.PMREMGenerator(renderer);
      cena.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      const luz = new THREE.DirectionalLight(0xffffff, 1.6);
      luz.position.set(-0.6, 1, 1.4);
      cena.add(luz, new THREE.AmbientLight(0xffffff, 0.25));

      const FOV = 30;
      const camera = new THREE.PerspectiveCamera(FOV, 1, 10, 5000);

      type Item = { ancora: HTMLElement; peca: InstanceType<typeof THREE.Group>; par: number; dur: number; fase: number; giro: number };
      const itens: Item[] = Array.from(el.querySelectorAll<HTMLElement>("[data-peca]")).map((ancora, i) => {
        const nome = ancora.dataset["peca"] as NomePeca;
        const claro = Number(ancora.dataset["claro"] ?? 0.08);
        const peca = construirPeca(nome, Math.min(0.46, Math.max(0.22, claro * 4.2)));
        cena.add(peca);
        return {
          ancora,
          peca,
          par: Number(ancora.getAttribute("data-cn-par")) || 0,
          dur: Number(ancora.dataset["dur"] ?? 9),
          fase: Number(ancora.dataset["atr"] ?? 0) + i * 1.3,
          giro: Number(ancora.dataset["giro"] ?? 5) * (Math.PI / 180),
        };
      });

      let L = 0;
      let A = 0;
      const ajustar = () => {
        L = el.clientWidth;
        A = el.clientHeight;
        if (!L || !A) return;
        renderer.setSize(L, A, false);
        camera.aspect = L / A;
        camera.fov = FOV;
        camera.position.set(L / 2, A / 2, A / 2 / Math.tan((FOV * Math.PI) / 360));
        camera.lookAt(L / 2, A / 2, 0);
        camera.updateProjectionMatrix();
      };

      const reduzido = window.matchMedia("(prefers-reduced-motion: reduce)").matches && !(() => {
        try {
          return localStorage.getItem("cn-anim") === "1";
        } catch {
          return false;
        }
      })();

      const desenhar = (agora: number) => {
        if (!L || !A) return;
        const t = reduzido ? 0 : agora / 1000;
        const c = el.getBoundingClientRect();
        for (const it of itens) {
          const r = it.ancora.getBoundingClientRect();
          if (r.width < 8) {
            it.peca.visible = false; // escondida neste tamanho de tela (hidden sm:block etc.)
            continue;
          }
          it.peca.visible = true;
          const desloc = (r.top + r.height / 2 - window.innerHeight / 2) * -it.par;
          const x = r.left - c.left + r.width / 2;
          const yCss = r.top - c.top + r.height / 2 + desloc + Math.sin((t / it.dur) * Math.PI * 2 + it.fase) * r.height * 0.05;
          it.peca.position.set(x, A - yCss, 0);
          it.peca.scale.setScalar(r.height);
          it.peca.rotation.set(0.14 + Math.sin(t * 0.45 + it.fase) * it.giro * 1.6, t * 0.32 + it.fase * 2, Math.sin(t * 0.3 + it.fase) * it.giro);
        }
        renderer.render(cena, camera);
      };

      let visivel = false;
      let quadro = 0;
      const laco = (agora: number) => {
        desenhar(agora);
        quadro = visivel && !reduzido ? requestAnimationFrame(laco) : 0;
      };
      const iniciar = () => {
        if (!quadro) quadro = requestAnimationFrame(laco);
      };
      const obs = new IntersectionObserver(
        ([e]) => {
          visivel = !!e?.isIntersecting;
          if (visivel) iniciar();
        },
        { rootMargin: "120px" },
      );
      obs.observe(el);
      const ro = new ResizeObserver(() => {
        ajustar();
        if (reduzido) requestAnimationFrame(desenhar);
      });
      ro.observe(el);
      ajustar();
      if (reduzido) {
        window.addEventListener("scroll", () => requestAnimationFrame(desenhar), { passive: true });
        requestAnimationFrame(desenhar);
      }
      setAtivo(true);

      limpar = () => {
        obs.disconnect();
        ro.disconnect();
        if (quadro) cancelAnimationFrame(quadro);
        for (const it of itens) it.peca.traverse((o) => {
          const m = o as InstanceType<typeof THREE.Mesh>;
          if (m.isMesh) {
            m.geometry.dispose();
            (m.material as InstanceType<typeof THREE.Material>).dispose();
          }
        });
        pmrem.dispose();
        renderer.dispose();
      };
      if (parar) limpar();
    })();

    return () => {
      parar = true;
      limpar?.();
    };
  }, []);

  return (
    <div ref={caixa} aria-hidden="true" className={`cn-3d pointer-events-none absolute inset-0 z-0 ${ativo ? "cn-3d-on" : ""}`}>
      <canvas ref={tela} className="absolute inset-0 h-full w-full" />
      {children}
    </div>
  );
}
