/**
 * Lembrete de aula por notificação no celular: "Hoje tem Adultos às 20:00", cerca de 1 hora antes. Funções puras; quem consulta
 * o banco e envia é `services/push/lembretes-aula.server.ts`. Horários em Brasília (ver `brt.ts`).
 *
 * O timer roda a cada 15 minutos, então o lembrete sai entre 45 e 60 minutos antes da aula. Se um ciclo falhar, o seguinte ainda
 * manda (até a aula começar); a tabela `push_lembretes_aula` garante um lembrete só por pessoa, turma e dia.
 */

export const ANTECEDENCIA_MIN = 60;

export interface TurmaDoLembrete {
  id: string;
  name: string;
  weekdays: number[];
  /** `HH:MM` ou `HH:MM:SS`. */
  start_time: string;
  /** `kids` | `adult` (outros valores: sem lembrete para turma sem alunos vinculados). */
  age_group?: string | null;
}

/** Minutos desde 00:00 de um `HH:MM[:SS]`; `null` se inválido. */
export function minutosDoHorario(hora: string | null | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(hora ?? "");
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

export const horaCurta = (hora: string) => (hora ?? "").slice(0, 5);

/** Hora (Brasília) do push oficial dos adultos e até quando um ciclo atrasado do timer ainda pode mandá-lo. */
export const HORA_PUSH_ADULTOS_MIN = 19 * 60;
export const JANELA_PUSH_ADULTOS_MIN = 45;
/** Turma adulta que começa a partir daqui é a "da noite": coberta pelo push das 19h, não pelo lembrete de 1 h antes. */
export const INICIO_TURMA_DA_NOITE_MIN = 18 * 60;

/** Grade oficial dos adultos: segunda, quarta e sexta com kimono; terça e quinta sem kimono (0 = domingo). */
export function modalidadeAdultosDoDia(diaDaSemana: number): string | null {
  if ([1, 3, 5].includes(diaDaSemana)) return "Jiu-Jitsu com kimono";
  if ([2, 4].includes(diaDaSemana)) return "Jiu-Jitsu sem kimono";
  return null;
}

export const ehTurmaAdultaDaNoite = (t: TurmaDoLembrete): boolean => {
  const inicio = minutosDoHorario(t.start_time);
  return t.age_group === "adult" && inicio !== null && inicio >= INICIO_TURMA_DA_NOITE_MIN;
};

/**
 * Push oficial dos adultos: às 19h de Brasília (de 19:00 a 19:44, se um ciclo do timer atrasar), nos dias de aula, avisa o treino da
 * noite. Devolve a turma adulta da noite de hoje (a que começa primeiro) ou `null` se não é hora ou não há aula hoje.
 */
export function turmaDoPushDosAdultos<T extends TurmaDoLembrete>(turmas: T[], diaDaSemana: number, minutosAgora: number): T | null {
  if (modalidadeAdultosDoDia(diaDaSemana) === null) return null;
  if (minutosAgora < HORA_PUSH_ADULTOS_MIN || minutosAgora >= HORA_PUSH_ADULTOS_MIN + JANELA_PUSH_ADULTOS_MIN) return null;
  const hoje = turmas
    .filter((t) => ehTurmaAdultaDaNoite(t) && Array.isArray(t.weekdays) && t.weekdays.includes(diaDaSemana))
    .filter((t) => (minutosDoHorario(t.start_time) ?? 0) > minutosAgora)
    .sort((a, b) => (minutosDoHorario(a.start_time) ?? 0) - (minutosDoHorario(b.start_time) ?? 0));
  return hoje[0] ?? null;
}

/** Texto do push das 19h. Nunca fala de pagamento. */
export function textoDoPushDosAdultos(e: { modalidade: string; inicio: string }): { titulo: string; corpo: string } {
  const hora = horaCurta(e.inicio);
  return { titulo: `Treino hoje às ${hora} 🥋`, corpo: `Hoje tem ${e.modalidade} às ${hora}. Te esperamos no tatame!` };
}

/** Turmas de hoje (dia da semana de Brasília) que começam daqui a mais de 0 e até `ANTECEDENCIA_MIN` minutos. */
export function turmasParaLembrar<T extends TurmaDoLembrete>(turmas: T[], diaDaSemana: number, minutosAgora: number): T[] {
  return turmas.filter((t) => {
    // Turma adulta da noite: o aviso dela é o push das 19h (`turmaDoPushDosAdultos`).
    if (ehTurmaAdultaDaNoite(t)) return false;
    if (!Array.isArray(t.weekdays) || !t.weekdays.includes(diaDaSemana)) return false;
    const inicio = minutosDoHorario(t.start_time);
    if (inicio === null) return false;
    const faltam = inicio - minutosAgora;
    return faltam > 0 && faltam <= ANTECEDENCIA_MIN;
  });
}

const primeiroNome = (n: string) => n.trim().split(/\s+/)[0] ?? "";

function juntarNomes(nomes: string[]): string {
  const n = [...new Set(nomes.map(primeiroNome).filter(Boolean))];
  if (n.length <= 1) return n[0] ?? "";
  return `${n.slice(0, -1).join(", ")} e ${n[n.length - 1]}`;
}

/**
 * Texto da notificação. Para o próprio aluno: "Hoje tem Adultos às 20:00. Te esperamos no tatame!". Para o responsável, diz de
 * quem é a aula. Nunca fala de pagamento.
 */
export function textoDoLembrete(e: { turma: string; inicio: string; proprio: boolean; dependentes: string[] }): { titulo: string; corpo: string } {
  const hora = horaCurta(e.inicio);
  const titulo = `Aula às ${hora} 🥋`;
  const deles = juntarNomes(e.dependentes);
  if (e.proprio && !deles) return { titulo, corpo: `Hoje tem ${e.turma} às ${hora}. Te esperamos no tatame!` };
  if (!e.proprio && deles) return { titulo, corpo: `Hoje tem ${e.turma} às ${hora} para ${deles}. Até já!` };
  return { titulo, corpo: `Hoje tem ${e.turma} às ${hora} para você e ${deles}. Te esperamos no tatame!` };
}

/** Só endereços dos serviços de notificação dos navegadores (o servidor faz um POST para ele: nunca para um endereço qualquer). */
const HOSTS_DE_PUSH = [/^fcm\.googleapis\.com$/, /^(.+\.)?push\.services\.mozilla\.com$/, /^web\.push\.apple\.com$/, /^(.+\.)?notify\.windows\.com$/, /^(.+\.)?push\.apple\.com$/];

export function endpointDePushValido(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== "string" || endpoint.length > 1000) return false;
  try {
    const u = new URL(endpoint);
    return u.protocol === "https:" && !u.port && HOSTS_DE_PUSH.some((r) => r.test(u.hostname));
  } catch {
    return false;
  }
}
