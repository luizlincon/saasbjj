/**
 * Qual turma recebe a presença quando há mais de uma na janela do check-in (30 min antes do início até o fim).
 * As turmas da academia se sobrepõem (Kids 18h termina 19h, Kids 19h abre 18h30; o Kids das 19h ainda está na janela quando o adulto
 * das 20h abre às 19h30), então "mais de uma turma" é o normal e NUNCA pode mandar o aluno à recepção por si só.
 */

export interface TurmaNaJanela {
  id: string;
  /** `kids` | `adult` (coluna `classes.age_group`); qualquer outro valor/ausência não filtra por público. */
  age_group?: string | null | undefined;
  /** Minutos desde 00:00 do início da aula. */
  inicio: number;
}

export type EscolhaDeTurma =
  | { tipo: "ok"; turma: TurmaNaJanela }
  | { tipo: "nao_matriculado" }
  | { tipo: "ambigua" };

/** Idade mínima para as turmas de adulto (a mesma de `categoriaPorIdade`: de 16 anos em diante é adulto). */
export const IDADE_ADULTO = 16;

const publicoDaIdade = (idade: number | null | undefined): "kids" | "adult" | null =>
  idade === null || idade === undefined ? null : idade >= IDADE_ADULTO ? "adult" : "kids";

/**
 * Regras, nesta ordem:
 * 1. Turma com alunos vinculados só aceita os vinculados (turma sem vínculo é aberta). Se sobrar nenhuma: `nao_matriculado`.
 * 2. Sobrou uma: é ela.
 * 3. Se o aluno está vinculado a alguma das que sobraram, valem só essas.
 * 4. Pelo público (idade do aluno × `age_group` da turma), se isso deixar ao menos uma.
 * 5. Empate: a aula que começa mais perto de agora. Empate de verdade (mesmo horário): `ambigua`.
 */
export function escolherTurma(entrada: {
  turmas: TurmaNaJanela[];
  /** Vínculos ativos (`class_enrollments`) das turmas da janela. */
  vinculos: Array<{ class_id: string; student_id: string }>;
  studentId: string;
  idade: number | null | undefined;
  /** Minutos desde 00:00, em Brasília. */
  minutos: number;
}): EscolhaDeTurma {
  const { turmas, vinculos, studentId } = entrada;
  const dosAlunos = new Map<string, Set<string>>();
  for (const v of vinculos) {
    const conjunto = dosAlunos.get(v.class_id) ?? new Set<string>();
    conjunto.add(v.student_id);
    dosAlunos.set(v.class_id, conjunto);
  }
  const ehVinculado = (t: TurmaNaJanela) => dosAlunos.get(t.id)?.has(studentId) === true;

  const permitidas = turmas.filter((t) => !dosAlunos.has(t.id) || ehVinculado(t));
  if (permitidas.length === 0) return { tipo: "nao_matriculado" };
  if (permitidas.length === 1) return { tipo: "ok", turma: permitidas[0]! };

  let pool = permitidas;
  const vinculadas = pool.filter(ehVinculado);
  if (vinculadas.length > 0) pool = vinculadas;
  if (pool.length === 1) return { tipo: "ok", turma: pool[0]! };

  const publico = publicoDaIdade(entrada.idade);
  if (publico) {
    const doPublico = pool.filter((t) => t.age_group === publico);
    if (doPublico.length > 0) pool = doPublico;
  }
  if (pool.length === 1) return { tipo: "ok", turma: pool[0]! };

  const distancia = (t: TurmaNaJanela) => Math.abs(entrada.minutos - t.inicio);
  const menor = Math.min(...pool.map(distancia));
  const maisPerto = pool.filter((t) => distancia(t) === menor);
  return maisPerto.length === 1 ? { tipo: "ok", turma: maisPerto[0]! } : { tipo: "ambigua" };
}
