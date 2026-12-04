/**
 * "Entrar na conta do aluno" (Admin master). O navegador guarda a sessão do admin num item local enquanto ele está dentro da
 * conta do aluno, para poder voltar. O item só vale para o login ALVO (o do aluno/responsável em que se entrou) e por poucas
 * horas: se outra pessoa entrar nesse navegador, ou o prazo passar, o item é descartado e nunca devolve poderes de admin.
 */

export const CHAVE_SESSAO_ADMIN = "visao-aluno-admin";

/** A Visão do aluno é de UMA pessoa só: o dono do sistema. Nem outro Admin master tem a rota, o menu ou as funções do servidor. */
export const EMAIL_DA_VISAO_DO_ALUNO = "luizlincon93@gmail.com";

export function podeVerComoAluno(email: string | null | undefined): boolean {
  return typeof email === "string" && email.trim().toLowerCase() === EMAIL_DA_VISAO_DO_ALUNO;
}
/** Quanto tempo o item vale (a visão é para olhar e voltar). */
export const VALIDADE_SESSAO_ADMIN_MS = 2 * 60 * 60_000;

export interface SessaoDoAdmin {
  access_token: string;
  refresh_token: string;
  /** Nome do aluno em que o admin entrou (só para o aviso). */
  aluno: string;
  /** Id do login em que o admin entrou: o item só vale enquanto a sessão atual for desse login. */
  alvo: string;
  /** Quando foi guardado (ms desde 1970). */
  criadoEm: number;
}

export function guardarSessaoDoAdmin(sessao: SessaoDoAdmin, storage: Pick<Storage, "setItem"> = localStorage): void {
  storage.setItem(CHAVE_SESSAO_ADMIN, JSON.stringify(sessao));
}

export function lerSessaoDoAdmin(storage: Pick<Storage, "getItem"> | undefined = typeof localStorage === "undefined" ? undefined : localStorage): SessaoDoAdmin | null {
  try {
    const bruto = storage?.getItem(CHAVE_SESSAO_ADMIN);
    if (!bruto) return null;
    const s = JSON.parse(bruto) as Partial<SessaoDoAdmin>;
    if (typeof s.access_token !== "string" || typeof s.refresh_token !== "string" || !s.access_token || !s.refresh_token) return null;
    if (typeof s.alvo !== "string" || !s.alvo || typeof s.criadoEm !== "number") return null;
    return { access_token: s.access_token, refresh_token: s.refresh_token, aluno: typeof s.aluno === "string" ? s.aluno : "", alvo: s.alvo, criadoEm: s.criadoEm };
  } catch {
    return null;
  }
}

export function limparSessaoDoAdmin(storage: Pick<Storage, "removeItem"> = localStorage): void {
  storage.removeItem(CHAVE_SESSAO_ADMIN);
}

/** O item guardado ainda vale para a sessão atual? (mesmo login alvo e dentro do prazo) */
export function sessaoDoAdminValida(s: SessaoDoAdmin | null, usuarioAtual: string | undefined, agora: number = Date.now()): s is SessaoDoAdmin {
  return !!s && !!usuarioAtual && s.alvo === usuarioAtual && agora - s.criadoEm >= 0 && agora - s.criadoEm <= VALIDADE_SESSAO_ADMIN_MS;
}
/**
 * Quem é o login do aluno. Maior de idade: o próprio aluno. Menor (ou aluno sem login): o responsável que tem login, que é
 * quem de fato entra no sistema e vê o aluno. `null` = ninguém tem login ainda.
 */
export function usuarioDoAluno(aluno: {
  user_id: string | null;
  is_minor: boolean;
  guardian_students?: Array<{ guardians: { user_id: string | null } | null }> | null;
}): string | null {
  const doResponsavel = (aluno.guardian_students ?? []).map((g) => g.guardians?.user_id).find((id): id is string => !!id) ?? null;
  return aluno.is_minor ? (doResponsavel ?? aluno.user_id) : (aluno.user_id ?? doResponsavel);
}
