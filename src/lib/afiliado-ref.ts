// Guarda no aparelho o código do afiliado do link (`/matricula?ref=CODIGO`) por 30 dias, para a pessoa poder voltar depois e a indicação
// valer. O servidor é quem confere o código e decide; isto é só memória do navegador (nunca é prova de nada).
import { normalizarCodigo } from "@/lib/afiliados";

const CHAVE = "progressive:afiliado-ref";
const VALIDADE_MS = 30 * 24 * 3_600_000;

interface Guardado {
  codigo: string;
  ate: number;
}

type Armazenamento = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const armazenamento = (): Armazenamento | null => {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null; // modo privado/bloqueado: sem memória, a indicação vale só nesta visita
  }
};

const CHAVE_VISITANTE = "progressive:visitante";

/**
 * Identificador anônimo deste aparelho, só para contar PESSOAS que clicaram num link de afiliado (o mesmo aparelho voltando não
 * vira outra pessoa). Não identifica ninguém e nunca vai para outro lugar. Sem armazenamento, devolve um id da visita.
 */
export function idDoVisitante(loja: Armazenamento | null = armazenamento(), sorteio: () => string = () => crypto.randomUUID()): string {
  try {
    const atual = loja?.getItem(CHAVE_VISITANTE);
    if (atual && /^[A-Za-z0-9-]{8,64}$/.test(atual)) return atual;
  } catch {
    /* ignora */
  }
  const novo = sorteio();
  try {
    loja?.setItem(CHAVE_VISITANTE, novo);
  } catch {
    /* ignora */
  }
  return novo;
}

/** O link manda: um código novo substitui o antigo (a última indicação vence). Código inválido não grava nada. */
export function guardarRef(codigoBruto: string | null | undefined, agora = Date.now(), loja: Armazenamento | null = armazenamento()): void {
  const codigo = normalizarCodigo(codigoBruto);
  if (!codigo || !loja) return;
  try {
    loja.setItem(CHAVE, JSON.stringify({ codigo, ate: agora + VALIDADE_MS } satisfies Guardado));
  } catch {
    /* sem espaço/bloqueado: ignora */
  }
}

/** Código guardado e ainda válido (vencido é apagado). `fallback` é o do link da página atual. */
export function lerRef(agora = Date.now(), loja: Armazenamento | null = armazenamento()): string | null {
  if (!loja) return null;
  try {
    const bruto = loja.getItem(CHAVE);
    if (!bruto) return null;
    const g = JSON.parse(bruto) as Partial<Guardado>;
    const codigo = normalizarCodigo(g.codigo);
    if (!codigo || typeof g.ate !== "number" || g.ate < agora) {
      loja.removeItem(CHAVE);
      return null;
    }
    return codigo;
  } catch {
    return null;
  }
}
