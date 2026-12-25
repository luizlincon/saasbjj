/**
 * Regras puras do "acesso ao portal" de um aluno (quem entra, com qual e-mail, como redefinir a senha).
 *
 * Quem tem login: o aluno maior de idade entra com a própria conta; o aluno MENOR não tem conta, quem entra é o responsável
 * (o pagador é a conta que o portal cria na matrícula). Por isso a ficha mostra o e-mail de cada pessoa que pode entrar.
 */

export const SENHA_MINIMA = 8;
export const SENHA_MAXIMA = 72;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** E-mail em minúsculas e sem espaços, ou `null` se não parece um e-mail. */
export function emailNormalizado(valor: string | null | undefined): string | null {
  const e = (valor ?? "").trim().toLowerCase();
  return EMAIL_RE.test(e) ? e : null;
}

/** Mensagem de erro para uma senha digitada pela administração, ou `null` se serve. */
export function erroDaSenha(senha: string): string | null {
  if (senha.length < SENHA_MINIMA) return `A senha precisa ter pelo menos ${SENHA_MINIMA} caracteres.`;
  if (senha.length > SENHA_MAXIMA) return `A senha pode ter no máximo ${SENHA_MAXIMA} caracteres.`;
  if (/\s/.test(senha)) return "A senha não pode ter espaços.";
  return null;
}

const MAIUSCULAS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const MINUSCULAS = "abcdefghijkmnopqrstuvwxyz";
const NUMEROS = "23456789";

/**
 * Senha temporária fácil de ditar por telefone: sem letras parecidas (O/0, l/1/I), com maiúscula, minúscula e número.
 * `sortear(n)` devolve um inteiro de 0 a n-1 (no servidor, `crypto.randomInt`; nos testes, um gerador fixo).
 */
export function gerarSenhaTemporaria(sortear: (n: number) => number, tamanho = 10): string {
  const todos = MAIUSCULAS + MINUSCULAS + NUMEROS;
  const pegar = (conjunto: string) => conjunto.charAt(sortear(conjunto.length));
  const chars = [pegar(MAIUSCULAS), pegar(MINUSCULAS), pegar(NUMEROS)];
  while (chars.length < tamanho) chars.push(pegar(todos));
  // Embaralha (Fisher-Yates) para a maiúscula/minúscula/número não ficarem sempre no começo.
  for (let i = chars.length - 1; i > 0; i--) {
    const j = sortear(i + 1);
    [chars[i], chars[j]] = [chars[j]!, chars[i]!];
  }
  return chars.join("");
}

export interface PessoaDeAcesso {
  tipo: "aluno" | "responsavel";
  id: string;
  nome: string;
  email: string | null;
  cpf: string | null;
  userId: string | null;
  parentesco: string | null;
  pagador: boolean;
}

export interface ResponsavelVinculado {
  id: string;
  nome: string;
  email: string | null;
  cpf: string | null;
  userId: string | null;
  parentesco: string | null;
  pagador: boolean;
}

/**
 * Quem pode entrar no portal por este aluno. Maior de idade: ele mesmo. Menor: os responsáveis (o pagador primeiro) e, se por
 * acaso o próprio menor já tem conta, ele também.
 */
export function pessoasDeAcesso(
  aluno: { id: string; nome: string; email: string | null; cpf: string | null; userId: string | null; menor: boolean },
  responsaveis: readonly ResponsavelVinculado[],
): PessoaDeAcesso[] {
  const doAluno: PessoaDeAcesso = { tipo: "aluno", id: aluno.id, nome: aluno.nome, email: aluno.email, cpf: aluno.cpf, userId: aluno.userId, parentesco: null, pagador: false };
  if (!aluno.menor) return [doAluno];
  const resp = [...responsaveis]
    .sort((a, b) => Number(b.pagador) - Number(a.pagador) || a.nome.localeCompare(b.nome, "pt-BR"))
    .map<PessoaDeAcesso>((g) => ({ tipo: "responsavel", id: g.id, nome: g.nome, email: g.email, cpf: g.cpf, userId: g.userId, parentesco: g.parentesco, pagador: g.pagador }));
  return aluno.userId ? [doAluno, ...resp] : resp;
}

/** O e-mail do cadastro é diferente do e-mail com que a conta entra? (foi o que travou o acesso de uma mãe.) */
export function emailsDivergem(cadastro: string | null, login: string | null): boolean {
  const a = emailNormalizado(cadastro);
  const b = emailNormalizado(login);
  return a !== null && b !== null && a !== b;
}

/** Sem modo CPF (P0): senha inicial nunca é dado conhecido da pessoa. */
export type ModoDeSenha = "gerar" | "definir";

/** Só dígitos do CPF, ou `null` se não tem 11. */
export function cpfSoDigitos(cpf: string | null | undefined): string | null {
  const d = (cpf ?? "").replace(/\D/g, "");
  return d.length === 11 ? d : null;
}
