import { Canvas, useFrame, useLoader } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import { Box3, Color, Group, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type { Belt } from "@/lib/checkmat";
import { corDaFaixa3D, ehPecaDaFaixa, FRENZY_MODELO_URL } from "@/lib/frenzy-3d";

function Modelo({ faixa, parado }: { faixa: Belt; parado: boolean }) {
  const gltf = useLoader(GLTFLoader, FRENZY_MODELO_URL, (l) => l.setMeshoptDecoder(MeshoptDecoder));
  const grupo = useRef<Group>(null);
  const cena = useMemo(() => {
    const c = gltf.scene.clone(true);
    const caixa = new Box3().setFromObject(c);
    const tam = caixa.getSize(new Vector3());
    const centro = caixa.getCenter(new Vector3());
    const escala = 2 / Math.max(tam.y, 0.001);
    c.scale.setScalar(escala);
    c.position.set(-centro.x * escala, -centro.y * escala, -centro.z * escala);
    c.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      const novos = mats.map((m) => {
        if (ehPecaDaFaixa(m?.name) || ehPecaDaFaixa(o.name)) {
          const n = (m as MeshStandardMaterial).clone();
          n.color = new Color(corDaFaixa3D(faixa));
          return n;
        }
        return m;
      });
      o.material = Array.isArray(o.material) ? novos : novos[0]!;
    });
    return c;
  }, [gltf, faixa]);
  useFrame((s, dt) => {
    if (!grupo.current) return;
    const t = s.clock.elapsedTime;
    grupo.current.position.y = parado ? 0 : Math.sin(t * 1.6) * 0.03; // respira
    if (!parado) grupo.current.rotation.y = Math.sin(t * 0.5) * 0.5; // balança como na tela de personagem
  });
  return (
    <group ref={grupo}>
      <primitive object={cena} />
    </group>
  );
}

export default function FrenzyModelo3D({ faixa, parado }: { faixa: Belt; parado: boolean }) {
  return (
    <Canvas camera={{ position: [0, 0, 4.2], fov: 35 }} dpr={[1, 2]} gl={{ alpha: true, antialias: true }} frameloop={parado ? "demand" : "always"}>
      <ambientLight intensity={0.8} />
      <directionalLight position={[3, 4, 5]} intensity={2.4} />
      <directionalLight position={[-4, 1, -2]} intensity={0.9} color="#FF7A1A" />
      <Modelo faixa={faixa} parado={parado} />
    </Canvas>
  );
}
