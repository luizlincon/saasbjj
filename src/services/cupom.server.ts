// Cupom de desconto da matrícula (só a 1ª mensalidade). Só servidor. O valor do desconto é SEMPRE calculado aqui: o navegador
// só manda o código.
import { aplicarCupom, descricaoCupom, motivoCupomInvalido, normalizarCodigo, type CupomRegra } from "@/lib/cupom";

type Admin = any;

export type ConsultaCupom =
  | { ok: true; cupomId: string; codigo: string; desconto: number; total: number; descricao: string }
  | { ok: false; erro: string };

const SOMENTE_DIGITOS = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");

/** Confere o código e calcula o desconto. Não reserva nada (isso é `reservarCupom`, no momento de cobrar). */
export async function consultarCupom(
  admin: Admin,
  args: { codigo: string | null | undefined; mensalidade: number; taxa: number; hoje: string; cpf?: string | null },
): Promise<ConsultaCupom> {
  const codigo = normalizarCodigo(args.codigo);
  if (!codigo) return { ok: false, erro: "Cupom inválido." };
  const { data } = await admin
    .from("cupons")
    .select("id, codigo, tipo, valor, ativo, validade_ate, limite_usos, usos")
    .eq("codigo", codigo)
    .maybeSingle();
  // Mesma mensagem para "não existe": ninguém descobre códigos por tentativa.
  if (!data) return { ok: false, erro: "Cupom não encontrado." };
  const c = data as CupomRegra & { id: string; codigo: string };
  const motivo = motivoCupomInvalido({ ...c, valor: Number(c.valor) }, args.hoje);
  if (motivo) return { ok: false, erro: motivo };

  const cpf = SOMENTE_DIGITOS(args.cpf);
  if (cpf) {
    const { data: uso } = await admin.from("cupom_usos").select("id").eq("cupom_id", c.id).eq("cpf", cpf).maybeSingle();
    if (uso) return { ok: false, erro: "Este cupom já foi usado neste CPF." };
  }
  const { desconto, total } = aplicarCupom({ tipo: c.tipo, valor: Number(c.valor) }, args.mensalidade, args.taxa);
  if (desconto <= 0) return { ok: false, erro: "Este cupom não gera desconto neste plano." };
  return { ok: true, cupomId: c.id, codigo: c.codigo, desconto, total, descricao: descricaoCupom({ tipo: c.tipo, valor: Number(c.valor) }) };
}

export type ReservaCupom = { ok: true; usoId: string } | { ok: false; erro: string };

/**
 * Reserva o cupom para ESTE CPF: registra o uso (um por CPF) e tira uma vaga do limite de forma atômica. Se algo falhar
 * depois, `liberarCupom` devolve a vaga e apaga o uso.
 */
export async function reservarCupom(admin: Admin, args: { cupomId: string; cpf: string; valorDesconto: number }): Promise<ReservaCupom> {
  const cpf = SOMENTE_DIGITOS(args.cpf);
  const { data: uso, error } = await admin
    .from("cupom_usos")
    .insert({ cupom_id: args.cupomId, cpf, valor_desconto: args.valorDesconto })
    .select("id")
    .single();
  if (error) {
    if ((error as { code?: string }).code === "23505") return { ok: false, erro: "Este cupom já foi usado neste CPF." };
    throw error;
  }
  const { data: reservou, error: erroRpc } = await admin.rpc("reservar_cupom", { _id: args.cupomId });
  if (erroRpc || reservou !== true) {
    await admin.from("cupom_usos").delete().eq("id", uso.id);
    if (erroRpc) throw erroRpc;
    return { ok: false, erro: "Este cupom não está mais disponível." };
  }
  return { ok: true, usoId: uso.id as string };
}

export async function vincularUsoCupom(admin: Admin, usoId: string, enrollmentId: string): Promise<void> {
  await admin.from("cupom_usos").update({ enrollment_id: enrollmentId }).eq("id", usoId);
}

/** Desfaz a reserva (cobrança não criada): a vaga volta e o CPF pode tentar de novo. */
export async function liberarCupom(admin: Admin, args: { cupomId: string; usoId: string }): Promise<void> {
  await admin.from("cupom_usos").delete().eq("id", args.usoId);
  await admin.rpc("devolver_cupom", { _id: args.cupomId });
}
