/**
 * Regras puras dos recados temporários em modal: quando um recado vale e quem deve vê-lo.
 * Sem banco e sem relógio próprio: `agora` entra sempre por parâmetro.
 */

export type EscopoRecado = "todos" | "alunos";

export interface Recado {
  id: string;
  titulo: string;
  mensagem: string;
  escopo: EscopoRecado;
  /** ISO. Inclusivo. */
  inicio: string;
  /** ISO. Exclusivo. */
  fim: string;
  umaVez: boolean;
  ativo: boolean;
}

/** Ativo e `inicio <= agora < fim`. Data inválida nunca vale. */
export function recadoVigente(
  recado: Pick<Recado, "ativo" | "inicio" | "fim">,
  agora: Date,
): boolean {
  if (!recado.ativo) return false;
  const inicio = Date.parse(recado.inicio);
  const fim = Date.parse(recado.fim);
  if (Number.isNaN(inicio) || Number.isNaN(fim)) return false;
  const t = agora.getTime();
  return inicio <= t && t < fim;
}

export interface EntradaExibir {
  recados: Recado[];
  /** Alvos de cada recado de escopo `alunos` (ids de aluno). */
  alvosPorRecado: Map<string, Set<string>>;
  /** Alunos ligados ao usuário: ele mesmo como aluno e/ou os filhos de quem é responsável. */
  alunosDoUsuario: Set<string>;
  leiturasDoUsuario: Set<string>;
  agora: Date;
}

function seAplica(recado: Recado, entrada: EntradaExibir): boolean {
  if (recado.escopo === "todos") return true;
  const alvos = entrada.alvosPorRecado.get(recado.id);
  if (!alvos) return false;
  for (const aluno of entrada.alunosDoUsuario) if (alvos.has(aluno)) return true;
  return false;
}

/** Recados vigentes que se aplicam à pessoa (e, se `uma_vez`, ainda não lidos), do mais recente ao mais antigo. */
export function recadosParaExibir(entrada: EntradaExibir): Recado[] {
  return entrada.recados
    .filter((r) => recadoVigente(r, entrada.agora))
    .filter((r) => seAplica(r, entrada))
    .filter((r) => !(r.umaVez && entrada.leiturasDoUsuario.has(r.id)))
    .sort((a, b) => Date.parse(b.inicio) - Date.parse(a.inicio));
}
