/**
 * Medalhas do Checkmat Quest (Fase 5). Funções puras: o servidor (`quest-medalhas.server.ts`) entrega os números reais do aluno
 * (presenças, desafios aprovados, graduações) e aqui só se decide quem merece o quê. Datas são `YYYY-MM-DD` (calendário de Brasília).
 *
 * Medalha é RECONHECIMENTO: o GÁS de recompensa vem zerado por padrão (a recompensa de verdade são os baús, Fase 6) e nada daqui
 * mexe em faixa, grau ou graduação.
 */
import { segundaDaSemana } from "@/lib/ranking";

export const TIPOS_CRITERIO = [
  "presencas_total",
  "sequencia_semanas",
  "desafios_aprovados",
  "presencas_no_mes",
  "graduacoes",
  "manual",
] as const;
export type TipoCriterio = (typeof TIPOS_CRITERIO)[number];

export const RARIDADES = ["bronze", "prata", "ouro", "especial"] as const;
export type Raridade = (typeof RARIDADES)[number];

export const PERFIS_DE_MEDALHA = ["todos", "kids", "adulto"] as const;
export type PerfilDeMedalha = (typeof PERFIS_DE_MEDALHA)[number];

/** Ícones disponíveis para o emblema (o componente mapeia cada nome para um desenho). */
export const ICONES_DE_MEDALHA = [
  "medal",
  "trophy",
  "shield",
  "flame",
  "target",
  "star",
  "award",
  "swords",
  "calendar-check",
  "crown",
] as const;
export type IconeDeMedalha = (typeof ICONES_DE_MEDALHA)[number];

export const ROTULO_CRITERIO: Record<TipoCriterio, string> = {
  presencas_total: "Total de presenças",
  sequencia_semanas: "Semanas seguidas de treino",
  desafios_aprovados: "Desafios aprovados",
  presencas_no_mes: "Presenças em um mesmo mês",
  graduacoes: "Graus ou faixas recebidos",
  manual: "Concedida pela equipe",
};

export interface MedalhaDef {
  id: string;
  codigo: string;
  nome: string;
  descricao: string;
  icone: string;
  /** URL (https) ou caminho (/...) de uma arte própria; sem ela o emblema padrão é desenhado. */
  imagem: string | null;
  raridade: Raridade;
  criterio_tipo: TipoCriterio;
  criterio_valor: number;
  perfil: PerfilDeMedalha;
  gas_recompensa: number;
  ativa: boolean;
  ordem: number;
}

/** Os números reais do aluno que os critérios consultam. */
export interface EstatisticasDoAluno {
  presencasTotal: number;
  /** Maior sequência de semanas seguidas já alcançada (conquista é permanente: não se perde quando a sequência quebra). */
  maiorSequenciaSemanas: number;
  desafiosAprovados: number;
  /** Maior número de presenças em um mesmo mês. */
  melhorMes: number;
  /** Graus ou faixas já recebidos (registros em `graduations`). */
  graduacoes: number;
}

