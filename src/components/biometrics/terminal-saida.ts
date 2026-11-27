/**
 * Saída do terminal da recepção.
 *
 * O terminal fica à vista de alunos, inclusive crianças. "Sair do Terminal" leva ao /painel (área da equipe), então
 * não pode ser um clique: pede a SENHA do usuário que está logado (a equipe). Decisão: reautenticar com
 * `signInWithPassword` usando o e-mail da própria sessão. É simples, não depende de PIN novo/migration e uma criança
 * não tem a senha. Efeito colateral inofensivo: a sessão é renovada para o mesmo usuário. Errar a senha não derruba
 * a sessão nem o terminal; só não sai.
 */

export interface AuthParaSaida {
  getSession: () => Promise<{ data: { session: { user: { email?: string | null } } | null } }>;
  signInWithPassword: (c: { email: string; password: string }) => Promise<{ error: { message?: string } | null }>;
}

export type ResultadoSaida = { ok: true } | { ok: false; motivo: "sem_sessao" | "senha_vazia" | "senha_incorreta" };

export async function confirmarSaidaDoTerminal(auth: AuthParaSaida, senha: string): Promise<ResultadoSaida> {
  if (!senha) return { ok: false, motivo: "senha_vazia" };
  const { data } = await auth.getSession();
  const email = data.session?.user.email;
  if (!email) return { ok: false, motivo: "sem_sessao" };
  const { error } = await auth.signInWithPassword({ email, password: senha });
  return error ? { ok: false, motivo: "senha_incorreta" } : { ok: true };
}
