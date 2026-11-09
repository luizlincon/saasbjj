import { isValidCPF } from "@/lib/format";
import { nomeAbreviado } from "@/lib/segunda-via";
import { apenasDigitos } from "@/lib/identidade-cadastro.server";

/**
 * "Você é o aluno X?": localiza quem já é aluno (ou responsável) para cadastrar um dependente (filho ou cônjuge) no nome dele.
 *
 * Privacidade: quem NÃO está logado como essa pessoa só vê o nome abreviado ("Luiz L."), nunca o completo nem contato, e o
 * servidor não devolve identificador nenhum. Na hora de cadastrar, o servidor confere de novo CPF e nome completo
 * (`validarIdentidade`): saber só o CPF de alguém não basta para pendurar dependentes nele.
 * Quem está logado como essa pessoa recebe o nome completo e os próprios dados para preencher o formulário.
 */

type Linha = Record<string, any>;

export type ResultadoTitular =
  | { encontrado: false }
  | {
      encontrado: true;
      /** Nome para mostrar na pergunta: completo se a pessoa está logada como ela mesma, abreviado nos demais casos. */
      nomeExibicao: string;
      ehVoce: boolean;
      /** Só para quem está logado como essa pessoa. */
      dados?: { full_name: string; cpf: string; phone: string; email: string };
    };

async function pessoaDaSessao(admin: any, authUserId: string): Promise<Linha | null> {
  const { data } = await admin.from("people").select("id, full_name, cpf, user_id").eq("user_id", authUserId).maybeSingle();
  return (data as Linha | null) ?? null;
}

async function papelDaPessoa(admin: any, personId: string): Promise<{ phone: string | null; email: string | null } | null> {
  for (const tabela of ["students", "guardians"]) {
    const { data } = await admin.from(tabela).select("phone, email").eq("people_id", personId).limit(1).maybeSingle();
    if (data) return { phone: (data as Linha)["phone"] ?? null, email: (data as Linha)["email"] ?? null };
  }
  return null;
}

export async function localizarTitular(deps: { admin: any; cpf?: string | undefined; authUserId: string | null }): Promise<ResultadoTitular> {
  const { admin, authUserId } = deps;
  const cpf = apenasDigitos(deps.cpf);
  let pessoa: Linha | null = null;

  if (cpf) {
    if (!isValidCPF(cpf)) return { encontrado: false };
    const { data } = await admin.from("people").select("id, full_name, cpf, user_id").eq("cpf", cpf).maybeSingle();
    pessoa = (data as Linha | null) ?? null;
  } else if (authUserId) {
    pessoa = await pessoaDaSessao(admin, authUserId);
  }
  if (!pessoa) return { encontrado: false };

  // Só vale quem já é aluno ou responsável de alguém (uma pessoa solta, sem cadastro, não é titular).
  const papel = await papelDaPessoa(admin, String(pessoa["id"]));
  if (!papel) return { encontrado: false };

  const ehVoce = !!authUserId && pessoa["user_id"] === authUserId;
  const nome = String(pessoa["full_name"] ?? "");
  if (!ehVoce) return { encontrado: true, nomeExibicao: nomeAbreviado(nome), ehVoce: false };

  return {
    encontrado: true,
    nomeExibicao: nome,
    ehVoce: true,
    dados: { full_name: nome, cpf: apenasDigitos(String(pessoa["cpf"] ?? "")), phone: papel.phone ?? "", email: papel.email ?? "" },
  };
}
