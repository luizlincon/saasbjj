/**
 * Motor de eventos do FlowFight Quest (regras puras, sem React nem WebGL).
 *
 * O motor SÓ REAGE: quem emite é o código que acabou de receber a confirmação REAL do servidor (GÁS no saldo, medalha `nova`, faixa/grau
 * novos, desafio aprovado...). Nenhuma animação concede nada: não há função aqui que grave, credite ou aprove.
 * Cada evento vira um "perfil de efeito" (quantas partículas, cores, flash, aura, som, reação do gorila) já ajustado à potência do aparelho.
 */
import type { EventoDeSom } from "./quest-som";

export const EVENTOS_DO_JOGO = [
  "GAS_RECEIVED",
  "MISSION_COMPLETED",
  "ACHIEVEMENT_UNLOCKED",
  "MEDAL_UNLOCKED",
  "LEVEL_UP",
  "CHECKIN_CONFIRMED",
  "STREAK_MILESTONE",
  "GRADUATION_UNLOCKED",
] as const;
export type EventoDoJogo = (typeof EVENTOS_DO_JOGO)[number];

export interface DetalheDoEvento {
  /** Ex.: GÁS recebido, nível novo. Só para mostrar; nunca é lido de volta para dar recompensa. */
  quantidade?: number;
  /** Cor extra (ex.: a da faixa nova) misturada à paleta dourada. */
  cor?: string;
  /** Evita repetir o mesmo acontecimento (ex.: `medalha:<id>`). */
  chave?: string;
}

export type Potencia = "minima" | "leve" | "total";
export type ReacaoDoMascote = "comemorar" | "pular" | "orgulhoso" | "vitoria";

export interface PerfilDeEfeito {
  particulas: number;
  cores: string[];
  confete: boolean;
  /** 0 a 1: força do clarão de tela. */
  flash: number;
  aura: boolean;
  ondaDeChoque: boolean;
  som: EventoDeSom | null;
  reacao: ReacaoDoMascote | null;
  duracaoMs: number;
}

const DOURADO = ["#B99A5B", "#D8C08E", "#F3E3B5", "#EAB308"];

interface Base {
  particulas: number;
  confete: boolean;
  flash: number;
  aura: boolean;
  ondaDeChoque: boolean;
  som: EventoDeSom | null;
  reacao: ReacaoDoMascote | null;
  duracaoMs: number;
}

/** Cada acontecimento tem a sua intensidade: GÁS é um aceno; graduação e nível são a festa grande. Nada é agressivo (flash máx. 0,35). */
const BASE: Record<EventoDoJogo, Base> = {
  GAS_RECEIVED: { particulas: 36, confete: false, flash: 0.08, aura: false, ondaDeChoque: false, som: "gas", reacao: "comemorar", duracaoMs: 1600 },
  CHECKIN_CONFIRMED: { particulas: 30, confete: false, flash: 0.06, aura: false, ondaDeChoque: true, som: "checkin", reacao: "orgulhoso", duracaoMs: 1500 },
  MISSION_COMPLETED: { particulas: 60, confete: true, flash: 0.14, aura: false, ondaDeChoque: false, som: "desafio", reacao: "pular", duracaoMs: 2000 },
  ACHIEVEMENT_UNLOCKED: { particulas: 80, confete: true, flash: 0.2, aura: true, ondaDeChoque: true, som: "medalha", reacao: "vitoria", duracaoMs: 2400 },
  MEDAL_UNLOCKED: { particulas: 90, confete: true, flash: 0.22, aura: true, ondaDeChoque: true, som: "medalha", reacao: "vitoria", duracaoMs: 2600 },
  LEVEL_UP: { particulas: 110, confete: false, flash: 0.3, aura: true, ondaDeChoque: true, som: "nivel", reacao: "vitoria", duracaoMs: 2800 },
  STREAK_MILESTONE: { particulas: 70, confete: false, flash: 0.16, aura: true, ondaDeChoque: false, som: "desafio", reacao: "orgulhoso", duracaoMs: 2200 },
  GRADUATION_UNLOCKED: { particulas: 140, confete: true, flash: 0.35, aura: true, ondaDeChoque: true, som: "grau", reacao: "vitoria", duracaoMs: 3200 },
};

