import { brtParts } from "@/lib/brt";

/**
 * Pessoas que passaram pela câmera sem ser reconhecidas (visitante, pai, criança sem cadastro). O serviço de
 * reconhecimento guarda o recorte do rosto por até 24 h para a equipe conferir. Lógica pura da tela.
 */

export interface NaoIdentificado {
  id: string;
  primeiro_em: string;
  ultimo_em: string;
  vezes: number;
}

/** Quantos chegaram no dia de hoje de Brasília (pelo primeiro registro). */
export function doDia(itens: readonly NaoIdentificado[], hoje: string): NaoIdentificado[] {
  return itens.filter((i) => brtParts(new Date(i.primeiro_em)).todayISO === hoje);
}

const formatadorHora = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
});
const formatadorDia = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });

/** "hoje às 23:17" ou "07/11 às 23:17", no horário de Brasília. */
export function quandoBR(iso: string, hoje: string): string {
  const d = new Date(iso);
  const hora = formatadorHora.format(d);
  return brtParts(d).todayISO === hoje ? `hoje às ${hora}` : `${formatadorDia.format(d)} às ${hora}`;
}

export function rotuloVezes(vezes: number): string {
  return vezes <= 1 ? "Passou 1 vez" : `Passou ${vezes} vezes`;
}
