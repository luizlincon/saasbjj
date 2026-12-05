/**
 * UMA regra de `students.status` para reconhecimento e presença (enum: ativo|inadimplente|suspenso|inativo|cancelado).
 * Ativo e inadimplente reconhecem e marcam presença (o atraso só gera aviso à equipe, ver `PRESENCA_COM_PENDENCIA`);
 * suspenso, inativo e cancelado não. Usada por `facial-attendance.server.ts` e `terminal-contexto.server.ts`.
 */
export const STATUS_ALUNO_RECONHECIVEIS: readonly string[] = ["ativo", "inadimplente"];

export function alunoPodeMarcarPresenca(status: string | null | undefined): boolean {
  return !!status && STATUS_ALUNO_RECONHECIVEIS.includes(status);
}
