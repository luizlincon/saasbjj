/**
 * Ranking de presença (gamificação). Funções puras: quem consulta o banco (`ranking.server.ts`) entrega as datas de
 * presença, e aqui só se faz a conta. Todas as datas são `YYYY-MM-DD` (calendário de Brasília, ver `brt.ts`).
 *
 * Pontos:
 *  - cada dia com presença .............................. 10
 *  - semana (segunda a domingo) com 3 aulas ............. +10 ao completar a 3ª aula
 *  - cada semana seguida cumprindo a meta ............... +5 a mais por semana encadeada, até +20
 *  - mês com 12 aulas ................................... +30 ao completar a 12ª aula
 * A sequência de semanas recomeça a cada ano (só se olha o ano corrente).
 */

export const PONTOS_POR_AULA = 10;
export const META_SEMANAL = 3;
export const BONUS_SEMANA = 10;
export const BONUS_SEQUENCIA = 5;
export const TETO_SEQUENCIA = 4;
export const META_MENSAL = 12;
export const BONUS_MES = 30;
/** Quem tem esta idade ou mais entra no ranking dos adultos (até 15 anos são faixas infantis, como na graduação). */
export const IDADE_ADULTO = 16;

/** `mes` e `ano` são os do ranking dos adultos; `semana` e `temporada` entram no FlowFight Quest (Fase 8). */
export type Periodo = "semana" | "mes" | "temporada" | "ano";

/** Categorias do ranking: crianças (até 15 anos) e adultos (16+), como na graduação. */
export type CategoriaDoRanking = "kids" | "adultos";

/** Duração padrão da temporada, em meses (a administração pode mudar em `quest_parametros`). */
export const TEMPORADA_PADRAO = 4;
export type MotivoPonto = "aula" | "semana" | "mes";

export interface EventoPonto {
  /** Dia em que o ponto foi conquistado. */
  data: string;
  pontos: number;
  motivo: MotivoPonto;
}

const DIA_MS = 86_400_000;

const valida = (iso: string) => /^\d{4}-\d{2}-\d{2}$/.test(iso) && !Number.isNaN(Date.parse(`${iso}T00:00:00Z`));

/** Segunda-feira da semana de `iso` (segunda a domingo), sem depender do fuso do servidor. */
export function segundaDaSemana(iso: string): string {
  const t = Date.parse(`${iso}T00:00:00Z`);
  const dia = new Date(t).getUTCDay();
  const ateSegunda = dia === 0 ? -6 : 1 - dia;
  return new Date(t + ateSegunda * DIA_MS).toISOString().slice(0, 10);
}

/** Todos os pontos conquistados, em ordem de data. Datas repetidas ou inválidas contam uma vez / não contam. */
export function pontuar(datas: string[]): EventoPonto[] {
  const dias = [...new Set(datas.filter(valida))].sort();
  const eventos: EventoPonto[] = dias.map((data) => ({ data, pontos: PONTOS_POR_AULA, motivo: "aula" }));

  const porSemana = new Map<string, string[]>();
  const porMes = new Map<string, string[]>();
  for (const d of dias) {
    const seg = segundaDaSemana(d);
    porSemana.set(seg, [...(porSemana.get(seg) ?? []), d]);
    porMes.set(d.slice(0, 7), [...(porMes.get(d.slice(0, 7)) ?? []), d]);
  }

  let anterior: string | null = null;
  let sequencia = 0;
  for (const seg of [...porSemana.keys()].sort()) {
    const dasSemana = porSemana.get(seg)!;
    if (dasSemana.length < META_SEMANAL) continue;
    const emSequencia = anterior !== null && Date.parse(`${seg}T00:00:00Z`) - Date.parse(`${anterior}T00:00:00Z`) === 7 * DIA_MS;
    sequencia = emSequencia ? sequencia + 1 : 0;
    anterior = seg;
    eventos.push({
      data: dasSemana[META_SEMANAL - 1]!,
      pontos: BONUS_SEMANA + Math.min(TETO_SEQUENCIA, sequencia) * BONUS_SEQUENCIA,
      motivo: "semana",
    });
  }

  for (const dasMes of porMes.values()) {
    if (dasMes.length >= META_MENSAL) eventos.push({ data: dasMes[META_MENSAL - 1]!, pontos: BONUS_MES, motivo: "mes" });
  }

  return eventos.sort((a, b) => a.data.localeCompare(b.data));
}

/**
 * Janela do período que termina em `hojeISO`: a semana corrente (de segunda), o mês corrente, a TEMPORADA (quadrimestre civil:
 * jan–abr, mai–ago, set–dez, com 4 meses; a duração é um parâmetro que divide o ano: 3, 4, 6 ou 12) ou o ano corrente.
 */
export function intervaloDoPeriodo(periodo: Periodo, hojeISO: string, temporadaMeses = TEMPORADA_PADRAO): { de: string; ate: string } {
  switch (periodo) {
    case "semana":
      return { de: segundaDaSemana(hojeISO), ate: hojeISO };
    case "mes":
      return { de: `${hojeISO.slice(0, 7)}-01`, ate: hojeISO };
    case "temporada": {
      const mes = Number(hojeISO.slice(5, 7));
      const primeiroMes = Math.floor((mes - 1) / temporadaMeses) * temporadaMeses + 1;
      return { de: `${hojeISO.slice(0, 4)}-${String(primeiroMes).padStart(2, "0")}-01`, ate: hojeISO };
    }
    case "ano":
      return { de: `${hojeISO.slice(0, 4)}-01-01`, ate: hojeISO };
  }
}

export interface Placar {
  pontos: number;
  aulas: number;
}

