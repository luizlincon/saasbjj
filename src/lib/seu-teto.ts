/**
 * "Seu Teto": quanto o tatame comporta e quanto ele pode faturar.
 * Conta aprovada pelo Lincon (2026-12-25): área útil de 85% do tatame,
 * 4 m² por aluno em aula e teto de alunos ativos = capacidade da aula × 4,7
 * (rotação da grade: nem todo aluno treina todo dia).
 */
export type SituacaoTeto = "vazio" | "folgado" | "limite" | "apertado";

export interface ResultadoTeto {
  porAula: number;
  teto: number;
  faturaHoje: number;
  faturaLotado: number;
  faltam: number;
  usoPct: number;
  situacao: SituacaoTeto;
  /** Metragem ideal para a quantidade atual de alunos, com conforto. */
  metragemIdeal: number;
}

const AREA_UTIL = 0.85;
const M2_POR_ALUNO = 4;
const ROTACAO = 4.7;

const brl = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

export function calcularTeto(m2: number, alunosHoje: number, mensalidade: number): ResultadoTeto {
  const area = Number.isFinite(m2) ? Math.max(0, m2) : 0;
  const alunos = Number.isFinite(alunosHoje) ? Math.max(0, Math.round(alunosHoje)) : 0;
  const ticket = Number.isFinite(mensalidade) ? Math.max(0, mensalidade) : 0;
  const porAula = Math.max(1, Math.floor((area * AREA_UTIL) / M2_POR_ALUNO));
  const teto = Math.round(porAula * ROTACAO);
  const situacao: SituacaoTeto =
    alunos === 0
      ? "vazio"
      : alunos > teto
        ? "apertado"
        : alunos > teto * 0.85
          ? "limite"
          : "folgado";
  return {
    porAula,
    teto,
    faturaHoje: alunos * ticket,
    faturaLotado: teto * ticket,
    faltam: Math.max(0, teto - alunos),
    usoPct: teto > 0 ? Math.min(100, Math.round((alunos / teto) * 100)) : 0,
    situacao,
    metragemIdeal:
      alunos === 0 ? 0 : Math.ceil(((alunos / ROTACAO) * M2_POR_ALUNO) / AREA_UTIL / 5) * 5,
  };
}

/** O "cérebro": interpreta o número e diz o próximo passo, em linguagem de dono. */
export function conselhoDoTeto(m2: number, alunosHoje: number, mensalidade: number): string {
  const r = calcularTeto(m2, alunosHoje, mensalidade);
  const alunos = Number.isFinite(alunosHoje) ? Math.max(0, Math.round(alunosHoje)) : 0;
  switch (r.situacao) {
    case "vazio":
      return "Me conta quantos alunos você tem hoje que eu te digo se o tatame está folgado, no ponto ou apertado — e qual seria o tamanho ideal para a sua meta.";
    case "apertado":
      return `Com ${alunos} alunos num tatame de ${m2} m², vai ficar muito apertado: no horário de pico a aula perde qualidade e o aluno cancela. Para ${alunos} alunos com conforto, o ideal seria um tatame de uns ${r.metragemIdeal} m² — ou abrir mais horários para espalhar a turma.`;
    case "limite":
      return `Com ${alunos} alunos num tatame de ${m2} m², você está no limite confortável. Cabe, mas o próximo passo não é encher mais: é subir a mensalidade de ${brl(mensalidade)} ou abrir um horário novo. Seu teto aqui é ${r.teto} alunos.`;
    case "folgado":
      return `Com ${alunos} alunos num tatame de ${m2} m², está folgado: seu teto é ${r.teto} alunos. Faltam ${r.faltam} para lotar, e cada um vale ${brl(mensalidade)} por mês. O problema não é espaço, é captação e retenção — e é aí que o FlowFight trabalha por você.`;
  }
}
