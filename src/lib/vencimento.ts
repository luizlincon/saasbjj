/**
 * Mudança de vencimento de uma mensalidade (administração). Regras puras: nada de banco, Asaas nem relógio.
 *
 * Por que há travas: o gerador calcula o PRÓXIMO vencimento a partir do último já gravado + `due_day` da matrícula (mês seguinte).
 * Se uma cobrança mudasse de mês, o gerador pularia um mês (ou criaria dois no mesmo). Por isso a data nova fica SEMPRE no mês da
 * própria mensalidade; só o dia muda. Para "daqui para frente", muda-se também o `due_day` e as mensalidades futuras já criadas
 * (ex.: as 12 do anual) ganham o dia novo, cada uma no seu mês.
 */
import { diasEntre } from "@/lib/mensalidades";
import { MARCA_QR_PIX_AUTOMATICO } from "@/lib/pix-automatico";

export type EscopoVencimento = "so_esta" | "esta_e_futuras";

export interface MensalidadeParaVencimento {
  id: string;
  due_date: string;
  status: string;
  /** Cobrança de produto avulso (não é mensalidade). */
  product_id?: string | null;
  description?: string | null;
  notes?: string | null;
  /** Está dentro de um PIX único aberto. */
  em_grupo?: boolean;
}

export interface AlvoVencimento {
  id: string;
  de: string;
  para: string;
}

export interface PlanoVencimento {
  /** Dia de vencimento que a matrícula passa a ter (só quando o escopo inclui as futuras). */
  novoDia: number | null;
  /** A cobrança escolhida vem primeiro; depois, as futuras que serão movidas. */
  alvos: AlvoVencimento[];
  /** Futuras que NÃO serão movidas, com o motivo (ficam como estão). */
  puladas: { id: string; due_date: string; motivo: string }[];
}

export class VencimentoError extends Error {}

const ABERTAS = ["pendente", "vencido"];
const DATA = /^\d{4}-\d{2}-\d{2}$/;

function dataValida(iso: string): boolean {
  if (!DATA.test(iso)) return false;
  const [a, m, d] = iso.split("-").map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(a, m - 1, d));
  return dt.getUTCFullYear() === a && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

const mesDe = (iso: string) => iso.slice(0, 7);

function ultimoDiaDoMes(iso: string): number {
  const [a, m] = iso.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(a, m, 0)).getUTCDate();
}

/** Mesmo mês de `iso`, com o dia pedido (limitado ao último dia do mês: dia 28 existe em todo mês). */
export function comODia(iso: string, dia: number): string {
  const d = Math.min(dia, ultimoDiaDoMes(iso));
  return `${iso.slice(0, 8)}${String(d).padStart(2, "0")}`;
}

/** O QR Code do Pix Automático paga ESTA cobrança pela autorização: a data dela não se mexe. */
const MARCA_QR = MARCA_QR_PIX_AUTOMATICO;

/**
 * Monta o que será alterado ou recusa com uma mensagem clara.
 * `irmas` são TODAS as mensalidades da matrícula (qualquer situação, sem as canceladas), inclusive a própria.
 */
