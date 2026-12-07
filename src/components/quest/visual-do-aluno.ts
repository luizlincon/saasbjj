import { itensEquipados, type Equipados, type ItemVisual } from "@/lib/quest-visual";
import type { RecompensasDoAluno } from "@/services/quest-baus.server";

/** A coleção do aluno no formato que o Gorila desenha (com o que ele já tem marcado em `obtido`). */
export function colecaoVisual(
  r: RecompensasDoAluno | null | undefined,
): Array<ItemVisual & { obtido: boolean }> {
  return (r?.colecao ?? []).map((i) => ({
    id: i.id,
    codigo: i.codigo,
    slot: i.slot,
    camada: i.camada,
    raridade: i.raridade,
    obtido: i.obtido,
  }));
}

/** O que o aluno está vestindo, a partir de um mapa tipo → item (o do servidor ou um rascunho da tela). */
export function vestidoDe(
  r: RecompensasDoAluno | null | undefined,
  equipados: Equipados | undefined = r?.equipados,
): ItemVisual[] {
  return itensEquipados(equipados ?? {}, colecaoVisual(r));
}
