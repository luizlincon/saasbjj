/**
 * "Ver como aluno": quem tem um cadastro de aluno ligado ao próprio login E também outro papel (administração, professor) pode
 * alternar a tela entre os dois. É só uma VISÃO (menu e painel): não dá nem tira permissão, que continua sendo do banco (RLS).
 */
export type Papel = "admin_master" | "admin" | "teacher" | "student";

type Leitura = Pick<Storage, "getItem">;
type Escrita = Pick<Storage, "setItem" | "removeItem">;

export const EVENTO_MODO_ALUNO = "progressive:modo-aluno";

export const chaveModoAluno = (userId: string) => `progressive:modo-aluno:${userId}`;

export function lerModoAluno(storage: Leitura | null | undefined, userId: string | null | undefined): boolean {
  if (!storage || !userId) return false;
  try {
    return storage.getItem(chaveModoAluno(userId)) === "1";
  } catch {
    return false;
  }
}

export function gravarModoAluno(storage: Escrita | null | undefined, userId: string | null | undefined, ativo: boolean): void {
  if (!storage || !userId) return;
  try {
    if (ativo) storage.setItem(chaveModoAluno(userId), "1");
    else storage.removeItem(chaveModoAluno(userId));
  } catch {
    // Sem armazenamento (modo privado): a visão volta ao normal ao recarregar.
  }
}

/** O botão só existe para quem tem cadastro de aluno e outro papel; quem é só aluno já vê a tela de aluno. */
export function podeAlternar(papelReal: Papel, temCadastroDeAluno: boolean): boolean {
  return temCadastroDeAluno && papelReal !== "student";
}

/** Papel que desenha menu e painel. Sem cadastro de aluno, a visão de aluno nunca é aplicada (nada guardado a liga sozinho). */
export function papelExibido(papelReal: Papel, temCadastroDeAluno: boolean, modoAluno: boolean): Papel {
  return modoAluno && podeAlternar(papelReal, temCadastroDeAluno) ? "student" : papelReal;
}
