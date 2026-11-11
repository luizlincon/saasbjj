/**
 * Aula experimental: grade, horários e agenda dos avisos. Tudo puro (sem banco). Datas em Brasília (UTC-3 fixo, o Brasil não
 * tem horário de verão).
 */

export const DIAS_A_FRENTE = 14;
/** Só dá para marcar com pelo menos 2 h de antecedência (tempo de o professor se preparar). */
export const ANTECEDENCIA_MIN = 120;
/** Aulas experimentais por turma e dia: não lota o tatame. */
export const CAPACIDADE = 5;
/** Hora (Brasília) em que sai o "como foi a aula?" do dia seguinte. */
export const HORA_POS = 10;

const BRT_H = 3;
const HORA_MS = 3_600_000;

export type TipoPublico = "adulto" | "kids";

export interface TurmaGrade {
  id: string;
  name: string;
  weekdays: number[];
  start_time: string;
  end_time: string | null;
  age_group: string | null;
}

export interface AulaDisponivel {
  classId: string;
  turma: string;
  /** AAAA-MM-DD (Brasília). */
  data: string;
  inicio: string;
  fim: string | null;
  vagas: number;
  /** Instante do início em UTC. */
  inicioEm: string;
}

export const horaCurta = (t: string | null | undefined) => (t ?? "").slice(0, 5);

export function instanteDoInicio(data: string, inicio: string): Date {
  const [a, m, d] = data.split("-").map(Number) as [number, number, number];
  const [hh, mm] = inicio.split(":").map(Number) as [number, number];
  return new Date(Date.UTC(a, m - 1, d, hh + BRT_H, mm));
}

function somarDias(iso: string, dias: number): string {
  const [a, m, d] = iso.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}

const diaDaSemana = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();

export const chaveOcupacao = (classId: string, data: string) => `${classId}|${data}`;

/**
 * Próximas aulas em que dá para marcar. `ocupacao` = quantas experimentais já estão marcadas por turma+dia; `fechados` = datas
 * em que a academia não abre (feriado, recesso).
 */
export function gerarGrade(args: {
  turmas: TurmaGrade[];
  tipo: TipoPublico;
  /** Hoje em Brasília (AAAA-MM-DD). */
  hoje: string;
  agora: Date;
  ocupacao?: Record<string, number>;
  fechados?: ReadonlySet<string>;
  dias?: number;
  capacidade?: number;
}): AulaDisponivel[] {
  const { turmas, tipo, hoje, agora } = args;
  const dias = args.dias ?? DIAS_A_FRENTE;
  const capacidade = args.capacidade ?? CAPACIDADE;
  const alvo = tipo === "kids" ? "kids" : "adult";
  const minimo = agora.getTime() + ANTECEDENCIA_MIN * 60_000;
  const lista: AulaDisponivel[] = [];

  for (let i = 0; i <= dias; i++) {
    const data = somarDias(hoje, i);
    if (args.fechados?.has(data)) continue;
    const dow = diaDaSemana(data);
    for (const t of turmas) {
      if ((t.age_group ?? "adult") !== alvo || !t.weekdays.includes(dow)) continue;
      const inicio = horaCurta(t.start_time);
      const quando = instanteDoInicio(data, inicio);
      if (quando.getTime() < minimo) continue;
      const usadas = args.ocupacao?.[chaveOcupacao(t.id, data)] ?? 0;
      lista.push({ classId: t.id, turma: t.name, data, inicio, fim: t.end_time ? horaCurta(t.end_time) : null, vagas: Math.max(0, capacidade - usadas), inicioEm: quando.toISOString() });
    }
  }
  return lista.sort((a, b) => a.inicioEm.localeCompare(b.inicioEm) || a.turma.localeCompare(b.turma));
}

const SEMANA = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];

/** `terça-feira, 12/11` */
export function diaTexto(data: string): string {
  const [, m, d] = data.split("-");
  return `${SEMANA[diaDaSemana(data)]}, ${d}/${m}`;
}

export interface AgendaAvisos {
  /** 1 h antes do início; `null` se a aula foi marcada com menos de 1 h de antecedência. */
  lembreteEm: Date | null;
  /** Dia seguinte, 10 h de Brasília. */
  posEm: Date;
}

export function agendarAvisos(inicio: Date, agora: Date): AgendaAvisos {
  const lembrete = new Date(inicio.getTime() - HORA_MS);
  const brt = new Date(inicio.getTime() - BRT_H * HORA_MS); // relógio de Brasília lido como UTC
  const posEm = new Date(Date.UTC(brt.getUTCFullYear(), brt.getUTCMonth(), brt.getUTCDate() + 1, HORA_POS + BRT_H));
  return { lembreteEm: lembrete.getTime() > agora.getTime() + 60_000 ? lembrete : null, posEm };
}

export const INSTRUCOES_ROUPA =
  "Se tiver kimono, venha de kimono. Se não tiver, use roupa de academia ou de futebol (camiseta e bermuda ou calça de moletom, sem zíper nem botões). Chegue 10 minutos antes e traga uma garrafinha de água.";
