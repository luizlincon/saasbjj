import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, Points, PointsMaterial } from "three";
import type { PerfilDeEfeito } from "@/lib/quest-engine";

/** Teto de partículas vivas ao mesmo tempo: os mesmos buffers são reaproveitados em anel (nada é criado durante a festa). */
const CAPACIDADE = 480;
const FORA = 99999;

function Sistema({ efeito }: { efeito: { id: number; perfil: PerfilDeEfeito } | null }) {
  const { size, invalidate } = useThree();
  const pos = useMemo(() => new Float32Array(CAPACIDADE * 3).fill(FORA), []);
  const cor = useMemo(() => new Float32Array(CAPACIDADE * 3), []);
  const vel = useMemo(() => new Float32Array(CAPACIDADE * 2), []);
  const vida = useMemo(() => new Float32Array(CAPACIDADE), []);
  const total = useMemo(() => new Float32Array(CAPACIDADE).fill(1), []);
  const grav = useMemo(() => new Float32Array(CAPACIDADE), []);
  const base = useMemo(() => new Float32Array(CAPACIDADE * 3), []);
  const proximo = useRef(0);
  const vivas = useRef(0);
  const gerado = useRef(0);

  const geometria = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(pos, 3));
    g.setAttribute("color", new BufferAttribute(cor, 3));
    g.boundingSphere = null;
    return g;
  }, [pos, cor]);

  const material = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const x = c.getContext("2d")!;
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.35, "rgba(255,255,255,0.55)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
    return new PointsMaterial({ size: 13, sizeAttenuation: false, map: new CanvasTexture(c), vertexColors: true, transparent: true, depthWrite: false, blending: AdditiveBlending });
  }, []);

  const pontos = useMemo(() => new Points(geometria, material), [geometria, material]);

  useEffect(
    () => () => {
      geometria.dispose();
      material.map?.dispose();
      material.dispose();
    },
    [geometria, material],
  );

  useEffect(() => {
    if (!efeito || efeito.perfil.particulas <= 0 || gerado.current === efeito.id) return;
    gerado.current = efeito.id;
    const { perfil } = efeito;
    const cores = perfil.cores.map((h) => new Color(h));
    const aCriar = Math.min(perfil.particulas, CAPACIDADE);
    const metade = size.height * 0.15; // explosão um pouco acima do centro, onde fica o gorila
    for (let k = 0; k < aCriar; k++) {
      const i = proximo.current;
      proximo.current = (i + 1) % CAPACIDADE;
      const confete = perfil.confete && k % 3 === 0;
      const c = cores[Math.floor(Math.random() * cores.length)]!;
      if (confete) {
        base[i * 3] = (Math.random() - 0.5) * size.width;
        base[i * 3 + 1] = size.height / 2 + 10;
        vel[i * 2] = (Math.random() - 0.5) * 60;
        vel[i * 2 + 1] = -(120 + Math.random() * 160);
        grav[i] = -30;
        total[i] = 1.8 + Math.random() * 1.2;
      } else {
        const ang = Math.random() * Math.PI * 2;
        const v = 110 + Math.random() * 300;
        base[i * 3] = 0;
        base[i * 3 + 1] = metade;
        vel[i * 2] = Math.cos(ang) * v;
        vel[i * 2 + 1] = Math.sin(ang) * v + 80;
        grav[i] = -340;
        total[i] = 0.8 + Math.random() * 0.9;
      }
      pos[i * 3] = base[i * 3]!;
      pos[i * 3 + 1] = base[i * 3 + 1]!;
      pos[i * 3 + 2] = 0;
      cor[i * 3] = c.r;
      cor[i * 3 + 1] = c.g;
      cor[i * 3 + 2] = c.b;
      vida[i] = total[i]!;
      // guarda a cor "cheia" para o desvanecer (em blending aditivo, escurecer = sumir)
      base[i * 3 + 2] = c.getHex();
    }
    vivas.current += aCriar;
    invalidate();
  }, [efeito, size.width, size.height, pos, cor, vel, vida, total, grav, base, invalidate]);

  useFrame((_, dt) => {
    const passo = Math.min(dt, 0.05);
    let vivasAgora = 0;
    const c = new Color();
    for (let i = 0; i < CAPACIDADE; i++) {
      if (vida[i]! <= 0) continue;
      vida[i] = vida[i]! - passo;
      if (vida[i]! <= 0) {
        pos[i * 3] = FORA;
        pos[i * 3 + 1] = FORA;
        continue;
      }
      vel[i * 2 + 1] = vel[i * 2 + 1]! + grav[i]! * passo;
      pos[i * 3] = pos[i * 3]! + vel[i * 2]! * passo;
      pos[i * 3 + 1] = pos[i * 3 + 1]! + vel[i * 2 + 1]! * passo;
      const f = Math.min(1, (vida[i]! / total[i]!) * 1.6);
      c.setHex(base[i * 3 + 2]!);
      cor[i * 3] = c.r * f;
      cor[i * 3 + 1] = c.g * f;
      cor[i * 3 + 2] = c.b * f;
      vivasAgora++;
    }
    vivas.current = vivasAgora;
    geometria.attributes["position"]!.needsUpdate = true;
    geometria.attributes["color"]!.needsUpdate = true;
    if (vivasAgora > 0) invalidate();
  });

  return <primitive object={pontos} frustumCulled={false} />;
}

export default function ParticulasWebGL({ efeito }: { efeito: { id: number; perfil: PerfilDeEfeito } | null }) {
  return (
    <Canvas
      orthographic
      camera={{ position: [0, 0, 10], zoom: 1, near: 0.1, far: 50 }}
      dpr={[1, 1.5]}
      frameloop="demand"
      gl={{ alpha: true, antialias: false, powerPreference: "low-power" }}
      style={{ background: "transparent", pointerEvents: "none" }}
    >
      <Sistema efeito={efeito} />
    </Canvas>
  );
}
