import type { EscopoRecado } from "./regras";

/** Limites do formulário de novo recado (também valem no servidor). */
export const LIMITES = { titulo: 120, mensagem: 2000, alunos: 500 } as const;

export interface NovoRecado {
  titulo: string;
  mensagem: string;
  /** ISO normalizado (UTC). */
  inicio: string;
  fim: string;
  escopo: EscopoRecado;
  umaVez: boolean;
  /** Vazio quando o escopo é `todos`. */
  studentIds: string[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function dataIso(valor: unknown, campo: string): string {
  const t = typeof valor === "string" && valor.trim() ? Date.parse(valor) : Number.NaN;
  if (Number.isNaN(t)) throw new Error(`Data de ${campo} inválida.`);
  return new Date(t).toISOString();
}

/** Valida a entrada bruta de `criarRecado` e devolve o recado normalizado, ou lança `Error` com mensagem em PT-BR. */
export function validarNovoRecado(bruto: unknown): NovoRecado {
  const e = (bruto ?? {}) as Record<string, unknown>;

  const titulo = typeof e["titulo"] === "string" ? e["titulo"].trim() : "";
  if (!titulo) throw new Error("Informe o título do recado.");
  if (titulo.length > LIMITES.titulo) {
    throw new Error(`O título aceita no máximo ${LIMITES.titulo} caracteres.`);
  }

  const mensagem = typeof e["mensagem"] === "string" ? e["mensagem"].trim() : "";
  if (!mensagem) throw new Error("Informe a mensagem do recado.");
  if (mensagem.length > LIMITES.mensagem) {
    throw new Error(`A mensagem aceita no máximo ${LIMITES.mensagem} caracteres.`);
  }

  const inicio = dataIso(e["inicio"], "início");
  const fim = dataIso(e["fim"], "fim");
  if (Date.parse(fim) <= Date.parse(inicio)) throw new Error("O fim precisa ser depois do início.");

  const escopo = e["escopo"];
  if (escopo !== "todos" && escopo !== "alunos") throw new Error("Escolha para quem é o recado.");

  let studentIds: string[] = [];
  if (escopo === "alunos") {
    const lista = Array.isArray(e["studentIds"]) ? (e["studentIds"] as unknown[]) : [];
    if (!lista.every((id) => typeof id === "string" && UUID.test(id))) {
      throw new Error("Lista de alunos inválida.");
    }
    studentIds = [...new Set(lista as string[])];
    if (studentIds.length === 0) throw new Error("Escolha ao menos um aluno.");
    if (studentIds.length > LIMITES.alunos) {
      throw new Error(`Escolha no máximo ${LIMITES.alunos} alunos por recado.`);
    }
  }

  return { titulo, mensagem, inicio, fim, escopo, umaVez: e["umaVez"] === true, studentIds };
}
