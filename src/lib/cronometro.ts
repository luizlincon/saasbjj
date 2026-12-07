// Cronômetro de Jiu-Jitsu: regras puras (sem relógio, sem DOM). A tela só chama `estadoEm` com o tempo decorrido.

export interface ConfigCronometro {
  /** Contagem antes da primeira luta (0 = sem preparo). */
  preparoSeg: number;
  /** Duração de cada luta/rodada. */
  rodadaSeg: number;
  /** Descanso entre rodadas (0 = sem descanso). Não há descanso depois da última. */
  descansoSeg: number;
  rodadas: number;
  /** Aviso sonoro quando faltar este tempo na luta (0 = desligado). */
  avisoFinalSeg: number;
}

export type TipoFase = "preparo" | "luta" | "descanso";

export interface Fase {
  tipo: TipoFase;
  /** Rodada a que a fase pertence (preparo = 1). */
  rodada: number;
  duracaoMs: number;
}

export const LIMITES = { preparoSeg: [0, 300], rodadaSeg: [5, 5999], descansoSeg: [0, 3599], rodadas: [1, 99], avisoFinalSeg: [0, 300] } as const;

export const CONFIG_PADRAO: ConfigCronometro = { preparoSeg: 10, rodadaSeg: 300, descansoSeg: 60, rodadas: 1, avisoFinalSeg: 10 };

export interface Preset {
  id: string;
  nome: string;
  detalhe: string;
  config: ConfigCronometro;
}

const p = (id: string, nome: string, rodadaMin: number, extra: Partial<ConfigCronometro> = {}): Preset => {
  const config = { ...CONFIG_PADRAO, rodadaSeg: rodadaMin * 60, ...extra };
  return { id, nome, detalhe: resumoDaConfig(config), config };
};

/** Tempos de luta por faixa (adulto, regra de competição) e treinos comuns. */
export const PRESETS: Preset[] = [
  p("branca", "Faixa branca", 5),
  p("azul", "Faixa azul", 6),
  p("roxa", "Faixa roxa", 7),
  p("marrom", "Faixa marrom", 8),
  p("preta", "Faixa preta", 10),
  p("kids", "Kids", 3),
  p("rolamento", "Rolamento 6 × 5 min", 5, { rodadas: 6, descansoSeg: 30, preparoSeg: 10 }),
  p("treino", "Treino 5 × 5 min", 5, { rodadas: 5, descansoSeg: 60, preparoSeg: 10 }),
];

const limitar = (v: unknown, [min, max]: readonly [number, number], padrao: number): number => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : padrao;
};

/** Valida uma configuração vinda de fora (localStorage, formulário): nunca confia no formato. */
export function lerConfig(bruto: unknown): ConfigCronometro {
  const o = (bruto && typeof bruto === "object" ? bruto : {}) as Record<string, unknown>;
  return {
    preparoSeg: limitar(o["preparoSeg"], LIMITES.preparoSeg, CONFIG_PADRAO.preparoSeg),
    rodadaSeg: limitar(o["rodadaSeg"], LIMITES.rodadaSeg, CONFIG_PADRAO.rodadaSeg),
    descansoSeg: limitar(o["descansoSeg"], LIMITES.descansoSeg, CONFIG_PADRAO.descansoSeg),
    rodadas: limitar(o["rodadas"], LIMITES.rodadas, CONFIG_PADRAO.rodadas),
    avisoFinalSeg: limitar(o["avisoFinalSeg"], LIMITES.avisoFinalSeg, CONFIG_PADRAO.avisoFinalSeg),
  };
}

/** Sequência completa: preparo (se houver), e para cada rodada a luta e, exceto na última, o descanso. */
export function fasesDe(c: ConfigCronometro): Fase[] {
  const fases: Fase[] = [];
  if (c.preparoSeg > 0) fases.push({ tipo: "preparo", rodada: 1, duracaoMs: c.preparoSeg * 1000 });
  for (let r = 1; r <= c.rodadas; r++) {
    fases.push({ tipo: "luta", rodada: r, duracaoMs: c.rodadaSeg * 1000 });
    if (r < c.rodadas && c.descansoSeg > 0) fases.push({ tipo: "descanso", rodada: r, duracaoMs: c.descansoSeg * 1000 });
  }
  return fases;
}

export const duracaoTotalMs = (c: ConfigCronometro): number => fasesDe(c).reduce((s, f) => s + f.duracaoMs, 0);

export interface EstadoCronometro {
  /** Índice da fase em `fasesDe`; igual ao número de fases quando terminou. */
  indice: number;
  fase: Fase | null;
  restanteMs: number;
  terminou: boolean;
  /** Tempo restante em segundos inteiros, arredondado para cima (o relógio mostra 0:01 até zerar). */
  restanteSeg: number;
}

/** Estado no instante `decorridoMs` desde o início (descontadas as pausas). */
export function estadoEm(c: ConfigCronometro, decorridoMs: number): EstadoCronometro {
  const fases = fasesDe(c);
  let resto = Math.max(0, decorridoMs);
  for (let i = 0; i < fases.length; i++) {
    const f = fases[i]!;
    if (resto < f.duracaoMs) {
      const restanteMs = f.duracaoMs - resto;
      return { indice: i, fase: f, restanteMs, terminou: false, restanteSeg: Math.ceil(restanteMs / 1000) };
    }
    resto -= f.duracaoMs;
  }
  return { indice: fases.length, fase: null, restanteMs: 0, terminou: true, restanteSeg: 0 };
}

