import { situacaoDaCota, type ParcelaLinha, type SituacaoFinanceira } from "./financeiro";
import type { SituacaoEntrega } from "./regras";

/**
 * Indicadores do Dashboard do Clube do Kimono (funções puras). Cada "cota" é uma cota ATIVA de um grupo, com as suas
 * parcelas e a situação da entrega. Os filtros são os do pedido: unidade, grupo, período e situação.
 */

export interface CotaDash {
  id: string;
  studentId: string;
  groupId: string;
  groupCode: string;
  groupStatus: string;
  unit: string;
  /** Valor total de UMA cota do grupo (produto + taxa). */
  totalAmount: number;
  /** Taxa administrativa embutida em UMA cota. */
  feeAmount: number;
  parcelas: ParcelaLinha[];
  entrega: SituacaoEntrega | null;
}

export interface FiltrosDash {
  unidade?: string;
  grupo?: string;
  /** Período pelo VENCIMENTO das parcelas (AAAA-MM-DD). */
  de?: string;
  ate?: string;
  situacao?: SituacaoFinanceira | "";
}

export interface IndicadoresDash {
  gruposAtivos: number;
  participantes: number;
  cotas: number;
  valorContratado: number;
  totalRecebido: number;
  totalEmAberto: number;
  taxaAdministrativaContratada: number;
  /** Parte da taxa que já entrou (proporcional ao que foi recebido). */
  taxaAdministrativaRecebida: number;
  contemplacoes: number;
  entregas: number;
  entregasPorEtapa: Record<SituacaoEntrega, number>;
  /** Valor vencido e não pago. */
  inadimplenciaValor: number;
  /** Vencido e não pago ÷ tudo o que já venceu (pago + não pago). 0 a 100. */
  inadimplenciaPct: number;
  cotasInadimplentes: number;
}

const c = (v: number | string | null | undefined) => Math.round(Number(v ?? 0) * 100);

export function calcularDashboard(
  cotas: CotaDash[],
  apuracoesHomologadasPorGrupo: Record<string, number>,
  f: FiltrosDash,
  hoje: string,
): IndicadoresDash {
  const noFiltro = cotas.filter((q) => (!f.unidade || q.unit === f.unidade) && (!f.grupo || q.groupId === f.grupo));
  const comSituacao = noFiltro
    .map((q) => {
      const parcelas = q.parcelas.filter((p) => (!f.de || p.due_date >= f.de) && (!f.ate || p.due_date <= f.ate));
      return { q, parcelas, s: situacaoDaCota(parcelas, hoje) };
    })
    .filter(({ s }) => !f.situacao || s.situacao === f.situacao);

  const entregasPorEtapa: Record<SituacaoEntrega, number> = {
    aguardando_contemplacao: 0, contemplado: 0, em_validacao: 0, liberado: 0, entregue: 0,
  };
  let contratado = 0, recebido = 0, aberto = 0, taxa = 0, taxaRecebida = 0, vencido = 0, jaVenceu = 0, inadimplentes = 0;
  for (const { q, parcelas, s } of comSituacao) {
    contratado += c(q.totalAmount);
    taxa += c(q.feeAmount);
    recebido += Math.round(s.valorPago * 100);
    aberto += Math.round(s.valorEmAberto * 100);
    vencido += Math.round(s.valorVencido * 100);
    jaVenceu += Math.round(s.valorVencido * 100) + parcelas.filter((p) => p.status === "pago").reduce((t, p) => t + c(p.paid_amount ?? p.amount), 0);
    if (q.totalAmount > 0) taxaRecebida += Math.round((s.valorPago * q.feeAmount) / q.totalAmount * 100);
    if (s.situacao === "atrasado") inadimplentes++;
    if (q.entrega) entregasPorEtapa[q.entrega]++;
  }

  const grupos = new Set(comSituacao.map(({ q }) => q.groupId));
  const gruposAtivos = new Set(comSituacao.filter(({ q }) => q.groupStatus === "ativo").map(({ q }) => q.groupId)).size;
  const contemplacoes = [...grupos].reduce((t, g) => t + (apuracoesHomologadasPorGrupo[g] ?? 0), 0);

  return {
    gruposAtivos,
    participantes: new Set(comSituacao.map(({ q }) => q.studentId)).size,
    cotas: comSituacao.length,
    valorContratado: contratado / 100,
    totalRecebido: recebido / 100,
    totalEmAberto: aberto / 100,
    taxaAdministrativaContratada: taxa / 100,
    taxaAdministrativaRecebida: taxaRecebida / 100,
    contemplacoes,
    entregas: entregasPorEtapa.entregue,
    entregasPorEtapa,
    inadimplenciaValor: vencido / 100,
    inadimplenciaPct: jaVenceu > 0 ? Math.round((vencido / jaVenceu) * 1000) / 10 : 0,
    cotasInadimplentes: inadimplentes,
  };
}
