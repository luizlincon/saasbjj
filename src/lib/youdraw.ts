// +Progressive Shop × YouDraw: regras puras (sem rede, sem banco), usadas no servidor e no navegador.
// A YouDraw fabrica e entrega; o cliente só vê a Progressive.

/** Mapa tamanho -> SKU guardado em `loja_produtos.youdraw_skus`. Produto sem tamanhos usa a chave "". */
export type SkusYouDraw = Record<string, string>;

export const SEM_TAMANHO = "";

/** Lê o mapa vindo do banco, descartando o que não for texto (dado salvo nunca é confiável por completo). */
export function lerSkus(bruto: unknown): SkusYouDraw {
  if (!bruto || typeof bruto !== "object" || Array.isArray(bruto)) return {};
  const ok: SkusYouDraw = {};
  for (const [tamanho, sku] of Object.entries(bruto as Record<string, unknown>)) {
    if (typeof sku === "string" && sku.trim()) ok[tamanho] = sku.trim();
  }
  return ok;
}

/** Produto fabricado pela YouDraw = tem pelo menos um SKU ligado. Os outros continuam com retirada na academia. */
export const ehDaYouDraw = (skus: SkusYouDraw): boolean => Object.keys(skus).length > 0;

/** SKU de um tamanho; `null` = esse tamanho não está ligado (não dá para vender com entrega). */
export const skuDoTamanho = (skus: SkusYouDraw, tamanho: string | null): string | null =>
  skus[tamanho ?? SEM_TAMANHO] ?? null;

export interface Endereco {
  cep: string;
  rua: string;
  numero: string;
  complemento: string | null;
  bairro: string;
  cidade: string;
  uf: string;
}

export const UFS = [
  "AC",
  "AL",
  "AP",
  "AM",
  "BA",
  "CE",
  "DF",
  "ES",
  "GO",
  "MA",
  "MT",
  "MS",
  "MG",
  "PA",
  "PB",
  "PR",
  "PE",
  "PI",
  "RJ",
  "RN",
  "RS",
  "RO",
  "RR",
  "SC",
  "SP",
  "SE",
  "TO",
] as const;

export class EnderecoInvalido extends Error {}

/** Normaliza e confere o endereço de entrega (o formato que a YouDraw exige). */
export function validarEndereco(e: Partial<Record<keyof Endereco, unknown>>): Endereco {
  const txt = (v: unknown, max: number) =>
    typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "";
  const cep = txt(e.cep, 12).replace(/\D/g, "");
  if (!/^\d{8}$/.test(cep)) throw new EnderecoInvalido("CEP inválido.");
  const rua = txt(e.rua, 200);
  const numero = txt(e.numero, 20);
  const bairro = txt(e.bairro, 120);
  const cidade = txt(e.cidade, 120);
  const uf = txt(e.uf, 2).toUpperCase();
  if (rua.length < 3) throw new EnderecoInvalido("Informe a rua.");
  if (!numero) throw new EnderecoInvalido("Informe o número (ou S/N).");
  if (bairro.length < 2) throw new EnderecoInvalido("Informe o bairro.");
  if (cidade.length < 2) throw new EnderecoInvalido("Informe a cidade.");
  if (!(UFS as readonly string[]).includes(uf)) throw new EnderecoInvalido("UF inválida.");
  const complemento = txt(e.complemento, 120) || null;
  return { cep, rua, numero, complemento, bairro, cidade, uf };
}

/** Endereço no formato da API da YouDraw. */
export const enderecoParaYouDraw = (e: Endereco) => ({
  postal_code: e.cep,
  street: e.rua,
  number: e.numero,
  complement: e.complemento,
  neighborhood: e.bairro,
  city: e.cidade,
  state: e.uf,
});

/** Junta quantidades do mesmo SKU (a API agrega por SKU e recusa SKU repetido em variantes diferentes). */
export function itensParaYouDraw(
  linhas: Array<{ sku: string; quantidade: number }>,
): Array<{ sku: string; quantity: number }> {
  const soma = new Map<string, number>();
  for (const l of linhas) soma.set(l.sku, (soma.get(l.sku) ?? 0) + l.quantidade);
  return [...soma].map(([sku, quantity]) => ({ sku, quantity }));
}

export const deCentavos = (c: number): number => Math.round(c) / 100;

/** Status público da YouDraw, em português, para o painel da academia. */
export const STATUS_YOUDRAW: Record<string, string> = {
  awaiting_art: "YouDraw: aguardando arte",
  pending_payment: "YouDraw: aguardando pagamento",
  paid: "YouDraw: pago, na fila",
  in_production: "Em produção",
  shipped: "Enviado",
  delivered: "Entregue",
  returned: "Devolvido pela transportadora",
  canceled: "Cancelado na YouDraw",
  other: "YouDraw: em andamento",
};