export interface RoundsDoCronometro {
  total: number;
  /** Round em andamento (ou o próximo, no preparo e no descanso). 0 quando acabou. */
  atual: number;
  /** Rounds que ainda faltam lutar. Na luta conta o round em andamento; no descanso e no preparo, só os que vêm. */
  faltam: number;
  /** Rounds já terminados. */
  feitos: number;
}

/** Quantos rounds já foram, qual é o atual e quantos faltam, para o painel da tela cheia. */
export function roundsDoCronometro(c: ConfigCronometro, e: EstadoCronometro): RoundsDoCronometro {
  const total = c.rodadas;
  if (e.terminou || !e.fase) return { total, atual: 0, faltam: 0, feitos: total };
  const r = e.fase.rodada;
  if (e.fase.tipo === "luta") return { total, atual: r, faltam: total - r + 1, feitos: r - 1 };
  if (e.fase.tipo === "descanso") return { total, atual: r + 1, faltam: total - r, feitos: r };
  return { total, atual: 1, faltam: total, feitos: 0 };
}

/** "5:00", "0:07", "1:05:00" (acima de uma hora). */
export function formatarTempo(seg: number): string {
  const s = Math.max(0, Math.floor(seg));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
}

export function resumoDaConfig(c: ConfigCronometro): string {
  const luta = formatarTempo(c.rodadaSeg);
  if (c.rodadas === 1) return `1 luta de ${luta}`;
  return `${c.rodadas} × ${luta}${c.descansoSeg > 0 ? ` · descanso ${formatarTempo(c.descansoSeg)}` : ""}`;
}

export type SomEvento = "inicio" | "fim" | "aviso" | "tick" | "ultimos" | "minuto";

/** A contagem regressiva com bipe começa quando faltam este tanto de segundos (em qualquer fase). */
export const CONTAGEM_FINAL_SEG = 10;
/** Os últimos segundos têm bipe mais agudo. */
export const ULTIMOS_SEG = 3;
/** Bipe de "falta 1 minuto". */
export const MINUTO_SEG = 60;

/**
 * Qual som tocar ao passar do estado `antes` para `agora` (no máximo um). Troca de fase: luta começando = apito longo;
 * luta ou descanso acabando = apito de fim; fim total = apito de fim. Na mesma fase: um bipe quando o relógio chega a 1:00,
 * contagem regressiva bipando a cada segundo de 10 a 1 (os 3 últimos mais agudos) e, se `avisoFinalSeg` for maior que 10,
 * um aviso duplo na luta nesse tempo. Usa "cruzou o limite" (e não "é igual"), então um segundo pulado (aba em segundo plano)
 * não engole o bipe.
 */
export function somDaTransicao(c: ConfigCronometro, antes: EstadoCronometro | null, agora: EstadoCronometro): SomEvento | null {
  if (!antes) return agora.fase?.tipo === "luta" ? "inicio" : null;
  if (agora.indice !== antes.indice) {
    if (agora.terminou) return "fim";
    if (agora.fase?.tipo === "luta") return "inicio";
    if (antes.fase?.tipo === "luta") return "fim";
    return null;
  }
  if (agora.restanteSeg === antes.restanteSeg || agora.terminou) return null;
  if (agora.restanteSeg < 1) return null;
  if (agora.restanteSeg <= CONTAGEM_FINAL_SEG && agora.restanteSeg < antes.restanteSeg) return agora.restanteSeg <= ULTIMOS_SEG ? "ultimos" : "tick";
  const cruzou = (limite: number) => antes.restanteSeg > limite && agora.restanteSeg <= limite;
  if (cruzou(MINUTO_SEG)) return "minuto";
  if (agora.fase?.tipo === "luta" && c.avisoFinalSeg > CONTAGEM_FINAL_SEG && cruzou(c.avisoFinalSeg)) return "aviso";
  return null;
}

// ---------------------------------------------------------------- placar (regra de competição)

export interface PlacarAtleta {
  nome: string;
  pontos: number;
  vantagens: number;
  punicoes: number;
}

export type CampoPlacar = "pontos" | "vantagens" | "punicoes";

export const PLACAR_VAZIO = (nomeA = "Atleta A", nomeB = "Atleta B"): [PlacarAtleta, PlacarAtleta] => [
  { nome: nomeA, pontos: 0, vantagens: 0, punicoes: 0 },
  { nome: nomeB, pontos: 0, vantagens: 0, punicoes: 0 },
];

/** Soma (ou subtrai) no placar; nunca fica negativo. Devolve o mesmo objeto se nada mudou. */
export function ajustarPlacar(a: PlacarAtleta, campo: CampoPlacar, delta: number): PlacarAtleta {
  const novo = Math.max(0, Math.min(99, a[campo] + delta));
  return novo === a[campo] ? a : { ...a, [campo]: novo };
}

/** Quem está ganhando: pontos, depois vantagens, depois menos punições. `null` = empate. */
export function lider(a: PlacarAtleta, b: PlacarAtleta): 0 | 1 | null {
  if (a.pontos !== b.pontos) return a.pontos > b.pontos ? 0 : 1;
  if (a.vantagens !== b.vantagens) return a.vantagens > b.vantagens ? 0 : 1;
  if (a.punicoes !== b.punicoes) return a.punicoes < b.punicoes ? 0 : 1;
  return null;
}
