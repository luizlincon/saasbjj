// Regras puras do cadastro de uma nova academia (tela pública `/criar-academia`).
import { slugDaAcademia, slugValido } from "@/lib/academia";

export const TRIAL_DIAS_PADRAO = 14;
/** Endereços que não podem virar slug (rotas e nomes reservados do sistema). */
export const SLUGS_RESERVADOS: ReadonlySet<string> = new Set([
  "admin", "api", "app", "www", "saas", "auth", "login", "painel", "suporte", "criar-academia", "loja", "matricula", "teste", "demo",
]);

export interface EntradaDoCadastro {
  nomeAcademia: string;
  slug: string;
  nomeDono: string;
  email: string;
  senha: string;
  telefone?: string | undefined;
}

export type ErrosDoCadastro = Partial<Record<keyof EntradaDoCadastro, string>>;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Slug sugerido a partir do nome (o dono pode editar). */
export function sugerirSlug(nomeAcademia: string): string {
  return slugDaAcademia(nomeAcademia);
}

export function validarCadastro(e: EntradaDoCadastro): ErrosDoCadastro {
  const erros: ErrosDoCadastro = {};
  const nome = e.nomeAcademia.trim();
  if (nome.length < 2 || nome.length > 120) erros.nomeAcademia = "Informe o nome da academia (2 a 120 letras).";
  if (!slugValido(e.slug)) erros.slug = "Endereço inválido: use letras minúsculas, números e hífen (2 a 50).";
  else if (SLUGS_RESERVADOS.has(e.slug)) erros.slug = "Este endereço é reservado. Escolha outro.";
  const dono = e.nomeDono.trim();
  if (dono.length < 3 || dono.length > 120) erros.nomeDono = "Informe seu nome completo.";
  if (!EMAIL.test(e.email.trim()) || e.email.length > 160) erros.email = "E-mail inválido.";
  if (e.senha.length < 8 || e.senha.length > 72) erros.senha = "A senha precisa ter de 8 a 72 caracteres.";
  else if (/^(.)\1+$/.test(e.senha) || /^(12345678|password|senha123|abcdefgh)/i.test(e.senha)) erros.senha = "Escolha uma senha menos óbvia.";
  if (e.telefone && !/^\+?[0-9 ()-]{8,20}$/.test(e.telefone.trim())) erros.telefone = "Telefone inválido.";
  return erros;
}

export const temErros = (e: ErrosDoCadastro): boolean => Object.keys(e).length > 0;