const ESCALA: Record<Potencia, { particulas: number; flash: number; extras: boolean }> = {
  total: { particulas: 1, flash: 1, extras: true },
  leve: { particulas: 0.45, flash: 0.6, extras: false },
  // Movimento reduzido: sem partículas, clarão, onda nem balanço. Ficam o som (se ligado) e a tela de comemoração de sempre.
  minima: { particulas: 0, flash: 0, extras: false },
};

export function perfilDoEvento(evento: EventoDoJogo, potencia: Potencia, detalhe: DetalheDoEvento = {}): PerfilDeEfeito {
  const b = BASE[evento];
  const e = ESCALA[potencia];
  return {
    particulas: Math.round(b.particulas * e.particulas),
    cores: detalhe.cor ? [detalhe.cor, ...DOURADO] : DOURADO,
    confete: b.confete && e.extras,
    flash: Math.round(b.flash * e.flash * 100) / 100,
    aura: b.aura && e.extras,
    ondaDeChoque: b.ondaDeChoque && e.extras,
    som: b.som,
    reacao: potencia === "minima" ? null : b.reacao,
    duracaoMs: b.duracaoMs,
  };
}

/** Decide quanto efeito o aparelho aguenta. Prioridade absoluta: celular fraco nunca perde FPS. */
export function potenciaDoAparelho(a: { reduzirMovimento: boolean; nucleos?: number | undefined; memoriaGb?: number | undefined; economiaDeDados?: boolean | undefined; semWebGL?: boolean | undefined }): Potencia {
  if (a.reduzirMovimento) return "minima";
  if (a.semWebGL || a.economiaDeDados) return "leve";
  if ((a.nucleos !== undefined && a.nucleos <= 4) || (a.memoriaGb !== undefined && a.memoriaGb <= 4)) return "leve";
  return "total";
}

export type OuvinteDoJogo = (evento: EventoDoJogo, detalhe: DetalheDoEvento) => void;

/** Janela em que o mesmo acontecimento (mesma `chave`) não dispara de novo: a atualização automática da tela nunca repete a festa. */
export const JANELA_DE_REPETICAO_MS = 10_000;
/** Quanto tempo um evento emitido antes de alguém escutar fica guardado (os filhos montam antes do pai). */
export const VALIDADE_DA_FILA_MS = 1_500;

export function criarBarramento(agora: () => number = () => Date.now()) {
  const ouvintes = new Set<OuvinteDoJogo>();
  const recentes = new Map<string, number>();
  let fila: { evento: EventoDoJogo; detalhe: DetalheDoEvento; em: number }[] = [];

  return {
    emitir(evento: EventoDoJogo, detalhe: DetalheDoEvento = {}): boolean {
      const t = agora();
      if (detalhe.chave) {
        const k = `${evento}:${detalhe.chave}`;
        const visto = recentes.get(k);
        if (visto !== undefined && t - visto < JANELA_DE_REPETICAO_MS) return false;
        recentes.set(k, t);
      }
      if (ouvintes.size === 0) {
        fila.push({ evento, detalhe, em: t });
        return true;
      }
      for (const o of [...ouvintes]) o(evento, detalhe);
      return true;
    },
    ouvir(o: OuvinteDoJogo): () => void {
      ouvintes.add(o);
      const t = agora();
      const pendentes = fila.filter((f) => t - f.em <= VALIDADE_DA_FILA_MS);
      fila = [];
      for (const p of pendentes) o(p.evento, p.detalhe);
      return () => {
        ouvintes.delete(o);
      };
    },
  };
}

/** Barramento único do jogo no navegador. */
export const barramentoDoJogo = criarBarramento();
