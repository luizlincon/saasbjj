// Cupom de MESES PAGOS (só cadastro interno): grava as N parcelas de cortesia de uma matrícula recém-criada. Só servidor.
// Regras e porquês: ver `src/lib/cupom-meses.ts`.
import { planejarMesesPagos } from "@/lib/cupom-meses";
import { rotuloCompetencia } from "@/lib/mensalidades";
import { liberarCupom, reservarCupom, vincularUsoCupom } from "@/services/cupom.server";

type Admin = any;

export interface EntradaMesesPagos {
  cupomId: string;
  codigo: string;
  meses: number;
  /** CPF (só dígitos) do pagador: um uso por CPF. */
  cpf: string;
  /** Quantas vezes este CPF pode usar o cupom (padrão 1). */
  maxPorCpf?: number | undefined;
  enrollmentId: string;
  studentId: string;
  /** Vencimento da 1ª mensalidade (AAAA-MM-DD). */
  primeiroVencimento: string;
  diaVencimento: number;
  /** Forma de pagamento da matrícula (vale para as cobranças futuras do Asaas). */
  formaDePagamento: string;
  usuarioId: string;
  observacoes?: string | undefined;
  agora?: Date | undefined;
}

export type ResultadoMesesPagos =
  | { ok: true; chargeId: string; meses: number; primeiraCobrancaAsaas: string }
  | { ok: false; erro: string; /** As parcelas já existem: a matrícula não deve ser refeita. */ parcelasCriadas: boolean };

/**
 * 1. Reserva o cupom (um uso por CPF, limite atômico). Falha aqui: nada foi gravado.
 * 2. Grava TODAS as parcelas num único INSERT (ou entram todas ou nenhuma). Falha aqui: a vaga do cupom volta e o erro sobe.
 * 3. Liga o uso à matrícula e ativa o aluno pela 1ª parcela (a ativação a paga e dispara boas-vindas). Falha aqui: as parcelas já
 *    existem, então a reserva do cupom NÃO volta e o resultado diz `parcelasCriadas: true`.
 * A 1ª parcela nasce `pendente` só para a ativação marcá-la como paga; as demais já nascem pagas. Todas valem R$ 0,00: promoção
 * não soma no caixa nem no faturamento. Nada vai ao Asaas.
 */
export async function concederMesesPagos(
  admin: Admin,
  e: EntradaMesesPagos,
  ativar: (chargeId: string) => Promise<unknown>,
): Promise<ResultadoMesesPagos> {
  const plano = planejarMesesPagos(e.primeiroVencimento, e.diaVencimento, e.meses);

  const reserva = await reservarCupom(admin, { cupomId: e.cupomId, cpf: e.cpf, valorDesconto: 0, ...(e.maxPorCpf ? { maxPorCpf: e.maxPorCpf } : {}) });
  if (!reserva.ok) throw new Error(reserva.erro);

  const agora = (e.agora ?? new Date()).toISOString();
  const nota = `Promoção ${e.codigo}: ${e.meses} ${e.meses === 1 ? "mês pago" : "meses pagos"}. A cobrança pelo Asaas começa em ${plano.primeiraCobrancaAsaas
    .split("-")
    .reverse()
    .join("/")}.${e.observacoes ? ` ${e.observacoes}` : ""}`;

  const { data: parcelas, error } = await admin
    .from("charges")
    .insert(
      plano.vencimentos.map((due, i) => ({
        student_id: e.studentId,
        enrollment_id: e.enrollmentId,
        amount: 0,
        paid_amount: i === 0 ? null : 0,
        paid_at: i === 0 ? null : agora,
        due_date: due,
        status: i === 0 ? "pendente" : "pago",
        payment_method: e.formaDePagamento,
        description: `Mensalidade ${rotuloCompetencia(due)} - Promoção ${e.codigo} (${i + 1}/${e.meses})`,
        origin: "admin",
        created_by: e.usuarioId,
        notes: nota,
        payment_log: { promocao_meses_pagos: true, cupom: e.codigo, parcela: i + 1, de: e.meses },
      })),
    )
    .select("id, due_date");
  const primeira = [...((parcelas ?? []) as Array<{ id: string; due_date: string }>)].sort((a, b) => a.due_date.localeCompare(b.due_date))[0];
  if (error || !primeira || (parcelas ?? []).length !== plano.vencimentos.length) {
    await liberarCupom(admin, { cupomId: e.cupomId, usoId: reserva.usoId }).catch((err) => console.error("[cupom-meses] não devolvi o cupom:", err));
    throw error ?? new Error("As parcelas do cupom não foram gravadas por inteiro.");
  }

  await vincularUsoCupom(admin, reserva.usoId, e.enrollmentId).catch((err) => console.error("[cupom-meses] não liguei o uso à matrícula:", err));
  try {
    await ativar(primeira.id);
  } catch (err) {
    console.error("[cupom-meses] parcelas criadas, mas a ativação falhou:", err);
    return {
      ok: false,
      parcelasCriadas: true,
      erro: "As parcelas do cupom foram criadas, mas não consegui ativar o aluno. Não refaça a matrícula: abra a ficha do aluno.",
    };
  }
  return { ok: true, chargeId: primeira.id, meses: e.meses, primeiraCobrancaAsaas: plano.primeiraCobrancaAsaas };
}
