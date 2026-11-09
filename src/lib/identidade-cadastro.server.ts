/**
 * Regras de identidade da matrícula pública (servidor). Decidem, ANTES de gravar qualquer coisa, se os dados informados podem
 * reaproveitar uma pessoa que já existe (`people`, chave = CPF) ou se isso seria misturar pessoas diferentes.
 *
 * O CPF identifica a pessoa; nome e data de nascimento têm de combinar. E-mail e telefone NÃO identificam ninguém: um
 * e-mail repetido (ex.: o menor usando o e-mail do responsável) é normal e não funde cadastros.
 *
 * Recusas:
 *  - `cpf_igual_ao_responsavel`: o CPF do menor é o do responsável. Sem esta regra o filho virava a MESMA pessoa do responsável
 *    (e, com dois filhos, o segundo sobrescrevia o primeiro).
 *  - `cpf_de_outra_pessoa`: o CPF já existe com outro nome ou outra data de nascimento. Sem esta regra a matrícula reaproveitava
 *    o cadastro de outra pessoa e podia trocar nome, telefone e e-mail dela.
 *  - `responsavel_invalido`: faltam os dados do responsável.
 */

export type MotivoRecusaIdentidade = "cpf_igual_ao_responsavel" | "cpf_de_outra_pessoa" | "responsavel_invalido";

export const MENSAGEM_RECUSA: Record<MotivoRecusaIdentidade, string> = {
  cpf_igual_ao_responsavel:
    "O CPF do aluno é igual ao do responsável. O menor deve ter o próprio CPF; se não tiver, deixe o campo em branco.",
  cpf_de_outra_pessoa:
    "Este CPF já está cadastrado com outros dados (nome ou data de nascimento diferentes). Confira o CPF ou fale com a recepção.",
  responsavel_invalido: "Informe os dados do responsável para matricular um menor.",
};

export type ResultadoIdentidade =
  | { ok: true; existingPersonId: string | undefined }
  | { ok: false; motivo: MotivoRecusaIdentidade; mensagem: string };

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const partes = (nome: string) => semAcento(nome).split(/\s+/).filter(Boolean);
export const apenasDigitos = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");

/**
 * Mesma pessoa? Se as duas datas de nascimento existem, têm de ser iguais. O nome combina quando é igual ou quando o primeiro e
 * o último nome são iguais (aceita "Maria da Silva" × "Maria Souza da Silva"). Falta de dado não reprova, mas nome é obrigatório.
 */
export function mesmaPessoa(
  a: { full_name?: string | null; birth_date?: string | null },
  b: { full_name?: string | null; birth_date?: string | null },
): boolean {
  if (a.birth_date && b.birth_date && a.birth_date.slice(0, 10) !== b.birth_date.slice(0, 10)) return false;
  const na = partes(a.full_name ?? "");
  const nb = partes(b.full_name ?? "");
  if (na.length === 0 || nb.length === 0) return false;
  if (na.join(" ") === nb.join(" ")) return true;
  return na.length > 1 && nb.length > 1 && na[0] === nb[0] && na[na.length - 1] === nb[nb.length - 1];
}

export interface EntradaIdentidade {
  tipo: "adulto" | "kids";
  aluno: { full_name: string; birth_date?: string | null; cpf?: string | null };
  responsavel?: { full_name: string; cpf?: string | null } | undefined;
  /** Enviado pelo navegador: só vale se pertencer ao usuário logado (senão é descartado e usa-se o CPF do responsável). */
  existingPersonId?: string | undefined;
  authUserId: string | null;
}

type Linha = Record<string, any>;

const recusa = (motivo: MotivoRecusaIdentidade): ResultadoIdentidade => ({ ok: false, motivo, mensagem: MENSAGEM_RECUSA[motivo] });

async function pessoaPorCpf(admin: any, cpf: string): Promise<Linha | null> {
  const { data } = await admin.from("people").select("id, full_name, birth_date, cpf, user_id").eq("cpf", cpf).maybeSingle();
  return (data as Linha | null) ?? null;
}

export async function validarIdentidade(admin: any, e: EntradaIdentidade): Promise<ResultadoIdentidade> {
  const cpfAluno = apenasDigitos(e.aluno.cpf);
  const cpfResp = apenasDigitos(e.responsavel?.cpf);
  let existingPersonId = e.existingPersonId;

  if (e.tipo === "kids") {
    // O menor nunca pode ser a mesma pessoa do responsável.
    if (cpfAluno && cpfResp && cpfAluno === cpfResp) return recusa("cpf_igual_ao_responsavel");

    // O responsável "já cadastrado" vem do navegador: só vale se for o do próprio usuário logado.
    if (existingPersonId) {
      const { data: p } = await admin.from("people").select("id, user_id, cpf").eq("id", existingPersonId).maybeSingle();
      const dele = !!p && !!e.authUserId && (p as Linha)["user_id"] === e.authUserId;
      if (!dele) existingPersonId = undefined;
      else if (cpfAluno && apenasDigitos((p as Linha)["cpf"]) === cpfAluno) return recusa("cpf_igual_ao_responsavel");
    }

    if (!existingPersonId) {
      if (!e.responsavel?.full_name || !cpfResp) return recusa("responsavel_invalido");
      const resp = await pessoaPorCpf(admin, cpfResp);
      if (resp && !mesmaPessoa(resp, { full_name: e.responsavel.full_name })) return recusa("cpf_de_outra_pessoa");
    }
  }

  if (cpfAluno) {
    const existente = await pessoaPorCpf(admin, cpfAluno);
    if (existente && !mesmaPessoa(existente, e.aluno)) return recusa("cpf_de_outra_pessoa");
  }

  return { ok: true, existingPersonId };
}
