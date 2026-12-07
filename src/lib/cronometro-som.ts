// Sons do cronômetro gerados na hora (Web Audio): sem arquivos de áudio. Só roda no navegador, depois de um toque na tela.
// Timbre de ringue: SINO de metal (início, 1 minuto, aviso e fim) e ESTALO de madeira na contagem dos últimos segundos.
import type { SomEvento } from "@/lib/cronometro";

/** Parciais de um sino de metal (razão da fundamental, volume relativo, duração relativa). Os pares quase iguais criam o "tremido" do bronze. */
const PARCIAIS: Array<[number, number, number]> = [
  [0.5, 0.9, 1],
  [0.56, 0.7, 1],
  [0.563, 0.7, 0.95],
  [0.92, 0.55, 0.8],
  [1, 1, 0.9],
  [1.19, 0.75, 0.75],
  [1.71, 0.45, 0.55],
  [2, 0.55, 0.5],
  [2.74, 0.3, 0.35],
  [3, 0.22, 0.3],
  [4.07, 0.12, 0.2],
];
const SOMA_PARCIAIS = PARCIAIS.reduce((s, p) => s + p[1], 0);

/** Uma batida de sino em `t0`: ataque instantâneo e som que vai morrendo (as notas agudas somem antes das graves). */
function badalada(c: BaseAudioContext, saida: AudioNode, t0: number, fundamental: number, vol: number, duracao: number): void {
  for (const [razao, amp, vida] of PARCIAIS) {
    const osc = c.createOscillator();
    const ganho = c.createGain();
    osc.type = "sine";
    osc.frequency.value = fundamental * razao;
    const pico = (vol * amp) / SOMA_PARCIAIS;
    const fim = t0 + duracao * vida;
    ganho.gain.setValueAtTime(0.0001, t0);
    ganho.gain.exponentialRampToValueAtTime(pico, t0 + 0.004); // pancada seca
    ganho.gain.exponentialRampToValueAtTime(0.0001, fim);
    osc.connect(ganho).connect(saida);
    osc.start(t0);
    osc.stop(fim + 0.05);
  }
}

/** Estalo seco de madeira (a "matraca" que marca os últimos segundos no ringue): ruído curto filtrado + um toque grave. */
function estalo(c: BaseAudioContext, saida: AudioNode, t0: number, vol: number, agudo: boolean): void {
  const dur = 0.06;
  const buffer = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * dur)), c.sampleRate);
  const dados = buffer.getChannelData(0);
  for (let i = 0; i < dados.length; i++) dados[i] = (Math.random() * 2 - 1) * (1 - i / dados.length);
  const ruido = c.createBufferSource();
  ruido.buffer = buffer;
  const filtro = c.createBiquadFilter();
  filtro.type = "bandpass";
  filtro.frequency.value = agudo ? 2400 : 1500;
  filtro.Q.value = 1.2;
  const g = c.createGain();
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  ruido.connect(filtro).connect(g).connect(saida);
  ruido.start(t0);

  const toque = c.createOscillator();
  const gt = c.createGain();
  toque.type = "triangle";
  toque.frequency.setValueAtTime(agudo ? 520 : 380, t0);
  toque.frequency.exponentialRampToValueAtTime(160, t0 + 0.05);
  gt.gain.setValueAtTime(vol * 0.5, t0);
  gt.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.06);
  toque.connect(gt).connect(saida);
  toque.start(t0);
  toque.stop(t0 + 0.08);
}

/** Monta o som no contexto dado (o contexto real da página ou um offline, nos testes). */
export function montarSom(c: BaseAudioContext, saida: AudioNode, evento: SomEvento, t0: number): void {
  switch (evento) {
    case "inicio": // luta começando: uma badalada longa
      badalada(c, saida, t0, 800, 1.4, 3);
      break;
    case "fim": // acabou: três badaladas seguidas
      badalada(c, saida, t0, 800, 1.4, 1.6);
      badalada(c, saida, t0 + 0.5, 800, 1.4, 1.6);
      badalada(c, saida, t0 + 1, 800, 1.4, 2.6);
      break;
    case "minuto": // falta 1 minuto: uma badalada mais suave e mais grave
      badalada(c, saida, t0, 640, 0.9, 1.6);
      break;
    case "aviso": // aviso configurável: duas badaladas suaves
      badalada(c, saida, t0, 640, 0.8, 1.1);
      badalada(c, saida, t0 + 0.4, 640, 0.8, 1.3);
      break;
    case "ultimos": // 3, 2, 1: estalo mais forte e agudo
      estalo(c, saida, t0, 0.9, true);
      break;
    default: // contagem de 10 a 4
      estalo(c, saida, t0, 0.6, false);
  }
}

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
  montarSom(c, c.destination, evento, c.currentTime);
}