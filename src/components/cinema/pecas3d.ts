import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { SVGLoader } from "three/examples/jsm/loaders/SVGLoader.js";

/**
 * Peças de xadrez em 3D (só no navegador; carregado sob demanda por Fundo3D).
 * Corpos torneados (LatheGeometry) com base arredondada, coroa, ameias e cruz modeladas; o cavalo é a silhueta extrudada com chanfro.
 * Material de marfim polido (verniz + reflexo do ambiente). Cada peça sai normalizada: altura 1 e centro na origem.
 */

export type NomePeca = "cavalo" | "peao" | "rei" | "rainha" | "torre";
export { THREE };

type Perfil = Array<[number, number]>;
const lathe = (p: Perfil) => new THREE.LatheGeometry(p.map(([r, y]) => new THREE.Vector2(r, y)), 80);

/** Base comum: disco com a borda arredondada. */
const BASE: Perfil = [[0, 0], [0.5, 0], [0.55, 0.02], [0.58, 0.06], [0.56, 0.1], [0.5, 0.13], [0.4, 0.16]];

const PERFIS: Record<Exclude<NomePeca, "cavalo">, Perfil> = {
  peao: [...BASE, [0.3, 0.24], [0.23, 0.42], [0.2, 0.6], [0.31, 0.64], [0.34, 0.69], [0.3, 0.72], [0.18, 0.74], [0, 0.74]],
  torre: [...BASE, [0.36, 0.26], [0.33, 0.72], [0.45, 0.78], [0.47, 0.86], [0.47, 0.98], [0.37, 0.98], [0.37, 0.92], [0, 0.92]],
  rainha: [...BASE, [0.34, 0.28], [0.24, 0.62], [0.2, 0.92], [0.35, 0.98], [0.4, 1.1], [0.5, 1.34], [0.36, 1.3], [0.16, 1.26], [0, 1.26]],
  rei: [...BASE, [0.34, 0.28], [0.25, 0.64], [0.21, 0.96], [0.36, 1.02], [0.4, 1.12], [0.44, 1.28], [0.3, 1.34], [0.14, 1.36], [0, 1.36]],
};

const CAVALO_D = "M20 54h30c1-9-1-16-6-21 6-4 9-11 6-18-3-6-10-9-17-8l-3-5-4 7c-8 4-14 11-15 20l7 4c4-2 6-5 9-7-3 6-8 11-7 28Z";

function material(opacidade: number) {
  return new THREE.MeshPhysicalMaterial({
    color: 0xeceae4,
    roughness: 0.26,
    metalness: 0.04,
    clearcoat: 1,
    clearcoatRoughness: 0.1,
    envMapIntensity: 1.1,
    transparent: true,
    opacity: opacidade,
    side: THREE.DoubleSide,
  });
}

const esfera = (r: number, x: number, y: number, z: number, m: THREE.Material) => {
  const e = new THREE.Mesh(new THREE.SphereGeometry(r, 28, 20), m);
  e.position.set(x, y, z);
  return e;
};
const caixa = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
  const c = new THREE.Mesh(new THREE.BoxGeometry(w, h, d, 2, 2, 2), m);
  c.position.set(x, y, z);
  return c;
};

/** Monta a peça e a normaliza: altura 1, centrada na origem, pronta para girar sobre o próprio centro. */
export function construirPeca(nome: NomePeca, opacidade: number): THREE.Group {
  const m = material(opacidade);
  const g = new THREE.Group();

  if (nome === "cavalo") {
    g.add(new THREE.Mesh(lathe([...BASE, [0.34, 0.16], [0, 0.16]]), m));
    const dados = new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path d="${CAVALO_D}"/></svg>`);
    const formas = SVGLoader.createShapes(dados.paths[0]!);
    const geo = new THREE.ExtrudeGeometry(formas, { depth: 12, bevelEnabled: true, bevelThickness: 3, bevelSize: 2.4, bevelSegments: 6, curveSegments: 28 });
    geo.scale(1 / 40, -1 / 40, 1 / 40);
    geo.translate(-35 / 40, 54 / 40 + 0.14, -6 / 40);
    g.add(new THREE.Mesh(geo, m));
  } else {
    g.add(new THREE.Mesh(lathe(PERFIS[nome]), m));
    if (nome === "peao") g.add(esfera(0.23, 0, 0.9, 0, m));
    if (nome === "torre") {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const c = caixa(0.2, 0.2, 0.17, Math.cos(a) * 0.4, 1.06, Math.sin(a) * 0.4, m);
        c.rotation.y = -a;
        g.add(c);
      }
    }
    if (nome === "rainha") {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        g.add(esfera(0.075, Math.cos(a) * 0.45, 1.36, Math.sin(a) * 0.45, m));
      }
      g.add(esfera(0.14, 0, 1.4, 0, m));
    }
    if (nome === "rei") {
      g.add(caixa(0.12, 0.42, 0.12, 0, 1.58, 0, m));
      g.add(caixa(0.34, 0.12, 0.12, 0, 1.62, 0, m));
    }
  }

  const caixaLimite = new THREE.Box3().setFromObject(g);
  const tamanho = caixaLimite.getSize(new THREE.Vector3());
  const centro = caixaLimite.getCenter(new THREE.Vector3());
  const k = 1 / tamanho.y;
  const pivo = new THREE.Group();
  g.scale.setScalar(k);
  g.position.set(-centro.x * k, -centro.y * k, -centro.z * k);
  pivo.add(g);
  return pivo;
}

export { RoomEnvironment };
