import { useEffect, useState } from "react";
import { sortearFrase, type TipoFrase } from "@/lib/funnyMessages";

/**
 * Frase sorteada DEPOIS de montar no navegador (o servidor e a primeira pintura saem sem frase), para o sorteio não
 * divergir entre servidor e cliente. Devolve `undefined` até lá; `desligada` (telas sérias) nunca sorteia.
 */
export function useFrase(tipo: TipoFrase, desligada = false): string | undefined {
  const [frase, setFrase] = useState<string | undefined>(undefined);
  useEffect(() => {
    setFrase(desligada ? undefined : sortearFrase(tipo));
  }, [tipo, desligada]);
  return frase;
}
