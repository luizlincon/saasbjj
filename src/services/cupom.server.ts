// Cupom de desconto da matrícula (só a 1ª mensalidade). Só servidor. O valor do desconto é SEMPRE calculado aqui: o navegador
// só manda o código.
import { aplicarCupom, descricaoCupom, motivoCupomInvalido, normalizarCodigo, usosPorCpf, type CupomRegra } from "@/lib/cupom";

type Admin = any;

export type ConsultaCupom =
  | { ok: true; cupomId: string; codigo: string; desconto: number; total: number; descricao: string; maxPorCpf: number }
  | { ok: false; erro: string };

const SOMENTE_DIGITOS = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");

/** Quantas vezes este CPF já usou o cupom. */
async function usosDoCpf(admin: Admin, cupomId: string, cpf: string): Promise<number> {
  const { data } = await admin.from("cupom_usos").select("id").eq("cupom_id", cupomId).eq("cpf", cpf);
  return Array.isArray(data) ? data.length : data ? 1 : 0;
}

const MSG_CPF_JA_USOU = (max: number) => (max > 1 ? `Este CPF já usou este cupom ${max} vezes (o limite).` : "Este cupom já foi usado neste CPF.");

/** Confere o código e calcula o desconto. Não reserva nada (isso é `reservarCupom`, no momento de cobrar). */
export async function consultarCupom(
  admin: Admin,
  args: { codigo: string | null | undefined; mensalidade: number; taxa: number; hoje: string; cpf?: string | null },
): Promise<ConsultaCupom> {
  const codigo = normalizarCodigo(args.codigo);
  if (!codigo) return { ok: false, erro: "Cupom inválido." };
  const { data } = await admin
    .from("cupons")
    .select("*")
    .eq("codigo", codigo)
    .maybeSingle();
  // Mesma mensagem para "não existe": ninguém descobre códigos por tentativa.
  if (!data) return { ok: false, erro: "Cupom não encontrado." };
  const c = data as CupomRegra & { id: string; codigo: string };
  // Cupom de meses pagos é só do cadastro interno: a matrícula pública finge que ele não existe (ninguém ganha meses por conta própria).
  if (c.tipo === "meses_pagos") return { ok: false, erro: "Cupom não encontrado." };
  const motivo = motivoCupomInvalido({ ...c, valor: Number(c.valor) }, args.hoje);
  if (motivo) return { ok: false, erro: motivo };

  const cpf = SOMENTE_DIGITOS(args.cpf);
  if (cpf) {
    if ((await usosDoCpf(admin, c.id, cpf)) >= usosPorCpf((data as { max_usos_por_cpf?: unknown }).max_usos_por_cpf)) {
      return { ok: false, erro: MSG_CPF_JA_USOU(usosPorCpf((data as { max_usos_por_cpf?: unknown }).max_usos_por_cpf)) };
    }
  }
  const { desconto, total } = aplicarCupom({ tipo: c.tipo, valor: Number(c.valor) }, args.mensalidade, args.taxa);
  if (desconto <= 0) return { ok: false, erro: "Este cupom não gera desconto neste plano." };
  return { ok: true, cupomId: c.id, codigo: c.codigo, desconto, total, descricao: descricaoCupom({ tipo: c.tipo, valor: Number(c.valor) }), maxPorCpf: usosPorCpf((data as { max_usos_por_cpf?: unknown }).max_usos_por_cpf) };
}

export type ConsultaCupomMeses =
  | { ok: true; cupomId: string; codigo: string; meses: number; maxPorCpf: number }
  | { ok: false; erro: string };

