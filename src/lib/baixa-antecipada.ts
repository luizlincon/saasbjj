/**
 * Baixa de VÁRIOS meses de uma vez (o aluno pagou 6 ou 12 meses adiantado FORA do Asaas: cartão na maquininha, PIX direto,
 * dinheiro). Regras puras: nada de banco, Asaas nem relógio.
 *
 * Quais meses entram: as mensalidades EM ABERTO da matrícula, da mais antiga para a mais nova, e, se ainda faltar, os meses
 * que o sistema ainda não criou (continuam depois do último vencimento já gravado, no dia de vencimento da matrícula). Um mês
 * que já existe em aberto é encerrado (no Asaas também); um mês que ainda não existe é só REGISTRADO como pago, sem criar
 * cobrança no Asaas (não há o que cobrar). O que já está pago, cancelado ou é taxa/produto nunca é tocado.
 */
import { PREFIXO_TAXA_MATRICULA } from "@/lib/billing";
import { MARCA_QR_PIX_AUTOMATICO } from "@/lib/pix-automatico";
import { proximoVencimento } from "@/lib/mensalidades";

export const MESES_MINIMO = 1;
/** Um ano inteiro. Mais que isso exige decisão separada (reajuste de plano, fim de contrato). */
export const MESES_MAXIMO = 12;

export class BaixaAntecipadaError extends Error {}

export interface CobrancaDaMatricula {
  id: string;
  due_date: string;
  status: string;
  amount: number;
  product_id?: string | null;
  description?: string | null;
  notes?: string | null;
  cancelada_por_trava?: boolean | null;
  /** Está dentro de um PIX único aberto (pagamento agrupado). */
  em_grupo?: boolean;
}

export interface AlvoDaBaixa {
  /** `YYYY-MM-DD`. */
  dueDate: string;
  /** Cobrança que já existe em aberto; `null` = mês que o sistema ainda não criou (será registrado como pago). */
  chargeId: string | null;
  amount: number;
}

export interface PlanoDaBaixa {
  alvos: AlvoDaBaixa[];
  /** Meses que não couberam porque a matrícula termina antes. */
  cortadosPeloFim: number;
}

export interface EntradaDoPlano {
  cobrancas: CobrancaDaMatricula[];
  diaVencimento: number;
  valorMensal: number;
  meses: number;
  /** `YYYY-MM-DD` ou nulo. */
  fimDaMatricula?: string | null;
}

const ABERTAS = ["pendente", "vencido"];

const ehTaxa = (c: CobrancaDaMatricula) => (c.description ?? "").startsWith(PREFIXO_TAXA_MATRICULA);
/** Mensalidade de verdade: sem produto e sem a taxa de matrícula. */
const ehMensalidade = (c: CobrancaDaMatricula) => !c.product_id && !ehTaxa(c);

export function validarMeses(meses: unknown): number {
  if (typeof meses !== "number" || !Number.isInteger(meses) || meses < MESES_MINIMO || meses > MESES_MAXIMO) {
    throw new BaixaAntecipadaError(`Escolha de ${MESES_MINIMO} a ${MESES_MAXIMO} meses.`);
  }
  return meses;
}

export function planejarBaixaDeMeses(e: EntradaDoPlano): PlanoDaBaixa {
  const meses = validarMeses(e.meses);
  if (!(e.valorMensal > 0)) throw new BaixaAntecipadaError("Esta matrícula não tem valor de mensalidade (cortesia): não há o que dar baixa.");
  if (!Number.isInteger(e.diaVencimento) || e.diaVencimento < 1 || e.diaVencimento > 31) {
    throw new BaixaAntecipadaError("Dia de vencimento da matrícula inválido.");
  }

  const abertas = e.cobrancas
    .filter((c) => ehMensalidade(c) && ABERTAS.includes(c.status) && !c.cancelada_por_trava)
    .sort((a, b) => a.due_date.localeCompare(b.due_date));

  const alvos: AlvoDaBaixa[] = [];
  for (const c of abertas) {
    if (alvos.length >= meses) break;
    // Estas duas não se baixam por aqui: a cobrança está presa a outro pagamento. Melhor recusar tudo do que baixar pela metade.
    if (c.em_grupo) {
      throw new BaixaAntecipadaError("Há mensalidade dentro de um PIX único aberto. Desfaça o PIX único antes de dar baixa em vários meses.");
    }
    if ((c.notes ?? "").includes(MARCA_QR_PIX_AUTOMATICO)) {
      throw new BaixaAntecipadaError("Há mensalidade ligada ao QR do Pix Automático. Resolva a autorização antes de dar baixa em vários meses.");
    }
    alvos.push({ dueDate: c.due_date, chargeId: c.id, amount: Number(c.amount) });
  }

  // Meses ainda não criados: seguem depois do ÚLTIMO vencimento gravado (qualquer situação, como o gerador faz).
  let cortadosPeloFim = 0;
  if (alvos.length < meses) {
    const doGerador = e.cobrancas.filter((c) => ehMensalidade(c) && !c.cancelada_por_trava);
    let ultimo = doGerador.map((c) => c.due_date).sort().at(-1);
    if (!ultimo) throw new BaixaAntecipadaError("A matrícula ainda não tem a primeira cobrança: não dá para continuar a sequência de meses.");
    while (alvos.length < meses) {
      ultimo = proximoVencimento(ultimo, e.diaVencimento, 1);
      if (e.fimDaMatricula && ultimo > e.fimDaMatricula) {
        cortadosPeloFim = meses - alvos.length;
        break;
      }
      alvos.push({ dueDate: ultimo, chargeId: null, amount: e.valorMensal });
    }
  }

  if (alvos.length === 0) throw new BaixaAntecipadaError("Não há meses para dar baixa nesta matrícula.");
  return { alvos, cortadosPeloFim };
}

/** Soma em centavos, sem erro de ponto flutuante. */
export function totalDosAlvos(alvos: AlvoDaBaixa[]): number {
  return alvos.reduce((s, a) => s + Math.round(a.amount * 100), 0) / 100;
}

/** Assinatura dos meses mostrados ao usuário: o servidor só executa se, na hora de gravar, o plano continuar igual. */
export function assinaturaDosAlvos(alvos: AlvoDaBaixa[]): string {
  return alvos.map((a) => `${a.dueDate}:${a.chargeId ?? "novo"}`).join("|");
}
