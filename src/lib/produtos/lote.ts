import { brtParts } from "@/lib/brt";
import { money } from "@/lib/format";

/** Lógica pura da cobrança de produto em massa (validação, formatação, rótulos). */

export const LIMITE_ALUNOS_POR_LOTE = 200;

export type StatusCobrancaAluno =
  "cobrado" | "ja_cobrado" | "sem_matricula_ativa" | "sem_cpf" | "erro";

export type MotivoLoteInvalido =
  "sem_alunos" | "lote_grande" | "vencimento_invalido" | "vencimento_passado";

export type ValidacaoLote =
  { ok: true } | { ok: false; motivo: MotivoLoteInvalido; mensagem: string };

export function dataISOValida(texto: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto);
  if (!m) return false;
  const [ano, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  return d.getUTCFullYear() === ano && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia;
}

/**
 * Confere a seleção e o vencimento antes de cobrar. "Hoje" é o dia civil em Brasília (nunca o do servidor):
 * vencimento de hoje vale; de ontem não.
 */
export function validarCobrancaEmMassa(entrada: {
  quantidade: number;
  vencimento: string;
  agora?: Date | undefined;
}): ValidacaoLote {
  if (entrada.quantidade < 1) {
    return { ok: false, motivo: "sem_alunos", mensagem: "Selecione pelo menos um aluno." };
  }
  if (entrada.quantidade > LIMITE_ALUNOS_POR_LOTE) {
    return {
      ok: false,
      motivo: "lote_grande",
      mensagem: `No máximo ${LIMITE_ALUNOS_POR_LOTE} alunos por lote (selecionados: ${entrada.quantidade}).`,
    };
  }
  if (!dataISOValida(entrada.vencimento)) {
    return { ok: false, motivo: "vencimento_invalido", mensagem: "Informe um vencimento válido." };
  }
  // Datas ISO (AAAA-MM-DD) comparam corretamente como texto.
  if (entrada.vencimento < brtParts(entrada.agora ?? new Date()).todayISO) {
    return {
      ok: false,
      motivo: "vencimento_passado",
      mensagem: "O vencimento não pode ser anterior a hoje.",
    };
  }
  return { ok: true };
}

/** `R$ 150,00` com espaço comum (o formatador do navegador usa espaço sem quebra, ruim em mensagem de WhatsApp). */
export function valorParaAviso(valor: number | string): string {
  return money(valor).split(String.fromCharCode(160)).join(" ");
}

/** `2026-11-10` -> `10/11/2026`, por texto (sem `Date`, logo sem depender do fuso). */
export function dataBR(iso: string): string {
  const [ano, mes, dia] = iso.split("-");
  return `${dia}/${mes}/${ano}`;
}

/** Total do lote em reais, arredondado em centavos (evita 0,1 × 3 = 0,30000000000000004). */
export function totalDoLote(quantidade: number, valor: number): number {
  return Math.round(quantidade * valor * 100) / 100;
}

/**
 * Lê o valor digitado em reais: `150`, `150,50`, `1.234,56`, `R$ 99,90`, `150.00`. Devolve `null` se não for um
 * valor positivo com no máximo 2 casas decimais.
 */
export function lerValor(texto: string): number | null {
  const limpo = texto.replace(/R\$/gi, "").replace(/\s+/g, "");
  let normalizado: string;
  if (limpo.includes(",")) {
    // vírgula = decimal; pontos antes dela são separador de milhar
    normalizado = limpo.replace(/\./g, "").replace(",", ".");
  } else {
    normalizado = limpo;
  }
  if (!/^\d+(\.\d{1,2})?$/.test(normalizado)) return null;
  const valor = Number(normalizado);
  return valor > 0 ? valor : null;
}

const ROTULOS: Record<StatusCobrancaAluno, string> = {
  cobrado: "Cobrado",
  ja_cobrado: "Já cobrado",
  sem_matricula_ativa: "Sem matrícula ativa",
  sem_cpf: "Sem CPF do pagador",
  erro: "Erro",
};

export function rotuloStatusCobranca(status: StatusCobrancaAluno): string {
  return ROTULOS[status];
}
