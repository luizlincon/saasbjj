import { onlyDigits } from "@/lib/format";

export type DadosCadastro = { nome: string; telefone: string | null; nascimento: string };

export type ResultadoCadastro = { ok: true; dados: DadosCadastro } | { ok: false; erro: string };

/** Valida e normaliza o que o super admin digitou (telefone só com dígitos, nome sem espaços sobrando). */
export function validarCadastro(entrada: { nome: string; telefone: string; nascimento: string }, hojeISO: string): ResultadoCadastro {
  const nome = entrada.nome.replace(/\s+/g, " ").trim();
  if (nome.length < 3) return { ok: false, erro: "Digite o nome completo (mínimo 3 letras)." };
  if (nome.length > 120) return { ok: false, erro: "Nome muito longo (máximo 120 letras)." };

  const digitos = onlyDigits(entrada.telefone);
  if (digitos !== "" && (digitos.length < 10 || digitos.length > 11)) {
    return { ok: false, erro: "Telefone inválido: use DDD + número (10 ou 11 dígitos)." };
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(entrada.nascimento)) return { ok: false, erro: "Informe a data de nascimento." };
  const [a, m, d] = entrada.nascimento.split("-").map(Number) as [number, number, number];
  const data = new Date(Date.UTC(a, m - 1, d));
  if (data.getUTCFullYear() !== a || data.getUTCMonth() !== m - 1 || data.getUTCDate() !== d) {
    return { ok: false, erro: "Data de nascimento inválida." };
  }
  if (entrada.nascimento > hojeISO || a < 1900) return { ok: false, erro: "Data de nascimento inválida." };

  return { ok: true, dados: { nome, telefone: digitos === "" ? null : digitos, nascimento: entrada.nascimento } };
}