const DIA_MS = 86_400_000;
const ehData = (iso: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(iso) && !Number.isNaN(Date.parse(`${iso}T00:00:00Z`));

/** Maior número de presenças em um mesmo mês civil. */
export function melhorMesDePresencas(datas: readonly string[]): number {
  const porMes = new Map<string, number>();
  for (const d of datas) {
    if (!ehData(d)) continue;
    const mes = d.slice(0, 7);
    porMes.set(mes, (porMes.get(mes) ?? 0) + 1);
  }
  return Math.max(0, ...porMes.values());
}

/** Maior sequência de semanas (segunda a domingo) seguidas com pelo menos uma presença, em qualquer época. */
export function maiorSequenciaDeSemanas(datas: readonly string[]): number {
  const semanas = [...new Set(datas.filter(ehData).map(segundaDaSemana))].sort();
  let melhor = 0;
  let atual = 0;
  let anterior: number | null = null;
  for (const s of semanas) {
    const dia = Date.parse(`${s}T00:00:00Z`) / DIA_MS;
    atual = anterior !== null && dia - anterior === 7 ? atual + 1 : 1;
    melhor = Math.max(melhor, atual);
    anterior = dia;
  }
  return melhor;
}

/** Valor do aluno para o critério da medalha; `null` nas medalhas só manuais (não há contagem). */
export function valorDoCriterio(tipo: TipoCriterio, e: EstatisticasDoAluno): number | null {
  switch (tipo) {
    case "presencas_total":
      return e.presencasTotal;
    case "sequencia_semanas":
      return e.maiorSequenciaSemanas;
    case "desafios_aprovados":
      return e.desafiosAprovados;
    case "presencas_no_mes":
      return e.melhorMes;
    case "graduacoes":
      return e.graduacoes;
    case "manual":
      return null;
  }
}

/** O critério em palavras, para a tela do aluno e da administração. */
export function textoDoCriterio(tipo: TipoCriterio, valor: number): string {
  const n = Math.max(1, Math.floor(valor));
  switch (tipo) {
    case "presencas_total":
      return n === 1 ? "Registrar a 1ª presença" : `Chegar a ${n} presenças`;
    case "sequencia_semanas":
      return `Treinar ${n} ${n === 1 ? "semana seguida" : "semanas seguidas"}`;
    case "desafios_aprovados":
      return `Ter ${n} ${n === 1 ? "desafio aprovado" : "desafios aprovados"}`;
    case "presencas_no_mes":
      return `Fazer ${n} presenças em um mesmo mês`;
    case "graduacoes":
      return n === 1
        ? "Receber um grau ou faixa confirmado pelo professor"
        : `Receber ${n} graus ou faixas confirmados pelo professor`;
    case "manual":
      return "Concedida pela equipe da Progressive";
  }
}

export interface ProgressoDaMedalha {
  /** `null` nas medalhas manuais. */
  atual: number | null;
  alvo: number;
  /** 0..100; 100 só quando o critério foi cumprido. */
  percentual: number;
  cumprida: boolean;
}

export function progressoDaMedalha(
  def: Pick<MedalhaDef, "criterio_tipo" | "criterio_valor">,
  e: EstatisticasDoAluno,
): ProgressoDaMedalha {
  const alvo = Math.max(1, Math.floor(def.criterio_valor));
  const atual = valorDoCriterio(def.criterio_tipo, e);
  if (atual === null) return { atual: null, alvo, percentual: 0, cumprida: false };
  const cumprida = atual >= alvo;
  return {
    atual: Math.min(atual, alvo),
    alvo,
    percentual: cumprida ? 100 : Math.min(99, Math.floor((Math.max(0, atual) / alvo) * 100)),
    cumprida,
  };
}

/** A medalha vale para esse aluno (Kids/Adulto)? */
export function medalhaValeParaPerfil(
  def: Pick<MedalhaDef, "perfil">,
  tipo: "kids" | "adulto",
): boolean {
  return def.perfil === "todos" || def.perfil === tipo;
}

/**
 * Medalhas que o aluno acaba de merecer: ativas, do perfil dele, de critério automático, ainda não conquistadas e com o critério cumprido.
 * Medalhas manuais nunca saem daqui: só a equipe concede.
 */
export function medalhasParaConceder(
  defs: readonly MedalhaDef[],
  e: EstatisticasDoAluno,
  jaConquistadas: ReadonlySet<string>,
  tipo: "kids" | "adulto",
): MedalhaDef[] {
  return defs.filter(
    (d) =>
      d.ativa &&
      d.criterio_tipo !== "manual" &&
      !jaConquistadas.has(d.id) &&
      medalhaValeParaPerfil(d, tipo) &&
      progressoDaMedalha(d, e).cumprida,
  );
}

/** Imagem só se for https ou caminho do próprio site (nunca `javascript:` nem `data:`). */
export function imagemSegura(imagem: string | null | undefined): string | null {
  if (!imagem) return null;
  const s = imagem.trim();
  return /^https:\/\/[^\s"'<>]+$/.test(s) || /^\/[^\s"'<>/][^\s"'<>]*$/.test(s) ? s : null;
}

/** Nome da raridade, para as telas. */
export const ROTULO_RARIDADE: Record<Raridade, string> = {
  bronze: "Bronze",
  prata: "Prata",
  ouro: "Ouro",
  especial: "Especial",
};
