import { coresDaFaixa, type Belt } from "@/lib/checkmat";

/** Onde o modelo 3D do Flowzinho deve ser colocado (arquivo .glb). Sem ele, o painel segue com a imagem 2D. */
export const FRENZY_MODELO_URL = "/checkmat-quest/frenzy.glb";

/** Nomes (de material ou de peça) que o modelador deve dar à faixa para ela assumir a cor real do aluno. */
export const NOMES_DA_FAIXA = ["faixa", "belt"] as const;

export function ehPecaDaFaixa(nome: string | undefined | null): boolean {
  const n = (nome ?? "").toLowerCase();
  return NOMES_DA_FAIXA.some((x) => n.includes(x));
}

/** Cor (hex) da faixa do aluno para pintar a peça da faixa no modelo. */
export function corDaFaixa3D(faixa: Belt): string {
  return coresDaFaixa(faixa).base;
}
