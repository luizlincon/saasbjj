// Regras puras de planos e limites do SaaS (fase 5). Nada aqui fala com o banco.
import { academiaSomenteLeitura, type Academia } from "@/lib/academia";

export interface PlanoSaas {
  codigo: string;
  nome: string;
  precoCentavos: number;
  /** null = ilimitado */
  limiteAlunos: number | null;
}

/** Limite de alunos durante o teste grátis (sem plano contratado). */
export const LIMITE_ALUNOS_NO_TRIAL = 50;

/**
 * Limite efetivo de alunos da academia.
 * - com plano: o do plano (null = ilimitado);
 * - em trial sem plano: LIMITE_ALUNOS_NO_TRIAL;
 * - ativa sem plano (ex.: academia nº 1, cortesia do dono): sem limite.
 */
export function limiteDeAlunos(academia: Pick<Academia, "status">, plano: Pick<PlanoSaas, "limiteAlunos"> | null): number | null {
  if (plano) return plano.limiteAlunos;
  return academia.status === "trial" ? LIMITE_ALUNOS_NO_TRIAL : null;
}

export type VagaDeAluno = { ok: true } | { ok: false; motivo: "somente_leitura" | "limite" | "sem_contexto"; mensagem: string; limite?: number };

export function verificarVagaDeAluno(
  academia: Pick<Academia, "status" | "trialAte">,
  plano: Pick<PlanoSaas, "limiteAlunos"> | null,
  alunosAtuais: number,
  agora: Date = new Date(),
): VagaDeAluno {
  if (academiaSomenteLeitura(academia, agora)) {
    return { ok: false, motivo: "somente_leitura", mensagem: "A conta da academia está em modo somente leitura. Regularize a assinatura para cadastrar alunos." };
  }
  const limite = limiteDeAlunos(academia, plano);
  if (limite !== null && alunosAtuais >= limite) {
    return { ok: false, motivo: "limite", limite, mensagem: `O limite de ${limite} alunos do plano foi atingido. Faça upgrade para cadastrar mais.` };
  }
  return { ok: true };
}

/** Dias inteiros que faltam do teste grátis (0 se acabou; null se não está em trial ou não tem prazo). */
export function diasRestantesDoTrial(academia: Pick<Academia, "status" | "trialAte">, agora: Date = new Date()): number | null {
  if (academia.status !== "trial" || !academia.trialAte) return null;
  const ms = new Date(academia.trialAte).getTime() - agora.getTime();
  return ms <= 0 ? 0 : Math.ceil(ms / 86_400_000);
}

export type AvisoDeCobranca = { nivel: "info" | "alerta" | "bloqueio"; texto: string } | null;

/** Faixa mostrada no painel da academia. */
export function avisoDeCobranca(academia: Pick<Academia, "status" | "trialAte">, agora: Date = new Date()): AvisoDeCobranca {
  if (academia.status === "inadimplente") return { nivel: "alerta", texto: "Há uma cobrança da assinatura em atraso. Regularize para evitar a suspensão da conta." };
  if (academia.status === "suspensa") return { nivel: "bloqueio", texto: "Conta suspensa por falta de pagamento: somente leitura. Seus dados estão preservados." };
  if (academia.status === "cancelada") return { nivel: "bloqueio", texto: "Assinatura cancelada: somente leitura." };
  if (academia.status === "trial") {
    const dias = diasRestantesDoTrial(academia, agora);
    if (dias === null) return null;
    if (dias === 0) return { nivel: "bloqueio", texto: "O teste grátis terminou. Escolha um plano para continuar usando." };
    return { nivel: dias <= 3 ? "alerta" : "info", texto: `Teste grátis: ${dias} ${dias === 1 ? "dia restante" : "dias restantes"}.` };
  }
  return null;
}
