import { useSyncExternalStore } from "react";
import {
  CHAVE_DO_SOM,
  GANHO_DO_VOLUME,
  lerConfigDoSom,
  PADRAO_DO_SOM,
  RECEITAS,
  serializarConfigDoSom,
  type ConfigDoSom,
  type EventoDeSom,
} from "@/lib/quest-som";

/**
 * Player dos sons do FlowFight Quest (Fase 10). Roda só no navegador, com a Web Audio API e as "receitas" de `lib/quest-som.ts` (sem arquivos de
 * áudio). Regras: o som é OPCIONAL (desligado por padrão e guardado só neste aparelho); nunca toca com a aba escondida; só toca com o áudio já
 * liberado por um toque da pessoa (política dos navegadores), e quando o áudio ainda está bloqueado o som simplesmente não toca (nunca fica
 * guardado para tocar tudo de uma vez depois). Qualquer falha do navegador (sem Web Audio, modo privado) é engolida: o jogo segue mudo.
 */

type NavegadorComAudio = typeof globalThis & {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
};

function lerDoArmazenamento(): ConfigDoSom {
  if (typeof window === "undefined") return { ...PADRAO_DO_SOM };
  try {
    return lerConfigDoSom(window.localStorage.getItem(CHAVE_DO_SOM));
  } catch {
    return { ...PADRAO_DO_SOM };
  }
}

let config: ConfigDoSom = lerDoArmazenamento();
const ouvintes = new Set<() => void>();
let contexto: AudioContext | null = null;

const avisar = () => ouvintes.forEach((f) => f());

/** A escolha atual de som (útil fora de componentes e nos testes). */
export function configDoSomAtual(): ConfigDoSom {
  return config;
}

function fecharAudio() {
  const c = contexto;
  contexto = null;
  if (c) void c.close().catch(() => undefined);
}

/** Muda a escolha (liga/desliga e volume), guarda neste aparelho e avisa a tela. Desligar libera o áudio do navegador. */
export function definirConfigDoSom(parcial: Partial<ConfigDoSom>): void {
  config = { ...config, ...parcial };
  try {
    window.localStorage.setItem(CHAVE_DO_SOM, serializarConfigDoSom(config));
  } catch {
    /* sem armazenamento: vale só até recarregar a página */
  }
  if (!config.ligado) fecharAudio();
  avisar();
}

function obterContexto(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    const g = globalThis as NavegadorComAudio;
    const Construtor = g.AudioContext ?? g.webkitAudioContext;
    if (!Construtor) return null;
    contexto ??= new Construtor();
    return contexto;
  } catch {
    return null;
  }
}

/** Libera o áudio do navegador. Chamar dentro de um toque da pessoa (o controle de som e o primeiro toque na página fazem isso). */
export function prepararSom(): void {
  if (!config.ligado) return;
  const c = obterContexto();
  if (c && c.state === "suspended") void c.resume().catch(() => undefined);
}

/** Toca o som de um acontecimento, se a pessoa ligou o som. Nunca lança erro e nunca toca "atrasado". */
export function tocarSom(evento: EventoDeSom): void {
  if (!config.ligado) return;
  if (typeof document !== "undefined" && document.hidden) return;
  const c = obterContexto();
  if (!c) return;
  try {
    if (c.state !== "running") {
      void c.resume().catch(() => undefined);
      return; // áudio ainda bloqueado: este som se perde, em vez de tocar tudo junto quando liberar
    }
    const agora = c.currentTime;
    const base = GANHO_DO_VOLUME[config.volume];
    for (const nota of RECEITAS[evento]) {
      const osc = c.createOscillator();
      const ganho = c.createGain();
      const inicio = agora + nota.inicio;
      osc.type = nota.tipo;
      osc.frequency.value = nota.freq;
      ganho.gain.setValueAtTime(0.0001, inicio);
      ganho.gain.exponentialRampToValueAtTime(Math.max(0.0002, base * nota.ganho), inicio + 0.012);
      ganho.gain.exponentialRampToValueAtTime(0.0001, inicio + nota.duracao);
      osc.connect(ganho);
      ganho.connect(c.destination);
      osc.start(inicio);
      osc.stop(inicio + nota.duracao + 0.03);
      osc.onended = () => {
        osc.disconnect();
        ganho.disconnect();
      };
    }
  } catch {
    /* som é enfeite: se algo falhar, o jogo segue mudo */
  }
}

/** A escolha de som como estado de React (re-renderiza quando ela muda). No servidor vale o padrão: desligado. */
export function useConfigDoSom(): ConfigDoSom {
  return useSyncExternalStore(
    (f) => {
      ouvintes.add(f);
      return () => ouvintes.delete(f);
    },
    () => config,
    () => PADRAO_DO_SOM,
  );
}
