/** Marca editável da academia: nome, logo (https ou caminho do site) e cor principal (#RRGGBB). Funções puras. */
export interface MarcaEditavel {
  nome: string;
  logoUrl?: string | null | undefined;
  corPrimaria?: string | null | undefined;
}

export function limparMarca(e: MarcaEditavel): { nome: string; logoUrl: string | null; corPrimaria: string | null } {
  const nome = e.nome.trim().replace(/\s+/g, " ");
  if (nome.length < 3 || nome.length > 80) throw new Error("O nome da academia deve ter de 3 a 80 caracteres.");
  const logo = (e.logoUrl ?? "").trim();
  if (logo && !/^https:\/\/[^\s]+$/i.test(logo)) throw new Error("O logo precisa ser um endereço https://.");
  if (logo.length > 500) throw new Error("Endereço do logo muito longo.");
  const cor = (e.corPrimaria ?? "").trim();
  if (cor && !/^#[0-9a-fA-F]{6}$/.test(cor)) throw new Error("A cor precisa estar no formato #RRGGBB.");
  return { nome, logoUrl: logo || null, corPrimaria: cor ? cor.toLowerCase() : null };
}
