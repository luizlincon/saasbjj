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

/**
 * Regra fixa da contemplação (a mesma que o banco aplica em `consortium_validar_apuracao`): com as cotas aptas na data do
 * sorteio em ordem de número de cota, a contemplada é a da posição (número oficial) mod (quantidade de aptas), contando
 * da primeira como posição 0. Exemplo: número 48.217 com 7 aptas → 48217 mod 7 = 1 → a 2ª cota da lista.
 */
export function cotaPelaRegra<T>(numeroOficial: string, aptasEmOrdem: T[]): { posicao: number; cota: T } {
  const digitos = numeroOficial.trim();
  if (!/^[0-9]{1,9}$/.test(digitos)) throw new Error("O número oficial deve ter só dígitos (até 9).");
  if (aptasEmOrdem.length === 0) throw new Error("Nenhuma cota apta na data do sorteio.");
  const posicao = Number(digitos) % aptasEmOrdem.length;
  return { posicao, cota: aptasEmOrdem[posicao]! };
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

export const PADRAO_DESISTENCIA = { diasSemCusto: 7, retencaoPct: 30 } as const;

export interface ResultadoDesistencia {
  /** Dentro do prazo de arrependimento: devolve tudo. */
  semCusto: boolean;
  pago: number;
  retido: number;
  devolver: number;
}

const diasCorridos = (de: string, ate: string) => {
  const a = Date.parse(`${de}T00:00:00Z`);
  const b = Date.parse(`${ate}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) throw new Error("Data inválida.");
  return Math.round((b - a) / 86_400_000);
};

/**
 * Desistência: até `diasSemCusto` dias depois da adesão devolve tudo que foi pago; depois disso retém `retencaoPct`
 * do total pago (a taxa administrativa já está dentro das parcelas, não se soma). Parcelas futuras são canceladas
 * e nenhum outro participante tem o valor alterado.
 */
export function calcularDesistencia(opts: {
  pago: number;
  adesao: string;
  hoje: string;
  diasSemCusto?: number;
  retencaoPct?: number;
}): ResultadoDesistencia {
  const dias = opts.diasSemCusto ?? PADRAO_DESISTENCIA.diasSemCusto;
  const pct = opts.retencaoPct ?? PADRAO_DESISTENCIA.retencaoPct;
  if (!Number.isFinite(opts.pago) || opts.pago < 0) throw new Error("Valor pago inválido.");
  if (pct < 0 || pct > 100) throw new Error("A retenção deve ficar entre 0% e 100%.");
  const pagoC = Math.round(opts.pago * 100);
  const semCusto = diasCorridos(opts.adesao, opts.hoje) <= dias;
  const retidoC = semCusto ? 0 : Math.round((pagoC * pct) / 100);
  return { semCusto, pago: pagoC / 100, retido: retidoC / 100, devolver: (pagoC - retidoC) / 100 };
}

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Texto-base do regulamento a partir das regras do grupo. Rascunho: deve ser revisado por advogado antes de valer. */
export function gerarRegulamento(g: {
  nome: string;
  produto: string;
  valorProduto: number;
  taxaPct: number;
  valorTaxa: number;
  valorTotal: number;
  parcelas: number;
  valorParcela: number;
  diasSemCusto: number;
  retencaoPct: number;
}): string {
  return [
    `REGULAMENTO — ${g.nome}`,
    "",
    `1. Objeto. Aquisição do produto "${g.produto}" no valor de ${brl(g.valorProduto)}, com taxa administrativa de ${g.taxaPct}% (${brl(g.valorTaxa)}), total de ${brl(g.valorTotal)} por cota.`,
    `2. Pagamento. ${g.parcelas} parcelas mensais de ${brl(g.valorParcela)}, pagas pelos meios disponibilizados na cobrança. O atraso sujeita o participante à multa e aos juros informados na própria cobrança.`,
    "3. Cotas. Cada participante pode ter mais de uma cota. Cada cota é independente e tem as suas próprias parcelas.",
    `4. Taxa administrativa. A taxa de ${g.taxaPct}% é fixa e integra o valor de cada cota. Ela não muda quando outro participante desiste ou é cancelado, e as parcelas dos demais participantes não são alteradas.`,
    "5. Apuração. A contemplação usa o número oficial do 1º prêmio da Loteria Federal (ou outra fonte pública informada antes do sorteio), com data e referência. Regra fixa: as cotas aptas na data do sorteio são listadas em ordem crescente de número de cota; a contemplada é a da posição igual ao resto da divisão do número oficial pela quantidade de cotas aptas, contando a primeira cota como posição zero. Exemplo: número 48.217 e 7 cotas aptas: 48.217 ÷ 7 deixa resto 1, então é contemplada a 2ª cota da lista. A administração não escolhe a cota. O registro guarda o número, a lista de cotas aptas e a conta. Depois de homologada, a apuração é definitiva e não pode ser alterada nem apagada; um rascunho com erro só pode ser anulado com o motivo registrado.",
    "6. Quem pode ser contemplado. Na data e hora do sorteio, a cota precisa: estar ativa ou quitada; ter pelo menos uma parcela paga; e não ter nenhuma parcela vencida em aberto. Cota em atraso fica fora da lista daquele sorteio e volta a concorrer depois de regularizada. Cada cota é contemplada uma única vez.",
    "7. Entrega. Contemplada a cota, o produto é liberado e entregue ao participante após a validação da administração, com registro de quem autorizou e de quem recebeu.",
    `8. Desistência em até ${g.diasSemCusto} dias. O participante pode desistir sem custo em até ${g.diasSemCusto} dias corridos da adesão, com devolução integral do que pagou.`,
    `9. Desistência depois de ${g.diasSemCusto} dias. Fica retido ${g.retencaoPct}% do total já pago. O restante é devolvido ao participante, por PIX ou transferência, combinado com a administração. As parcelas ainda não pagas são canceladas e nada mais é cobrado por elas.`,
    "9-A. Cota contemplada. A cota já contemplada não pode desistir com devolução: o participante recebeu (ou vai receber) o produto e continua obrigado a pagar todas as parcelas restantes.",
    "10. Inadimplência. Parcelas em atraso impedem a contemplação da cota (item 6) e, se o atraso se prolongar, podem levar ao cancelamento da cota nos termos do item 9. A situação do participante já contemplado que deixar de pagar será definida em aditivo a este regulamento.",
    "11. Dados pessoais. Os dados dos participantes são usados somente para a gestão do grupo, conforme a legislação de proteção de dados.",
    "",
    "Texto-base, montado a partir da estrutura usual de regulamentos de consórcio. Revise com assessoria jurídica antes de divulgar aos participantes.",
  ].join("\n");
}
