/** Recebimento pelo FlowFight: o dono informa nome, CPF e chave Pix; o sistema recebe e repassa. Regras puras. */
import { isValidCPF, onlyDigits } from "@/lib/format";
import type { ConfigRepasse, TipoChavePix } from "@/lib/repasse";

export const TIPOS_DE_CHAVE: { valor: TipoChavePix; rotulo: string }[] = [
  { valor: "CPF", rotulo: "CPF" },
  { valor: "PHONE", rotulo: "Celular" },
  { valor: "EMAIL", rotulo: "E-mail" },
  { valor: "EVP", rotulo: "Chave aleatória" },
  { valor: "CNPJ", rotulo: "CNPJ" },
];

/** Depois de trocar a chave Pix, o repasse espera este tempo: dá ao dono a chance de notar uma troca que não foi dele. */
export const ESPERA_APOS_TROCA_MS = 24 * 60 * 60_000;

export interface DadosDeRecebimento {
  nome: string;
  cpf: string;
  pixTipo: TipoChavePix;
  pixChave: string;
}

/** Chave no formato que o banco espera, ou null. */
export function normalizarChavePix(tipo: TipoChavePix, bruta: string): string | null {
  const texto = bruta.trim();
  const digitos = onlyDigits(texto);
  switch (tipo) {
    case "CPF":
      return isValidCPF(digitos) ? digitos : null;
    case "CNPJ":
      return digitos.length === 14 ? digitos : null;
    case "PHONE": {
      const local = digitos.length > 11 && digitos.startsWith("55") ? digitos.slice(2) : digitos;
      return local.length === 11 ? local : null;
    }
    case "EMAIL":
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(texto) && texto.length <= 140 ? texto.toLowerCase() : null;
    case "EVP":
      return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(texto) ? texto.toLowerCase() : null;
    default:
      return null;
  }
}

export function validarRecebimento(e: DadosDeRecebimento): { ok: true; valor: DadosDeRecebimento } | { ok: false; erro: string } {
  const nome = e.nome.replace(/\s+/g, " ").trim();
  if (nome.length < 5 || nome.length > 120 || !nome.includes(" ")) return { ok: false, erro: "Informe o nome completo." };
  const cpf = onlyDigits(e.cpf);
  if (!isValidCPF(cpf)) return { ok: false, erro: "CPF inválido." };
  const pixChave = normalizarChavePix(e.pixTipo, e.pixChave);
  if (!pixChave) return { ok: false, erro: "A chave Pix não combina com o tipo escolhido." };
  return { ok: true, valor: { nome, cpf, pixTipo: e.pixTipo, pixChave } };
}

export const recebimentoLigado = (env: Record<string, string | undefined>): boolean =>
  (env["RECEBIMENTO_FLOWFIGHT"] ?? "").trim().toLowerCase() === "sim" && !!env["ASAAS_API_KEY"];

/** Destino do repasse desta academia, no formato do motor de repasse. */
export function configDaAcademia(
  env: Record<string, string | undefined>,
  linha: { pix_tipo: string; pix_chave: string; atualizado_em: string } | null,
  agora: Date = new Date(),
): ConfigRepasse {
  if (!linha) return { ligado: false, chave: "", tipo: "CPF" };
  const liberada = agora.getTime() - new Date(linha.atualizado_em).getTime() >= ESPERA_APOS_TROCA_MS;
  return { ligado: recebimentoLigado(env) && liberada, chave: linha.pix_chave, tipo: linha.pix_tipo as TipoChavePix };
}

/** Mostra só o final (a tela nunca devolve o CPF nem a chave inteiros). */
export const mascarar = (valor: string): string => (valor.length <= 4 ? valor : `•••• ${valor.slice(-4)}`);
