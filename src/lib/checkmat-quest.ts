/**
 * FlowFight Quest (gamificação). Funções puras: o servidor (`checkmat-quest.server.ts`) entrega os dados reais do
 * aluno (presenças, faixa, grau) e aqui só se faz a conta. Datas são `YYYY-MM-DD` (calendário de Brasília, ver `brt.ts`).
 *
 * Fase 1: o saldo de GÁS é DERIVADO das presenças já registradas (10 por presença). Na Fase 2 ele passa a vir de um
 * extrato próprio, com preenchimento retroativo a partir destas mesmas presenças, e esta conta vira só a conferência.
 */
import { segundaDaSemana } from "@/lib/ranking";

/** Cada presença confirmada vale isto (a Fase 2 deixa configurável). */
export const GAS_POR_PRESENCA = 10;
/** GÁS para subir de nível: o nível N exige `GAS_POR_NIVEL * N * (N - 1) / 2`, então cada nível pede um pouco mais que o anterior. */
export const GAS_POR_NIVEL = 50;

const DIA_MS = 86_400_000;
const ehData = (iso: string) => /^\d{4}-\d{2}-\d{2}$/.test(iso) && !Number.isNaN(Date.parse(`${iso}T00:00:00Z`));

export type PerfilQuest = "kids" | "adulto" | "responsavel" | "professor" | "administrador";

/** Idade a partir da qual o jogo adulto vale (a mesma do ranking e das faixas: até 15 anos é infantil). */
export const IDADE_ADULTO_QUEST = 16;

/** Perfil de experiência. O papel de equipe vence; depois, quem só acompanha dependentes é responsável; senão pela idade. */
export function perfilDoQuest(entrada: {
  papeis: readonly string[];
  idade: number | null;
  temAlunoProprio: boolean;
  temDependentes: boolean;
}): PerfilQuest {
  if (entrada.papeis.includes("admin") || entrada.papeis.includes("admin_master")) return "administrador";
  if (entrada.papeis.includes("teacher")) return "professor";
  if (!entrada.temAlunoProprio && entrada.temDependentes) return "responsavel";
  return entrada.idade !== null && entrada.idade >= IDADE_ADULTO_QUEST ? "adulto" : "kids";
}

/** Dias de presença: a Fase 1 conta uma presença por registro (duas aulas no mesmo dia são duas). */
export function gasDasPresencas(quantidade: number, gasPorPresenca: number = GAS_POR_PRESENCA): number {
  return Math.max(0, Math.floor(quantidade)) * gasPorPresenca;
}

export interface NivelDoJogador {
  nivel: number;
  /** GÁS acumulado dentro do nível atual. */
  noNivel: number;
  /** GÁS que o nível atual pede para ser concluído. */
  paraProximo: number;
  /** 0 a 1. */
  progresso: number;
}

const gasParaChegarAoNivel = (n: number) => (GAS_POR_NIVEL * n * (n - 1)) / 2;

/** Nível 1 com 0 GÁS; 2 com 50; 3 com 150; 4 com 300... */
export function nivelDeGas(gas: number): NivelDoJogador {
  const total = Math.max(0, Math.floor(gas));
  let nivel = 1;
  while (gasParaChegarAoNivel(nivel + 1) <= total) nivel += 1;
  const base = gasParaChegarAoNivel(nivel);
  const paraProximo = gasParaChegarAoNivel(nivel + 1) - base;
  const noNivel = total - base;
  return { nivel, noNivel, paraProximo, progresso: paraProximo === 0 ? 0 : noNivel / paraProximo };
}

/**
 * Sequência de treinos: semanas (segunda a domingo) seguidas com pelo menos uma presença, contadas até a semana de `hoje`.
 * A semana corrente ainda aberta não quebra a sequência: se o aluno ainda não treinou nela, conta a partir da semana passada.
 */
export function sequenciaDeSemanas(datas: readonly string[], hoje: string): number {
  if (!ehData(hoje)) return 0;
  const semanas = new Set(datas.filter(ehData).map(segundaDaSemana));
  const estaSemana = segundaDaSemana(hoje);
  const passo = (iso: string, semanasAtras: number) => new Date(Date.parse(`${iso}T00:00:00Z`) - semanasAtras * 7 * DIA_MS).toISOString().slice(0, 10);
  let atras = semanas.has(estaSemana) ? 0 : 1;
  let total = 0;
  while (semanas.has(passo(estaSemana, atras))) {
    total += 1;
    atras += 1;
  }
  return total;
}

/** Presenças de um mês (`YYYY-MM`). */
export function presencasDoMes(datas: readonly string[], mes: string): number {
  return datas.filter((d) => ehData(d) && d.startsWith(mes)).length;
}

/** Origens possíveis de um lançamento no extrato de GÁS (a Fase 2 só usa presença e estorno). */
export type OrigemGas = "presenca" | "estorno" | "desafio" | "medalha" | "bau" | "ajuste";

const ROTULO_ORIGEM: Record<OrigemGas, string> = {
  presenca: "Presença",
  estorno: "Estorno",
  desafio: "Desafio",
  medalha: "Medalha",
  bau: "Baú",
  ajuste: "Ajuste",
};

export const rotuloOrigem = (o: string): string => ROTULO_ORIGEM[o as OrigemGas] ?? "Lançamento";

/** Erro de "tabela não existe" (migration ainda não aplicada): PostgREST (PGRST205/PGRST202) ou Postgres (42P01). */
export function tabelaAusente(erro: unknown): boolean {
  const codigo = (erro as { code?: unknown } | null)?.code;
  return codigo === "PGRST205" || codigo === "PGRST202" || codigo === "42P01";
}

/** Quanto GÁS entrou desde a última vez que o aluno viu a tela (`visto` nulo = primeira visita: não comemora). */
export function gasNovo(atual: number, visto: number | null): number {
  return visto === null ? 0 : Math.max(0, atual - visto);
}

/** Seções da tela principal que ainda não existem (cada uma entra na fase indicada). */
export const SECOES_FUTURAS = [
  { id: "missoes", titulo: "Missões", fase: 3 },
  { id: "conquistas", titulo: "Conquistas", fase: 5 },
  { id: "recompensas", titulo: "Recompensas", fase: 6 },
] as const;