/** Cupom de MESES PAGOS (só cadastro interno): confere o código, a validade, o limite e se este CPF já usou. Não reserva nada. */
export async function consultarCupomMeses(
  admin: Admin,
  args: { codigo: string | null | undefined; hoje: string; cpf: string | null | undefined },
): Promise<ConsultaCupomMeses> {
  const codigo = normalizarCodigo(args.codigo);
  if (!codigo) return { ok: false, erro: "Cupom inválido." };
  const { data } = await admin
    .from("cupons")
    .select("*")
    .eq("codigo", codigo)
    .maybeSingle();
  if (!data || data.tipo !== "meses_pagos") return { ok: false, erro: "Cupom não encontrado." };
  const c = data as CupomRegra & { id: string; codigo: string };
  const motivo = motivoCupomInvalido({ ...c, valor: Number(c.valor) }, args.hoje);
  if (motivo) return { ok: false, erro: motivo };
  const meses = Number(c.valor);
  if (!Number.isInteger(meses) || meses < 1 || meses > 12) return { ok: false, erro: "Cupom com número de meses inválido." };
  const cpf = SOMENTE_DIGITOS(args.cpf);
  if (cpf.length !== 11) return { ok: false, erro: "Informe o CPF do pagador para usar este cupom." };
  const maxPorCpf = usosPorCpf((data as { max_usos_por_cpf?: unknown }).max_usos_por_cpf);
  if ((await usosDoCpf(admin, c.id, cpf)) >= maxPorCpf) return { ok: false, erro: MSG_CPF_JA_USOU(maxPorCpf) };
  return { ok: true, cupomId: c.id, codigo: c.codigo, meses, maxPorCpf };
}

export type ReservaCupom = { ok: true; usoId: string } | { ok: false; erro: string };

/**
 * Reserva o cupom para ESTE CPF: registra o uso e tira uma vaga do limite de forma atômica. Cada uso do mesmo CPF ganha um
 * número (1, 2, ...) e o índice único (cupom, cpf, número) é quem barra passar de `maxPorCpf`, mesmo com cadastros simultâneos.
 * Com `maxPorCpf` = 1 (padrão) nada muda em relação ao comportamento antigo. Se algo falhar depois, `liberarCupom` devolve a vaga.
 */
export async function reservarCupom(
  admin: Admin,
  args: { cupomId: string; cpf: string; valorDesconto: number; maxPorCpf?: number },
): Promise<ReservaCupom> {
  const cpf = SOMENTE_DIGITOS(args.cpf);
  const max = usosPorCpf(args.maxPorCpf ?? 1);
  let uso: { id: string } | null = null;
  for (let numero = 1; numero <= max && !uso; numero++) {
    const linha: Record<string, unknown> = { cupom_id: args.cupomId, cpf, valor_desconto: args.valorDesconto };
    // O número 1 é o padrão da coluna: não enviar mantém o caminho antigo intacto (e funciona antes da migration).
    if (numero > 1) linha["uso_numero"] = numero;
    const { data, error } = await admin.from("cupom_usos").insert(linha).select("id").single();
    if (!error) {
      uso = data as { id: string };
    } else if ((error as { code?: string }).code !== "23505") {
      throw error;
    }
  }
  if (!uso) return { ok: false, erro: MSG_CPF_JA_USOU(max) };
  const { data: reservou, error: erroRpc } = await admin.rpc("reservar_cupom", { _id: args.cupomId });
  if (erroRpc || reservou !== true) {
    await admin.from("cupom_usos").delete().eq("id", uso.id);
    if (erroRpc) throw erroRpc;
    return { ok: false, erro: "Este cupom não está mais disponível." };
  }
  return { ok: true, usoId: uso.id };
}

export async function vincularUsoCupom(admin: Admin, usoId: string, enrollmentId: string): Promise<void> {
  await admin.from("cupom_usos").update({ enrollment_id: enrollmentId }).eq("id", usoId);
}

/** Desfaz a reserva (cobrança não criada): a vaga volta e o CPF pode tentar de novo. */
export async function liberarCupom(admin: Admin, args: { cupomId: string; usoId: string }): Promise<void> {
  await admin.from("cupom_usos").delete().eq("id", args.usoId);
  await admin.rpc("devolver_cupom", { _id: args.cupomId });
}
