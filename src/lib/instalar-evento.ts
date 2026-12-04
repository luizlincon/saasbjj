/**
 * Guarda o aviso `beforeinstallprompt` do navegador (Android/Chrome) desde o carregamento da página. O Chrome o dispara uma vez e
 * cedo; se só a tela do aluno o escutasse, quando ela abrisse o evento já teria passado e o convite nunca apareceria.
 * Este módulo é importado pela raiz do app, então escuta em toda página. Sem `window` (servidor) não faz nada.
 */

export interface EventoInstalar extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let guardado: EventoInstalar | null = null;
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach((f) => f());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // segura o aviso nativo: a tela do aluno mostra o convite no momento certo
    guardado = e as EventoInstalar;
    avisar();
  });
  window.addEventListener("appinstalled", () => {
    guardado = null;
    avisar();
  });
}

export const eventoDeInstalar = (): EventoInstalar | null => guardado;

/** Usado quando o convite já foi mostrado ao navegador: o evento só vale uma vez. */
export function descartarEventoDeInstalar(): void {
  guardado = null;
  avisar();
}

/** Avisa quando o evento chega ou some. Devolve a função que cancela. */
export function observarEventoDeInstalar(f: () => void): () => void {
  ouvintes.add(f);
  return () => void ouvintes.delete(f);
}
