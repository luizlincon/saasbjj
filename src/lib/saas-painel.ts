// Resumo do painel do dono do SaaS (fase 5c). Puro: recebe as linhas já lidas.
import type { StatusDeAcademia } from "@/lib/academia";

export interface LinhaDeAcademia {
  id: string;
  nome: string;
  slug: string;
  status: StatusDeAcademia;
  trialAte: string | null;
  criadaEm: string;
  planoCodigo: string | null;
  planoNome: string | null;
  precoCentavos: number | null;
  limiteAlunos: number | null;
  alunos: number;
}

export interface ResumoDoSaas {
  total: number;
  porStatus: Record<StatusDeAcademia, number>;
  /** Receita mensal recorrente (centavos): academias ativas ou inadimplentes que têm plano. */
  mrrCentavos: number;
  /** Receita em risco: inadimplentes com plano. */
  emRiscoCentavos: number;
  alunosTotal: number;
}

export function resumirSaas(linhas: LinhaDeAcademia[]): ResumoDoSaas {
  const porStatus: Record<StatusDeAcademia, number> = { trial: 0, ativa: 0, inadimplente: 0, suspensa: 0, cancelada: 0 };
  let mrr = 0;
  let risco = 0;
  let alunos = 0;
  for (const l of linhas) {
    porStatus[l.status] += 1;
    alunos += l.alunos;
    if (l.precoCentavos !== null && (l.status === "ativa" || l.status === "inadimplente")) {
      mrr += l.precoCentavos;
      if (l.status === "inadimplente") risco += l.precoCentavos;
    }
  }
  return { total: linhas.length, porStatus, mrrCentavos: mrr, emRiscoCentavos: risco, alunosTotal: alunos };
}

export const brl = (centavos: number): string => (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export const ROTULO_DE_STATUS: Record<StatusDeAcademia, string> = {
  trial: "Teste grátis",
  ativa: "Ativa",
  inadimplente: "Inadimplente",
  suspensa: "Suspensa",
  cancelada: "Cancelada",
};

export const TOM_DE_STATUS: Record<StatusDeAcademia, "success" | "warning" | "danger" | "muted" | "gold"> = {
  trial: "gold",
  ativa: "success",
  inadimplente: "warning",
  suspensa: "danger",
  cancelada: "muted",
};
