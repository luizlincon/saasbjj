import { normalizarTelefone } from "@/lib/whatsapp";

/** Regras puras da 2ª via pública da mensalidade (sem banco). */

/**
 * Padrão `ilike` que acha o telefone em qualquer máscara: um curinga entre cada dígito ("(11) 98765-4321" casa com
 * `%1%1%9%8...`). Pode trazer a mais; quem usa confere de novo com `mesmoTelefone`.
 */
export function padraoDeBusca(telefoneNacional: string): string {
  return `%${telefoneNacional.split("").join("%")}%`;
}

/** Dois telefones em qualquer formato são o mesmo número? Ambos precisam ser telefones válidos. */
export function mesmoTelefone(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = normalizarTelefone(a);
  const y = normalizarTelefone(b);
  return x !== null && x === y;
}

/** "Heitor Souza Lima" -> "Heitor S." (a tela pública não mostra o nome completo de ninguém). */
export function nomeAbreviado(nomeCompleto: string): string {
  const partes = nomeCompleto.trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "";
  const primeiro = partes[0] as string;
  const ultimo = partes.length > 1 ? (partes[partes.length - 1] as string) : "";
  return ultimo ? `${primeiro} ${ultimo.charAt(0).toUpperCase()}.` : primeiro;
}

/**
 * Limite de tentativas por chave (IP ou telefone) numa janela de tempo, em memória. Basta para um servidor só; serve
 * para impedir que alguém varra números de celular para descobrir quem é aluno.
 */
export class LimitadorDeTentativas {
  private readonly registros = new Map<string, number[]>();
  constructor(
    private readonly maximo: number,
    private readonly janelaMs: number,
  ) {}

  /** Registra a tentativa e diz se ainda é permitida. */
  tentar(chave: string, agora = Date.now()): boolean {
    const recentes = (this.registros.get(chave) ?? []).filter((t) => agora - t < this.janelaMs);
    if (recentes.length >= this.maximo) {
      this.registros.set(chave, recentes);
      return false;
    }
    recentes.push(agora);
    this.registros.set(chave, recentes);
    if (this.registros.size > 5000) this.limpar(agora);
    return true;
  }

  private limpar(agora: number) {
    for (const [k, v] of this.registros) {
      if (v.every((t) => agora - t >= this.janelaMs)) this.registros.delete(k);
    }
  }
}

/**
 * Máscara de celular enquanto digita: "(11) 98765-4321". Aceita colar com +55 e ignora o que não é número; nunca passa
 * de 11 dígitos (DDD + 9 dígitos).
 */
export function mascaraCelular(entrada: string): string {
  let d = entrada.replace(/\D/g, "");
  if (d.length > 11 && d.startsWith("55")) d = d.slice(2);
  d = d.slice(0, 11);
  if (d.length === 0) return "";
  if (d.length <= 2) return `(${d}`;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

/** Celular completo e plausível (DDD válido, 9 dígitos começando em 9)? Só então a busca é liberada. */
export function celularCompleto(entrada: string): boolean {
  const d = entrada.replace(/\D/g, "");
  return d.length === 11 && normalizarTelefone(d) !== null;
}
