/**
 * Sons do FlowFight Quest (Fase 10). Regras puras: o player (`components/quest/som.ts`) só executa as "receitas" daqui no navegador, com a
 * Web Audio API (nada de arquivos de áudio). Os sons são OPCIONAIS: vêm desligados, a escolha vale só para o aparelho (não é um parâmetro
 * da administração) e só tocam depois de um toque da pessoa na página.
 */

export const EVENTOS_DE_SOM = [
  "gas",
  "desafio",
  "medalha",
  "bau_abrindo",
  "bau_revelado",
  "grau",
  "equipar",
  "nivel",
  "checkin",
  "teste",
] as const;
export type EventoDeSom = (typeof EVENTOS_DE_SOM)[number];

export type VolumeDoSom = 1 | 2 | 3;
export const VOLUMES_DO_SOM: readonly VolumeDoSom[] = [1, 2, 3];
export const ROTULO_DO_VOLUME: Record<VolumeDoSom, string> = { 1: "Baixo", 2: "Médio", 3: "Alto" };

export interface ConfigDoSom {
  ligado: boolean;
  volume: VolumeDoSom;
}

/** Desligado por padrão, em volume médio. */
export const PADRAO_DO_SOM: Readonly<ConfigDoSom> = { ligado: false, volume: 2 };

/** Onde a escolha fica guardada (só neste aparelho). */
export const CHAVE_DO_SOM = "checkmat-quest:som";

/** Ganho máximo de cada volume: baixo de propósito, para nunca assustar (um som de celular perto do ouvido, ou na academia silenciosa). */
export const GANHO_DO_VOLUME: Record<VolumeDoSom, number> = { 1: 0.06, 2: 0.12, 3: 0.22 };

/** Lê o que está guardado. Texto ausente, quebrado ou fora do esperado volta ao padrão (desligado): nunca liga o som por engano. */
export function lerConfigDoSom(texto: string | null | undefined): ConfigDoSom {
  if (!texto) return { ...PADRAO_DO_SOM };
  try {
    const bruto = JSON.parse(texto) as Record<string, unknown> | null;
    const volume = bruto?.["volume"];
    return {
      ligado: bruto?.["ligado"] === true,
      volume: volume === 1 || volume === 2 || volume === 3 ? volume : PADRAO_DO_SOM.volume,
    };
  } catch {
    return { ...PADRAO_DO_SOM };
  }
}

export function serializarConfigDoSom(c: ConfigDoSom): string {
  return JSON.stringify({
    ligado: c.ligado === true,
    volume: VOLUMES_DO_SOM.includes(c.volume) ? c.volume : PADRAO_DO_SOM.volume,
  });
}

export type TipoDeOnda = "sine" | "triangle" | "square";

/** Uma nota: frequência em Hz, quando começa e quanto dura (segundos), a forma da onda e o ganho relativo (0 a 1) dentro do volume escolhido. */
export interface Nota {
  freq: number;
  inicio: number;
  duracao: number;
  tipo: TipoDeOnda;
  ganho: number;
}

const n = (
  freq: number,
  inicio: number,
  duracao: number,
  tipo: TipoDeOnda = "sine",
  ganho = 1,
): Nota => ({ freq, inicio, duracao, tipo, ganho });

/** O som de cada acontecimento: sinais curtos e agradáveis (nada de música), todos com menos de 1,6 s. */
export const RECEITAS: Record<EventoDeSom, readonly Nota[]> = {
  /** +GÁS: dois tons subindo. */
  gas: [n(1047, 0, 0.1), n(1319, 0.08, 0.14)],
  /** Desafio aprovado: arpejo de dó maior. */
  desafio: [
    n(523, 0, 0.14, "triangle"),
    n(659, 0.1, 0.14, "triangle"),
    n(784, 0.2, 0.22, "triangle"),
  ],
  /** Medalha nova: pequena fanfarra. */
  medalha: [
    n(784, 0, 0.16, "triangle"),
    n(1047, 0.12, 0.16, "triangle"),
    n(1319, 0.24, 0.16, "triangle"),
    n(1568, 0.36, 0.4, "triangle"),
    n(1047, 0.36, 0.4, "sine", 0.5),
  ],
  /** Baú balançando: batidas graves alternadas, durante os ~1,2 s da animação. */
  bau_abrindo: Array.from({ length: 10 }, (_, i) =>
    n(i % 2 === 0 ? 180 : 220, i * 0.12, 0.08, "square", 0.45),
  ),
  /** Baú revelado: brilho subindo. */
  bau_revelado: [
    n(880, 0, 0.12),
    n(1319, 0.1, 0.12),
    n(1760, 0.2, 0.14),
    n(2637, 0.3, 0.3, "sine", 0.6),
  ],
  /** Grau ou faixa novos: escada subindo e acorde final. */
  grau: [
    n(523, 0, 0.14, "triangle"),
    n(659, 0.12, 0.14, "triangle"),
    n(784, 0.24, 0.14, "triangle"),
    n(1047, 0.36, 0.5, "triangle"),
    n(1319, 0.36, 0.5, "sine", 0.6),
    n(1568, 0.36, 0.5, "sine", 0.45),
  ],
  /** Subiu de nível: escada rápida com brilho no final. */
  nivel: [
    n(440, 0, 0.1, "triangle"),
    n(554, 0.08, 0.1, "triangle"),
    n(659, 0.16, 0.1, "triangle"),
    n(880, 0.24, 0.1, "triangle"),
    n(1319, 0.34, 0.45, "sine", 0.7),
  ],
  /** Presença confirmada: duas batidas curtas e firmes. */
  checkin: [n(587, 0, 0.09, "triangle"), n(880, 0.1, 0.16, "triangle")],
  /** Equipar item: um clique suave. */
  equipar: [n(660, 0, 0.06, "triangle", 0.6), n(880, 0.05, 0.08, "triangle", 0.6)],
  /** Botão "Testar som". */
  teste: [
    n(784, 0, 0.14, "triangle"),
    n(988, 0.15, 0.14, "triangle"),
    n(1175, 0.3, 0.26, "triangle"),
  ],
};

/** Quanto tempo a receita toca, do começo da primeira nota ao fim da última. */
export function duracaoDaReceita(receita: readonly Nota[]): number {
  return receita.reduce((fim, nota) => Math.max(fim, nota.inicio + nota.duracao), 0);
}
