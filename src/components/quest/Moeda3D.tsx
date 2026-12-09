import { Canvas, useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type { Group } from "three";

/** Moeda de GÁS em 3D (react-three-fiber). Decorativa: gira devagar; com "reduzir movimento" fica parada de frente. */
function Moeda({ parada }: { parada: boolean }) {
  const grupo = useRef<Group>(null);
  useFrame((_, dt) => {
    if (!parada && grupo.current) grupo.current.rotation.y += dt * 1.1;
  });
  return (
    <group ref={grupo} rotation={[0.25, parada ? 0.5 : 0, 0]}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[1, 1, 0.22, 48]} />
        <meshStandardMaterial color="#B99A5B" metalness={0.85} roughness={0.28} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.82, 0.05, 16, 48]} />
        <meshStandardMaterial color="#D8C08E" metalness={0.9} roughness={0.2} />
      </mesh>
      <mesh position={[0, 0, 0.12]}>
        <boxGeometry args={[0.18, 0.9, 0.04]} />
        <meshStandardMaterial color="#D8C08E" metalness={0.9} roughness={0.25} />
      </mesh>
    </group>
  );
}

export default function Moeda3D({ parada }: { parada: boolean }) {
  return (
    <Canvas camera={{ position: [0, 0, 3.2], fov: 40 }} dpr={[1, 2]} frameloop={parada ? "demand" : "always"} gl={{ alpha: true, antialias: true }}>
      <ambientLight intensity={0.9} />
      <directionalLight position={[3, 4, 5]} intensity={2.2} />
      <directionalLight position={[-3, -2, 2]} intensity={0.6} />
      <Moeda parada={parada} />
    </Canvas>
  );
}
