import type { AsaasClient } from "@/lib/payments/asaas.server";
import { brtParts } from "@/lib/brt";
import { calcularDesconto, valorCheio, type ModoDesconto } from "@/lib/desconto-matricula";
import { reprogramarCobrancasFuturas } from "./forma-pagamento.server";

/**
 * Desconto interno na matrícula (só administração, pela ficha do aluno). `monthly_amount` continua sendo o valor COBRADO; o desconto
 * fica em `desconto_mensal` (cheio = cobrado + desconto). As cobranças em aberto são recriadas com o valor novo (o gerador de
 * mensalidades as refaz em até 15 min); pagas, vencidas e taxa de matrícula não mudam.
 */

type Admin = any;

export class DescontoError extends Error {}

const STATUS_COM_VALOR = ["ativa", "pendente", "suspensa"];
const SEM_MIGRATION = "O desconto ainda não está disponível: falta aplicar a atualização do banco (migration de desconto).";

const colunaAusente = (e: unknown) => (e as { code?: string } | null)?.code === "42703";

export interface DescontoDaMatricula {
  disponivel: boolean;
  matriculaId: string;
  mensal: number;
  desconto: number;
  cheio: number;
  motivo: string | null;
  definidoEm: string | null;
  podeAplicar: boolean;
}

async function carregar(admin: Admin, matriculaId: string) {
  const { data: base, error } = await admin.from("enrollments").select("id, status, monthly_amount").eq("id", matriculaId).maybeSingle();
  if (error) throw error;
  if (!base) throw new DescontoError("Matrícula não encontrada.");
  const { data: extra, error: eExtra } = await admin.from("enrollments").select("desconto_mensal, desconto_motivo, desconto_em").eq("id", matriculaId).maybeSingle();
  if (eExtra && !colunaAusente(eExtra)) throw eExtra;
  return { base: base as Record<string, any>, extra: eExtra ? null : ((extra ?? {}) as Record<string, any>) };
}

/** O que a ficha mostra. Sem a migration devolve `disponivel: false` (a tela esconde o botão em vez de quebrar). */
export async function lerDescontoDaMatricula(admin: Admin, matriculaId: string): Promise<DescontoDaMatricula> {
  const { base, extra } = await carregar(admin, matriculaId);
  const mensal = Number(base["monthly_amount"]);
  const desconto = Number(extra?.["desconto_mensal"] ?? 0);
  return {
    disponivel: extra !== null,
    matriculaId,
    mensal,
    desconto,
    cheio: valorCheio(mensal, desconto),
    motivo: (extra?.["desconto_motivo"] as string | null) ?? null,
    definidoEm: (extra?.["desconto_em"] as string | null) ?? null,
    podeAplicar: extra !== null && STATUS_COM_VALOR.includes(String(base["status"])) && mensal > 0,
  };
}

export interface PedidoDesconto {
  ator: string;
  matriculaId: string;
  modo: ModoDesconto;
  quantia: number;
  motivo: string | null;
  /** Recria as cobranças em aberto com o valor novo (só em matrícula ativa). */
  recriarEmAberto: boolean;
}

export async function aplicarDesconto(admin: Admin, asaas: Pick<typeof AsaasClient, "deletePayment">, p: PedidoDesconto) {
  const { base, extra } = await carregar(admin, p.matriculaId);
  if (extra === null) throw new DescontoError(SEM_MIGRATION);
  if (!STATUS_COM_VALOR.includes(String(base["status"]))) throw new DescontoError("Só dá para dar desconto em matrícula ativa, pendente ou suspensa.");

  const mensalAtual = Number(base["monthly_amount"]);
  const descontoAtual = Number(extra["desconto_mensal"] ?? 0);
  const calc = calcularDesconto({ mensalAtual, descontoAtual, modo: p.modo, quantia: p.quantia });
  if (!calc.ok) throw new DescontoError(calc.motivo);

  // Trava otimista: se outro administrador (ou um reajuste) mudou o valor no meio, nada é gravado.
  const { data: gravou, error } = await admin
    .from("enrollments")
    .update({
      monthly_amount: calc.novoMensal,
      desconto_mensal: calc.desconto,
      desconto_motivo: p.motivo?.trim() ? p.motivo.trim().slice(0, 200) : null,
      desconto_por: p.ator,
      desconto_em: new Date().toISOString(),
    })
    .eq("id", p.matriculaId)
    .eq("monthly_amount", mensalAtual)
    .select("id");
  if (error) {
    if (colunaAusente(error)) throw new DescontoError(SEM_MIGRATION);
    throw error;
  }
  if (!gravou || gravou.length === 0) throw new DescontoError("O valor da matrícula mudou enquanto você editava. Abra a ficha de novo e repita.");
  console.info("[desconto] matrícula", p.matriculaId, "valor", mensalAtual, "->", calc.novoMensal, "desconto", calc.desconto, "por", p.ator);

  let retiradas = 0;
  // Só a matrícula ATIVA tem o gerador para recriar as cobranças; em pendente/suspensa apagar deixaria o aluno sem cobrança.
  if (p.recriarEmAberto && base["status"] === "ativa") {
    retiradas = (await reprogramarCobrancasFuturas(admin, asaas, p.matriculaId, brtParts(new Date()).todayISO)).retiradas;
  }
  return { cheio: calc.cheio, desconto: calc.desconto, novoMensal: calc.novoMensal, cobrancasRecriadas: retiradas };
}
