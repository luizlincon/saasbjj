/**
 * Cobranças em aberto separadas por aluno: o titular que paga por si e pelos dependentes (filho, cônjuge) vê um bloco para cada
 * pessoa, com o PIX de cada uma (nunca um PIX único misturando adulto e kids).
 */

export type RelacaoDependente = "filho(a)" | "conjuge" | null;
export type TipoDoAluno = "titular" | "kids" | "conjuge";

export const ROTULO_TIPO: Record<TipoDoAluno, string> = {
  titular: "Adulto",
  kids: "Kids",
  conjuge: "Cônjuge",
};

/** Menor de idade = Kids; cônjuge pelo vínculo gravado; o resto é o próprio titular (adulto). */
export function tipoDoAluno(a: { is_minor: boolean | null }, relacao: RelacaoDependente): TipoDoAluno {
  if (relacao === "conjuge") return "conjuge";
  if (a.is_minor) return "kids";
  return "titular";
}

export interface CobrancaComAluno {
  id: string;
  amount: number | string;
  due_date: string;
  status: string;
  students: { id: string; full_name: string; is_minor: boolean | null } | null;
}

export interface GrupoDoAluno<T extends CobrancaComAluno> {
  studentId: string;
  nome: string;
  tipo: TipoDoAluno;
  cobrancas: T[];
  /** Soma em aberto deste aluno (centavos exatos, sem erro de ponto flutuante). */
  total: number;
}

const ORDEM: Record<TipoDoAluno, number> = { titular: 0, conjuge: 1, kids: 2 };

/**
 * Um grupo por aluno. Ordem: o titular primeiro, depois cônjuge, depois os filhos (por nome); dentro de cada grupo, por vencimento.
 */
export function agruparPorAluno<T extends CobrancaComAluno>(cobrancas: T[], relacoes: Map<string, RelacaoDependente>): Array<GrupoDoAluno<T>> {
  const grupos = new Map<string, GrupoDoAluno<T>>();
  for (const c of cobrancas) {
    const id = c.students?.id ?? "sem-aluno";
    let g = grupos.get(id);
    if (!g) {
      g = {
        studentId: id,
        nome: c.students?.full_name ?? "Aluno",
        tipo: tipoDoAluno({ is_minor: c.students?.is_minor ?? false }, relacoes.get(id) ?? null),
        cobrancas: [],
        total: 0,
      };
      grupos.set(id, g);
    }
    g.cobrancas.push(c);
    g.total = Math.round((g.total + Number(c.amount)) * 100) / 100;
  }
  for (const g of grupos.values()) g.cobrancas.sort((a, b) => (a.due_date < b.due_date ? -1 : a.due_date > b.due_date ? 1 : 0));
  return [...grupos.values()].sort((a, b) => ORDEM[a.tipo] - ORDEM[b.tipo] || a.nome.localeCompare(b.nome, "pt-BR"));
}
