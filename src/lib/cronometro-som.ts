// Sons do cronômetro gerados na hora (Web Audio): sem arquivos de áudio. Só roda no navegador, depois de um toque na tela.
import type { SomEvento } from "@/lib/cronometro";

type Nota = { freq: number; ini: number; dur: number; vol: number };

const RECEITAS: Record<SomEvento, Nota[]> = {
  tick: [{ freq: 880, ini: 0, dur: 0.12, vol: 0.3 }],
  aviso: [{ freq: 740, ini: 0, dur: 0.18, vol: 0.35 }, { freq: 740, ini: 0.25, dur: 0.18, vol: 0.35 }],
  inicio: [{ freq: 660, ini: 0, dur: 0.9, vol: 0.4 }],
  fim: [
    { freq: 520, ini: 0, dur: 0.5, vol: 0.4 },
    { freq: 520, ini: 0.65, dur: 0.5, vol: 0.4 },
    { freq: 520, ini: 1.3, dur: 0.9, vol: 0.4 },
  ],
};

let ctx: AudioContext | null = null;

function contexto(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  ctx ??= new Ctor();
  return ctx;
}

/** Libera o áudio (os navegadores só deixam depois de um toque). Chame no clique de Iniciar. */
export function liberarSom(): Promise<void> {
  const c = contexto();
  if (c && c.state === "suspended") return c.resume().catch(() => {});
  return Promise.resolve();
}

/** Toca o som; se o áudio ainda está bloqueado, o som se perde (nunca acumula para tocar atrasado). */
export function tocarSom(evento: SomEvento): void {
  const c = contexto();
  if (!c || c.state !== "running") return;
  const t0 = c.currentTime;
  for (const n of RECEITAS[evento]) {
    const osc = c.createOscillator();
    const ganho = c.createGain();
    osc.type = "square";
    osc.frequency.value = n.freq;
    ganho.gain.setValueAtTime(0.0001, t0 + n.ini);
    ganho.gain.exponentialRampToValueAtTime(n.vol, t0 + n.ini + 0.02);
    ganho.gain.exponentialRampToValueAtTime(0.0001, t0 + n.ini + n.dur);
    osc.connect(ganho).connect(c.destination);
    osc.start(t0 + n.ini);
    osc.stop(t0 + n.ini + n.dur + 0.05);
  }
}
