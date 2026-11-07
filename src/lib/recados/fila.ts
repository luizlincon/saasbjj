/**
 * Fila do modal de recados e controle "uma vez por sessão do navegador".
 * Funções puras: o storage entra por parâmetro e qualquer falha dele é engolida (a página segue funcionando).
 */

export interface RecadoPendente {
  id: string;
  titulo: string;
  mensagem: string;
  umaVez: boolean;
}

export const CHAVE_SESSAO = "recados-vistos";

/** Só o que usamos do `Storage`, para poder testar sem navegador. */
export interface ArmazenamentoSessao {
  getItem(chave: string): string | null;
  setItem(chave: string, valor: string): void;
}

/** Tira da fila o que já foi mostrado nesta sessão. A ordem recebida é mantida. */
export function montarFila(
  pendentes: RecadoPendente[],
  vistosNaSessao: Set<string>,
): RecadoPendente[] {
  return pendentes.filter((r) => !vistosNaSessao.has(r.id));
}

export function lerVistosNaSessao(storage: ArmazenamentoSessao | null): Set<string> {
  if (!storage) return new Set();
  try {
    const bruto = storage.getItem(CHAVE_SESSAO);
    if (!bruto) return new Set();
    const lista: unknown = JSON.parse(bruto);
    if (!Array.isArray(lista)) return new Set();
    return new Set(lista.filter((x): x is string => typeof x === "string"));
  } catch {
    return new Set();
  }
}

export function registrarVistoNaSessao(storage: ArmazenamentoSessao | null, id: string): void {
  if (!storage) return;
  try {
    const vistos = lerVistosNaSessao(storage);
    vistos.add(id);
    storage.setItem(CHAVE_SESSAO, JSON.stringify([...vistos]));
  } catch {
    // storage cheio ou bloqueado: o recado só pode reaparecer; nada quebra.
  }
}
