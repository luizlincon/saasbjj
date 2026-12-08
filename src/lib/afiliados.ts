// Programa de afiliados: regras puras (sem banco nem rede). O serviço está em `services/afiliados.server.ts`.
import { PREFIXO_TAXA_MATRICULA } from "@/lib/billing";

/** Percentual padrão da comissão, sobre a 1ª MENSALIDADE paga do indicado (a taxa de matrícula não entra). */
export const PERCENTUAL_PADRAO = 10;

/** Sem 0/O/1/I/L: o código é ditado e digitado à mão. */
const ALFABETO = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const TAMANHO_DO_CODIGO = 6;

export function gerarCodigo(aleatorio: () => number = Math.random): string {
  let s = "";
  for (let i = 0; i < TAMANHO_DO_CODIGO; i++) s += ALFABETO[Math.floor(aleatorio() * ALFABETO.length)];
  return s;
}

/** Código do link: 4 a 12 letras/números, em maiúsculas. `null` se inválido. */
export function normalizarCodigo(valor: string | null | undefined): string | null {
  const c = (valor ?? "").trim().toUpperCase();
  return /^[A-Z0-9]{4,12}$/.test(c) ? c : null;
}

export const apenasDigitos = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");

/** Link que o afiliado divulga. `site` sem barra final. */
export const linkDoAfiliado = (site: string, codigo: string) => `${site.replace(/\/+$/, "")}/matricula?ref=${encodeURIComponent(codigo)}`;

export type SituacaoCadastro = "pendente" | "aprovado" | "recusado";

export const ROTULO_SITUACAO: Record<SituacaoCadastro, string> = {
  pendente: "Aguardando aprovação",
  aprovado: "Aprovado",
  recusado: "Recusado",
};

const semBarra = (site: string) => site.replace(/\/+$/, "");
/** Convite que a administração envia para a pessoa se cadastrar como afiliada (uso único). */
export const linkDoConvite = (site: string, token: string) => `${semBarra(site)}/afiliado-cadastro?c=${encodeURIComponent(token)}`;
/** Painel privado do afiliado: quem tem o link vê (cliques, compras, comissão). Não há senha: o link é o segredo. */
export const linkDoPainel = (site: string, token: string) => `${semBarra(site)}/afiliado-painel?t=${encodeURIComponent(token)}`;

/** Convite e painel são chaves longas e aleatórias (64 caracteres hex); qualquer outra coisa é recusada antes de ir ao banco. */
export const tokenValido = (t: unknown): t is string => typeof t === "string" && /^[a-f0-9]{64}$/.test(t);
/** Identificador anônimo do aparelho (gerado no navegador) para contar PESSOAS que clicaram, não só cliques. */
export const visitanteValido = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9-]{8,64}$/.test(v);

/** Comissão em reais, arredondada ao centavo. */
export function calcularComissao(base: number, percentual: number): number {
  if (!Number.isFinite(base) || base <= 0 || !Number.isFinite(percentual) || percentual <= 0) return 0;
  return Math.round(base * percentual) / 100;
}

/**
 * Base da comissão de uma cobrança paga da matrícula do indicado, ou `null` quando esta cobrança não gera comissão:
 * - cobrança só da taxa de matrícula (a 1ª mensalidade vem no mês seguinte): espera a mensalidade;
 * - cobrança de produto: nunca;
 * - a 1ª cobrança (matrícula + 1ª mensalidade) desconta a taxa de matrícula; as demais valem inteiras.
 * O desconto do cupom já está no valor cobrado (a comissão é sobre o que o aluno realmente pagou).
 */
export function baseDaComissao(c: { valor: number; descricao: string | null | undefined; ehProduto: boolean; ehPrimeiraCobranca: boolean; taxaDeMatricula: number }): number | null {
  if (c.ehProduto) return null;
  if ((c.descricao ?? "").startsWith(PREFIXO_TAXA_MATRICULA)) return null;
  const base = c.valor - (c.ehPrimeiraCobranca ? Math.max(0, c.taxaDeMatricula) : 0);
  return base > 0 ? Math.round(base * 100) / 100 : null;
}

/** O afiliado não pode ganhar com a própria matrícula nem com a da família: mesmo CPF ou mesmo telefone em qualquer dos envolvidos. */
export function ehAutoindicacao(afiliado: { cpf: string; telefone?: string | null }, envolvidos: { cpfs: Array<string | null | undefined>; telefones: Array<string | null | undefined> }): boolean {
  const cpf = apenasDigitos(afiliado.cpf);
  if (cpf && envolvidos.cpfs.some((c) => apenasDigitos(c) === cpf)) return true;
  const tel = apenasDigitos(afiliado.telefone);
  const final = (s: string) => s.slice(-11);
  return tel.length >= 10 && envolvidos.telefones.some((t) => apenasDigitos(t).length >= 10 && final(apenasDigitos(t)) === final(tel));
}

export type TipoChavePix = "CPF" | "CNPJ" | "EMAIL" | "PHONE" | "EVP";

/** Confere a forma da chave Pix informada (não consulta o banco). Devolve a mensagem do problema ou `null`. */
export function problemaDaChavePix(tipo: TipoChavePix, chave: string): string | null {
  const c = chave.trim();
  switch (tipo) {
    case "CPF":
      return apenasDigitos(c).length === 11 ? null : "CPF da chave Pix precisa ter 11 números.";
    case "CNPJ":
      return apenasDigitos(c).length === 14 ? null : "CNPJ da chave Pix precisa ter 14 números.";
    case "EMAIL":
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c) ? null : "E-mail da chave Pix inválido.";
    case "PHONE":
      return apenasDigitos(c).length >= 10 && apenasDigitos(c).length <= 13 ? null : "Telefone da chave Pix inválido.";
    case "EVP":
      return /^[0-9a-fA-F-]{32,36}$/.test(c) ? null : "Chave aleatória inválida (32 a 36 caracteres).";
  }
}

export type StatusIndicacao = "aguardando" | "liberada" | "paga" | "cancelada" | "revisar";

export const ROTULO_STATUS: Record<StatusIndicacao, string> = {
  aguardando: "Aguardando 1º pagamento",
  liberada: "A pagar",
  paga: "Paga",
  cancelada: "Cancelada",
  revisar: "Revisar (aluno estornou)",
};

export interface IndicacaoResumo {
  status: StatusIndicacao;
  valor_comissao: number | null;
}

export interface ResumoDoAfiliado {
  indicados: number;
  /** Pessoas que PAGARAM a 1ª mensalidade (comissão liberada, paga ou em revisão). Quem ainda não pagou não é "compra". */
  compraram: number;
  aguardando: number;
  aPagar: number;
  pago: number;
  revisar: number;
}

/** Soma em centavos inteiros (nunca 0,1 + 0,2 ≠ 0,3). */
export function resumirIndicacoes(linhas: IndicacaoResumo[]): ResumoDoAfiliado {
  const r = { indicados: 0, compraram: 0, aguardando: 0, aPagar: 0, pago: 0, revisar: 0 };
  let aPagar = 0;
  let pago = 0;
  for (const l of linhas) {
    if (l.status === "cancelada") continue;
    r.indicados++;
    if (l.status !== "aguardando") r.compraram++;
    if (l.status === "aguardando") r.aguardando++;
    if (l.status === "revisar") r.revisar++;
    const cent = Math.round(Number(l.valor_comissao ?? 0) * 100);
    if (l.status === "liberada") aPagar += cent;
    if (l.status === "paga") pago += cent;
  }
  return { ...r, aPagar: aPagar / 100, pago: pago / 100 };
}