export function placarNoPeriodo(eventos: EventoPonto[], de: string, ate: string): Placar {
  let pontos = 0;
  let aulas = 0;
  for (const e of eventos) {
    if (e.data < de || e.data > ate) continue;
    pontos += e.pontos;
    if (e.motivo === "aula") aulas += 1;
  }
  return { pontos, aulas };
}

/** Idade completa em `hojeISO`; `null` se a data de nascimento não é válida ou é futura. */
export function idadeEm(nascimentoISO: string | null | undefined, hojeISO: string): number | null {
  if (!nascimentoISO || !valida(nascimentoISO) || !valida(hojeISO) || nascimentoISO > hojeISO) return null;
  const [a1, m1, d1] = nascimentoISO.split("-").map(Number) as [number, number, number];
  const [a2, m2, d2] = hojeISO.split("-").map(Number) as [number, number, number];
  return a2 - a1 - (m2 < m1 || (m2 === m1 && d2 < d1) ? 1 : 0);
}

export function ehAdulto(nascimentoISO: string | null | undefined, hojeISO: string): boolean {
  const idade = idadeEm(nascimentoISO, hojeISO);
  return idade !== null && idade >= IDADE_ADULTO;
}

/** Em qual lista a pessoa compete: menor de 16 anos (ou sem data de nascimento válida) é Kids, de 16 em diante é adulto. */
export function categoriaPorIdade(nascimentoISO: string | null | undefined, hojeISO: string): CategoriaDoRanking {
  return ehAdulto(nascimentoISO, hojeISO) ? "adultos" : "kids";
}

/** Os períodos do ranking dentro do FlowFight Quest, na ordem das abas. */
export const PERIODOS_DO_QUEST = ["semana", "mes", "temporada"] as const satisfies readonly Periodo[];
export const ROTULO_DO_PERIODO: Record<Periodo, string> = { semana: "Semanal", mes: "Mensal", temporada: "Temporada", ano: "Ano" };

export interface Participante extends Placar {
  id: string;
  nome: string;
}

export interface Colocado extends Participante {
  /** Empate divide a posição (1, 1, 3). */
  posicao: number;
}

/** Ordena por pontos, depois aulas, depois nome; quem empata em pontos divide a posição. */
export function classificar(participantes: Participante[]): Colocado[] {
  const ordem = [...participantes].sort(
    (a, b) => b.pontos - a.pontos || b.aulas - a.aulas || a.nome.localeCompare(b.nome, "pt-BR") || a.id.localeCompare(b.id),
  );
  return ordem.map((p) => ({ ...p, posicao: 1 + ordem.filter((o) => o.pontos > p.pontos).length }));
}

/** "Maria Souza Lima" -> "Maria S.": o ranking nunca mostra o nome completo. */
export function nomeNoRanking(nomeCompleto: string): string {
  const partes = nomeCompleto.trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "Aluno";
  const primeiro = partes[0]!;
  const ultimo = partes.length > 1 ? partes[partes.length - 1]! : "";
  return ultimo ? `${primeiro} ${ultimo.charAt(0).toUpperCase()}.` : primeiro;
}

/**
 * Ligas, no tema de xadrez (inspiração: arenas do Clash Royale). A liga vem dos pontos ("troféus") do período: os limites abaixo
 * valem para a temporada de um MÊS; no ano, valem 10 vezes mais. Quem treina 3x por semana, o mês todo, chega à Dama.
 */
export interface Liga {
  id: "peao" | "cavalo" | "bispo" | "torre" | "dama" | "rei";
  nome: string;
  peca: string;
  /** Troféus mínimos no mês. */
  minimoNoMes: number;
}

export const LIGAS: readonly Liga[] = [
  { id: "peao", nome: "Peão", peca: "♟", minimoNoMes: 0 },
  { id: "cavalo", nome: "Cavalo", peca: "♞", minimoNoMes: 40 },
  { id: "bispo", nome: "Bispo", peca: "♝", minimoNoMes: 100 },
  { id: "torre", nome: "Torre", peca: "♜", minimoNoMes: 160 },
  { id: "dama", nome: "Dama", peca: "♛", minimoNoMes: 220 },
  { id: "rei", nome: "Rei", peca: "♚", minimoNoMes: 300 },
];

/** Quanto valem os limites das ligas em cada período, em relação ao mês: a semana vale um quarto, a temporada (4 meses) vale 4 vezes. */
export const FATOR_DO_PERIODO: Record<Periodo, number> = { semana: 0.25, mes: 1, temporada: TEMPORADA_PADRAO, ano: 10 };
/** Os limites da temporada escalam com a duração dela: uma temporada de N meses vale N vezes o mês. */
const fatorDoPeriodo = (periodo: Periodo, temporadaMeses: number) => (periodo === "temporada" ? temporadaMeses : FATOR_DO_PERIODO[periodo]);
const minimoDaLiga = (l: Liga, periodo: Periodo, temporadaMeses: number) => Math.round(l.minimoNoMes * fatorDoPeriodo(periodo, temporadaMeses));

export function ligaDe(pontos: number, periodo: Periodo, temporadaMeses = TEMPORADA_PADRAO): Liga {
  let atual = LIGAS[0]!;
  for (const l of LIGAS) if (pontos >= minimoDaLiga(l, periodo, temporadaMeses)) atual = l;
  return atual;
}

/** Próxima liga e quantos troféus faltam; `null` no Rei. */
export function proximaLiga(pontos: number, periodo: Periodo, temporadaMeses = TEMPORADA_PADRAO): { liga: Liga; faltam: number } | null {
  const proxima = LIGAS.find((l) => minimoDaLiga(l, periodo, temporadaMeses) > pontos);
  return proxima ? { liga: proxima, faltam: minimoDaLiga(proxima, periodo, temporadaMeses) - pontos } : null;
}