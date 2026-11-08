/** Regras puras do módulo de consórcio de kimonos (sem banco, sem relógio): cálculo, vencimentos e situações. */

export const NOME_MODULO = "Clube do Kimono";

export const SITUACAO_GRUPO = ["em_formacao", "aguardando_aprovacao", "ativo", "suspenso", "encerrado"] as const;
export type SituacaoGrupo = (typeof SITUACAO_GRUPO)[number];

export const ROTULO_SITUACAO_GRUPO: Record<SituacaoGrupo, string> = {
  em_formacao: "Em formação",
  aguardando_aprovacao: "Aguardando aprovação",
  ativo: "Ativo",
  suspenso: "Suspenso",
  encerrado: "Encerrado",
};

export const SITUACAO_ENTREGA = ["aguardando_contemplacao", "contemplado", "em_validacao", "liberado", "entregue"] as const;
export type SituacaoEntrega = (typeof SITUACAO_ENTREGA)[number];

export const ROTULO_SITUACAO_ENTREGA: Record<SituacaoEntrega, string> = {
  aguardando_contemplacao: "Aguardando contemplação",
  contemplado: "Contemplado",
  em_validacao: "Em validação",
  liberado: "Liberado para entrega",
  entregue: "Entregue",
};

/** Padrão comercial inicial: kimono de R$ 450 + 10% de taxa, em 10 parcelas mensais. */
export const PADRAO_KIMONO = { valorProduto: 450, taxaPct: 10, parcelas: 10 } as const;

const centavos = (v: number) => Math.round(v * 100);

export interface PlanoDoGrupo {
  valorProduto: number;
  taxaPct: number;
  valorTaxa: number;
  valorTotal: number;
  parcelas: number;
  /** Valor de cada parcela, com a última absorvendo a sobra de centavos. */
  valores: number[];
}

/** Calcula taxa, total e as parcelas; a soma das parcelas é SEMPRE o total (a diferença de centavos vai na última). */
export function calcularPlano(valorProduto: number, taxaPct: number, parcelas: number): PlanoDoGrupo {
  if (!Number.isFinite(valorProduto) || valorProduto <= 0) throw new Error("O valor do produto deve ser maior que zero.");
  if (!Number.isFinite(taxaPct) || taxaPct < 0 || taxaPct > 100) throw new Error("A taxa administrativa deve ficar entre 0% e 100%.");
  if (!Number.isInteger(parcelas) || parcelas < 1 || parcelas > 60) throw new Error("O prazo deve ficar entre 1 e 60 parcelas.");

  const totalC = Math.round((centavos(valorProduto) * (100 + taxaPct)) / 100);
  const taxaC = totalC - centavos(valorProduto);
  const base = Math.floor(totalC / parcelas);
  const valores = Array.from({ length: parcelas }, (_, i) => (i === parcelas - 1 ? totalC - base * (parcelas - 1) : base) / 100);
  return { valorProduto, taxaPct, valorTaxa: taxaC / 100, valorTotal: totalC / 100, parcelas, valores };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Último dia do mês (mes de 1 a 12). */
const ultimoDia = (ano: number, mes: number) => new Date(Date.UTC(ano, mes, 0)).getUTCDate();

/**
 * Vencimentos mensais a partir do mês de `inicio` (AAAA-MM-DD). A 1ª parcela vence no `dia` do mês da data de início
 * (ou do mês seguinte, se o dia já passou); meses curtos usam o último dia (31 vira 28, 29 ou 30).
 */
export function gerarVencimentos(inicio: string, dia: number, quantidade: number): string[] {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(inicio);
  if (!m) throw new Error("Data de início inválida.");
  if (!Number.isInteger(dia) || dia < 1 || dia > 31) throw new Error("O dia de vencimento deve ficar entre 1 e 31.");
  const ano = Number(m[1]);
  let mes = Number(m[2]);
  const diaInicio = Number(m[3]);
  if (dia < diaInicio) mes += 1;
  return Array.from({ length: quantidade }, (_, i) => {
    const total = mes - 1 + i;
    const a = ano + Math.floor(total / 12);
    const mm = (total % 12) + 1;
    return `${a}-${pad(mm)}-${pad(Math.min(dia, ultimoDia(a, mm)))}`;
  });
}

/** Data de encerramento do grupo = vencimento da última parcela. */
export function dataEncerramento(inicio: string, dia: number, parcelas: number): string {
  return gerarVencimentos(inicio, dia, parcelas)[parcelas - 1]!;
}

/** Próximo número de cota livre. Sem limite de vagas (`null`) sempre há uma; com limite, `null` se o grupo está cheio. */
export function proximaCotaLivre(ocupadas: number[], vagas: number | null): number | null {
  const usadas = new Set(ocupadas);
  const teto = vagas ?? (ocupadas.length ? Math.max(...ocupadas) : 0) + 1;
  for (let n = 1; n <= teto; n++) if (!usadas.has(n)) return n;
  return null;
}

/** Código curto do grupo a partir do produto e do ano, ex.: "KIM-2026-01". */
export function sugerirCodigo(produto: string, ano: number, sequencia: number): string {
  const sigla =
    produto
      .normalize("NFD")
      .replace(/[^\x00-\x7F]/g, "")
      .replace(/[^a-zA-Z]/g, "")
      .slice(0, 3)
      .toUpperCase() || "GRP";
  return `${sigla}-${ano}-${pad(sequencia)}`;
}

/** Transições permitidas de situação do grupo (impede, por exemplo, reabrir um grupo encerrado). */
const TRANSICOES: Record<SituacaoGrupo, SituacaoGrupo[]> = {
  em_formacao: ["aguardando_aprovacao", "encerrado"],
  aguardando_aprovacao: ["em_formacao", "ativo", "encerrado"],
  ativo: ["suspenso", "encerrado"],
  suspenso: ["ativo", "encerrado"],
  encerrado: [],
};

export const podeMudarSituacao = (de: SituacaoGrupo, para: SituacaoGrupo) => TRANSICOES[de].includes(para);
export const proximasSituacoes = (de: SituacaoGrupo) => TRANSICOES[de];

/** Entrega só avança na ordem; não pula etapa nem volta. */
export function podeAvancarEntrega(de: SituacaoEntrega, para: SituacaoEntrega) {
  return SITUACAO_ENTREGA.indexOf(para) === SITUACAO_ENTREGA.indexOf(de) + 1;
}
