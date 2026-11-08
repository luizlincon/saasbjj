import { GRAU_MAXIMO as GRAU_MAX, ordemDaFaixaCatalogo, type Belt } from "@/lib/checkmat";

/** Lógica pura da graduação em massa. A ordem das faixas é a de `BELTS` (infantis entre a branca e a azul). */

export const GRAU_MAXIMO = GRAU_MAX;

/** Máximo de alunos por gravação; é o mesmo teto da server function. */
export const LIMITE_ALUNOS_GRADUACAO = 500;

export type MotivoRecusa = "igual" | "retrocesso" | "grau_invalido";

export type ResultadoValidacao = { ok: true } | { ok: false; motivo: MotivoRecusa };

export interface EntradaValidacao {
  beltAtual: Belt;
  degreeAtual: number;
  beltNova: Belt;
  degreeNovo: number;
}

export interface LinhaLote {
  studentId: string;
  beltAtual: Belt;
  degreeAtual: number;
  beltNova: Belt;
  degreeNovo: number;
}

export function ordemDaFaixa(faixa: Belt): number {
  return ordemDaFaixaCatalogo(faixa);
}

/** Posição única faixa+grau: cada faixa ocupa um bloco de 10 posições, o grau desempata dentro dela. */
const posicao = (faixa: Belt, grau: number) => ordemDaFaixa(faixa) * 10 + grau;

export function validarGraduacao(e: EntradaValidacao): ResultadoValidacao {
  if (!Number.isInteger(e.degreeNovo) || e.degreeNovo < 0 || e.degreeNovo > GRAU_MAXIMO) {
    return { ok: false, motivo: "grau_invalido" };
  }
  const atual = posicao(e.beltAtual, e.degreeAtual);
  const nova = posicao(e.beltNova, e.degreeNovo);
  if (nova === atual) return { ok: false, motivo: "igual" };
  if (nova < atual) return { ok: false, motivo: "retrocesso" };
  return { ok: true };
}

/** Valida uma linha considerando a opção explícita de permitir retrocesso (igual e grau inválido nunca passam). */
export function avaliarLinha(
  linha: EntradaValidacao,
  opcoes: { permitirRetrocesso: boolean },
): ResultadoValidacao {
  const r = validarGraduacao(linha);
  if (!r.ok && r.motivo === "retrocesso" && opcoes.permitirRetrocesso) return { ok: true };
  return r;
}

export function planejarLote(
  linhas: LinhaLote[],
  opcoes: { permitirRetrocesso: boolean },
): { validas: LinhaLote[]; recusadas: Array<LinhaLote & { motivo: MotivoRecusa }> } {
  const validas: LinhaLote[] = [];
  const recusadas: Array<LinhaLote & { motivo: MotivoRecusa }> = [];
  for (const linha of linhas) {
    const r = avaliarLinha(linha, opcoes);
    if (r.ok) validas.push(linha);
    else recusadas.push({ ...linha, motivo: r.motivo });
  }
  return { validas, recusadas };
}

/** Linhas do lote: só quem está selecionado E teve a nova faixa/grau escolhida. */
export function linhasParaGravar(
  alunos: Array<{ id: string; belt: Belt; degree: number }>,
  selecionados: Set<string>,
  novas: Record<string, { belt: Belt; degree: number } | undefined>,
): LinhaLote[] {
  const linhas: LinhaLote[] = [];
  for (const a of alunos) {
    const nova = novas[a.id];
    if (!selecionados.has(a.id) || !nova) continue;
    linhas.push({
      studentId: a.id,
      beltAtual: a.belt,
      degreeAtual: a.degree,
      beltNova: nova.belt,
      degreeNovo: nova.degree,
    });
  }
  return linhas;
}

const ROTULOS: Record<MotivoRecusa, string> = {
  igual: "O aluno já está nessa faixa e grau.",
  retrocesso: "Retroceder faixa ou grau exige confirmação explícita.",
  grau_invalido: `Grau inválido (use de 0 a ${GRAU_MAXIMO}).`,
};

export function rotuloMotivo(motivo: MotivoRecusa): string {
  return ROTULOS[motivo];
}
