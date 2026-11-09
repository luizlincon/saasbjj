/** Soma `dias` a uma data `AAAA-MM-DD` (calendário, sem fuso). */
export function somaDiasISO(iso: string, dias: number): string {
  return new Date(Date.parse(`${iso}T12:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10);
}
