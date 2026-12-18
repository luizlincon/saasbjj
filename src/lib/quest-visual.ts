/**
 * Personalização do Gorila (FlowQuest, Fase 7). Funções puras: o servidor entrega os itens que o aluno tem e os que ele equipou,
 * e aqui só se decide a ordem das camadas e o que muda ao equipar ou tirar um item.
 *
 * Todas as camadas vivem no MESMO quadro do Flowzinho (441×720) empilhadas na mesma posição, então o alinhamento nunca depende de
 * posicionar nada depois. A faixa real do aluno é sempre a ÚLTIMA camada: nenhum acessório consegue cobri-la nem trocá-la.
 * Itens são cosméticos e nunca tocam em faixa, grau ou graduação.
 */
import type { Slot } from "@/lib/quest-baus";
import { SLOTS } from "@/lib/quest-baus";

/** Tamanho do quadro do Flowzinho; é também o tamanho exigido para a imagem de camada (PNG transparente) de um item. */
export const QUADRO = { largura: 441, altura: 720 } as const;

/** Itens que vão ATRÁS do corpo (aparecem só nas bordas do Flowzinho). Os demais vão na frente. */
export const CODIGOS_ATRAS: ReadonlySet<string> = new Set(["capa-do-campeao"]);

/** Ordem de empilhamento dos itens da frente (do mais embaixo para o mais em cima). A faixa real vem depois de todos. */
export const ORDEM_DA_FRENTE: readonly Slot[] = [
  "kimono",
  "patch",
  "broche",
  "comemorativo",
  "acessorio",
  "oculos",
  "chapeu",
];

export interface ItemVisual {
  id: string;
  codigo: string;
  slot: Slot;
  /** PNG transparente 441×720 que substitui o desenho vetorial; `null` usa o desenho do aplicativo. */
  camada: string | null;
  raridade: "bronze" | "prata" | "ouro" | "especial";
}

/** Mapa tipo → id do item equipado (no máximo UM por tipo). */
export type Equipados = Partial<Record<Slot, string>>;

export interface Camadas {
  atras: ItemVisual[];
  frente: ItemVisual[];
}

/**
 * Camadas do Gorila na ordem de desenho. Um item por tipo (se vierem dois do mesmo tipo, vale o primeiro); tipo desconhecido é ignorado.
 * A faixa real NÃO está aqui de propósito: o componente a desenha sempre depois de tudo.
 */
export function camadasDoGorila(itens: readonly ItemVisual[]): Camadas {
  const porTipo = new Map<Slot, ItemVisual>();
  for (const i of itens) if (SLOTS.includes(i.slot) && !porTipo.has(i.slot)) porTipo.set(i.slot, i);
  const escolhidos = [...porTipo.values()];
  return {
    atras: escolhidos.filter((i) => CODIGOS_ATRAS.has(i.codigo)),
    frente: escolhidos
      .filter((i) => !CODIGOS_ATRAS.has(i.codigo))
      .sort((a, b) => ORDEM_DA_FRENTE.indexOf(a.slot) - ORDEM_DA_FRENTE.indexOf(b.slot)),
  };
}

/** Os itens que o aluno tem E equipou, a partir do mapa tipo → id. Equipado que não consta na coleção é ignorado (nunca se veste o que não se tem). */
export function itensEquipados(
  equipados: Equipados,
  colecao: ReadonlyArray<ItemVisual & { obtido: boolean }>,
): ItemVisual[] {
  const resultado: ItemVisual[] = [];
  for (const slot of SLOTS) {
    const id = equipados[slot];
    const item = id ? colecao.find((c) => c.id === id && c.obtido && c.slot === slot) : undefined;
    if (item)
      resultado.push({
        id: item.id,
        codigo: item.codigo,
        slot: item.slot,
        camada: item.camada,
        raridade: item.raridade,
      });
  }
  return resultado;
}

/**
 * Efeito de tocar num item da coleção: se já está equipado, tira; senão veste (trocando o que estava no mesmo tipo).
 * Só vale para item que o aluno tem. Devolve um mapa novo (não altera o recebido).
 */
export function alternarEquipado(
  equipados: Equipados,
  item: Pick<ItemVisual, "id" | "slot"> & { obtido: boolean },
): Equipados {
  if (!item.obtido) return { ...equipados };
  const novo: Equipados = { ...equipados };
  if (novo[item.slot] === item.id) delete novo[item.slot];
  else novo[item.slot] = item.id;
  return novo;
}