export function planejarMudancaDeVencimento(args: {
  cobranca: MensalidadeParaVencimento;
  irmas: MensalidadeParaVencimento[];
  novaData: string;
  escopo: EscopoVencimento;
  hoje: string;
  /** Prefixo da descrição da taxa de matrícula (não é mensalidade). */
  prefixoTaxa: string;
  /** Fim do contrato da matrícula (`end_date`): o gerador nunca cria vencimento depois dele, e esta mudança também não. */
  fimContrato?: string | null;
}): PlanoVencimento {
  const { cobranca, irmas, novaData, escopo, hoje, prefixoTaxa, fimContrato } = args;

  if (cobranca.product_id) throw new VencimentoError("Só mensalidade muda de vencimento (esta é cobrança de produto).");
  if ((cobranca.description ?? "").startsWith(prefixoTaxa)) throw new VencimentoError("A taxa de matrícula não muda de vencimento por aqui.");
  if (!ABERTAS.includes(cobranca.status)) throw new VencimentoError("Só dá para mudar o vencimento de mensalidade em aberto.");
  if (cobranca.em_grupo) throw new VencimentoError("Esta mensalidade está dentro de um PIX único aberto. Cancele o PIX único antes de mudar o vencimento.");
  if ((cobranca.notes ?? "").startsWith(MARCA_QR)) {
    throw new VencimentoError("O QR Code da autorização do Pix Automático paga esta mensalidade; a data dela não pode mudar.");
  }

  if (!dataValida(novaData)) throw new VencimentoError("Data inválida.");
  if (novaData < hoje) throw new VencimentoError("O novo vencimento não pode ser uma data que já passou.");
  if (novaData === cobranca.due_date) throw new VencimentoError("Esse já é o vencimento atual.");
  if (mesDe(novaData) !== mesDe(cobranca.due_date)) {
    const [a, m] = cobranca.due_date.split("-");
    throw new VencimentoError(
      `O novo vencimento precisa ficar no mesmo mês da mensalidade (${m}/${a}). Mudar de mês faria o sistema pular ou repetir uma mensalidade.`,
    );
  }

  if (fimContrato && novaData > fimContrato) {
    throw new VencimentoError(`O novo vencimento não pode passar do fim do contrato (${fimContrato.split("-").reverse().join("/")}).`);
  }

  const dia = Number(novaData.slice(8, 10));
  if (escopo === "esta_e_futuras" && dia > 28) {
    throw new VencimentoError("Para valer nas mensalidades seguintes, escolha um dia entre 1 e 28 (existe em todo mês).");
  }

  // Duas mensalidades da matrícula nunca ficam na mesma data (o banco também recusa).
  if (irmas.some((i) => i.id !== cobranca.id && i.due_date === novaData)) {
    throw new VencimentoError("Já existe outra mensalidade desta matrícula nessa data.");
  }

  const alvos: AlvoVencimento[] = [{ id: cobranca.id, de: cobranca.due_date, para: novaData }];
  const puladas: PlanoVencimento["puladas"] = [];

  if (escopo === "esta_e_futuras") {
    const futuras = irmas
      .filter((i) => i.id !== cobranca.id && i.due_date > cobranca.due_date && ABERTAS.includes(i.status))
      .sort((a, b) => a.due_date.localeCompare(b.due_date));
    for (const f of futuras) {
      if (f.product_id) continue;
      if ((f.description ?? "").startsWith(prefixoTaxa)) continue;
      if (f.em_grupo) {
        puladas.push({ id: f.id, due_date: f.due_date, motivo: "está dentro de um PIX único aberto" });
        continue;
      }
      if ((f.notes ?? "").startsWith(MARCA_QR)) {
        puladas.push({ id: f.id, due_date: f.due_date, motivo: "é paga pelo QR Code da autorização do Pix Automático" });
        continue;
      }
      const para = comODia(f.due_date, dia);
      if (para === f.due_date) continue;
      if (para < hoje) {
        puladas.push({ id: f.id, due_date: f.due_date, motivo: "o novo dia já passou neste mês" });
        continue;
      }
      if (fimContrato && para > fimContrato) {
        puladas.push({ id: f.id, due_date: f.due_date, motivo: "o novo dia fica depois do fim do contrato" });
        continue;
      }
      if (irmas.some((i) => i.id !== f.id && i.due_date === para)) {
        puladas.push({ id: f.id, due_date: f.due_date, motivo: "já existe outra mensalidade nessa data" });
        continue;
      }
      alvos.push({ id: f.id, de: f.due_date, para });
    }
  }

  return { novoDia: escopo === "esta_e_futuras" ? dia : null, alvos, puladas };
}

/** A cobrança vencida que ganhou data futura volta a ser "pendente" (a de data passada continua vencida). */
export function statusAposMudar(statusAtual: string, novaData: string, hoje: string): string {
  return statusAtual === "vencido" && diasEntre(hoje, novaData) >= 0 ? "pendente" : statusAtual;
}
