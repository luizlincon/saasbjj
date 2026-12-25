import { academiaDoContexto } from "@/lib/tenant.server";
import { cpfSoDigitos, emailNormalizado, emailsDivergem, erroDaSenha, gerarSenhaTemporaria, pessoasDeAcesso, type ModoDeSenha, type PessoaDeAcesso } from "@/lib/acesso-aluno";

/**
 * Acesso ao portal de um aluno, pela administração: ver com qual e-mail cada pessoa entra e redefinir (ou criar) a senha.
 * Server-only (usa a chave de serviço). A autorização (só administração) é checada por quem chama.
 *
 * A senha nunca é registrada em log. Depois de qualquer redefinição a pessoa é obrigada a trocá-la no primeiro acesso
 * (`profiles.must_change_password`), então a senha que a administração define ou gera é só a de passagem.
 */

type Cliente = any;

export interface AcessoDaPessoa {
  chave: string;
  tipo: "aluno" | "responsavel";
  id: string;
  nome: string;
  parentesco: string | null;
  pagador: boolean;
  /** E-mail guardado no cadastro. */
  emailCadastro: string | null;
  /** `true` quando já existe conta de login. */
  temConta: boolean;
  /** E-mail com que a conta realmente entra (pode ser diferente do cadastro). */
  emailLogin: string | null;
  ultimoAcesso: string | null;
  /** A pessoa ainda precisa trocar a senha inicial no próximo acesso. */
  trocarSenha: boolean | null;
  divergente: boolean;
  /** CPF cadastrado (não é mais senha; mantido para a ficha). */
  temCpf: boolean;
}

export interface AcessosDoAluno {
  aluno: { id: string; nome: string; menor: boolean };
  pessoas: AcessoDaPessoa[];
}

async function carregarPessoas(admin: Cliente, studentId: string): Promise<{ aluno: { id: string; nome: string; menor: boolean }; pessoas: PessoaDeAcesso[] }> {
  const { data: s, error } = await admin.from("students").select("id, full_name, email, cpf, is_minor, user_id").eq("id", studentId).maybeSingle();
  if (error || !s) throw new Error("Aluno não encontrado.");
  const { data: ligacoes, error: eG } = await admin
    .from("guardian_students")
    .select("relationship, is_payer, guardians(id, full_name, email, cpf, user_id)")
    .eq("student_id", studentId);
  if (eG) throw new Error("Não consegui ler os responsáveis do aluno.");
  const responsaveis = ((ligacoes ?? []) as any[]).flatMap((l) =>
    l.guardians
      ? [{ id: l.guardians.id as string, nome: l.guardians.full_name as string, email: (l.guardians.email as string | null) ?? null, cpf: (l.guardians.cpf as string | null) ?? null, userId: (l.guardians.user_id as string | null) ?? null, parentesco: (l.relationship as string | null) ?? null, pagador: l.is_payer === true }]
      : [],
  );
  const pessoas = pessoasDeAcesso({ id: s.id, nome: s.full_name, email: s.email ?? null, cpf: s.cpf ?? null, userId: s.user_id ?? null, menor: s.is_minor === true }, responsaveis);
  return { aluno: { id: s.id, nome: s.full_name, menor: s.is_minor === true }, pessoas };
}

/** Para cada pessoa que pode entrar: e-mail do cadastro, e-mail de login, último acesso e se há conta. */
export async function consultarAcessos(admin: Cliente, studentId: string): Promise<AcessosDoAluno> {
  const { aluno, pessoas } = await carregarPessoas(admin, studentId);
  const lista: AcessoDaPessoa[] = [];
  for (const p of pessoas) {
    let emailLogin: string | null = null;
    let ultimoAcesso: string | null = null;
    let trocarSenha: boolean | null = null;
    if (p.userId) {
      const { data: u } = await admin.auth.admin.getUserById(p.userId);
      emailLogin = (u?.user?.email as string | undefined) ?? null;
      ultimoAcesso = (u?.user?.last_sign_in_at as string | undefined) ?? null;
      const { data: perfil } = await admin.from("profiles").select("must_change_password").eq("id", p.userId).maybeSingle();
      trocarSenha = perfil ? perfil.must_change_password === true : null;
    }
    lista.push({
      chave: `${p.tipo}:${p.id}`,
      tipo: p.tipo,
      id: p.id,
      nome: p.nome,
      parentesco: p.parentesco,
      pagador: p.pagador,
      emailCadastro: p.email,
      temConta: p.userId !== null,
      emailLogin,
      ultimoAcesso,
      trocarSenha,
      divergente: emailsDivergem(p.email, emailLogin),
      temCpf: cpfSoDigitos(p.cpf) !== null,
    });
  }
  return { aluno, pessoas: lista };
}

export interface PedidoDeAcesso {
  studentId: string;
  alvo: { tipo: "aluno" | "responsavel"; id: string };
  modo: ModoDeSenha;
  /** Só para `definir`. */
  senha?: string | undefined;
  /** Corrige o e-mail de login (e do cadastro) antes de redefinir. */
  novoEmail?: string | undefined;
}

export interface ResultadoDeAcesso {
  /** `true` quando não havia conta e ela foi criada agora. */
  criada: boolean;
  emailLogin: string;
  /** A senha provisória, devolvida UMA vez e só para `gerar`; no `definir` a administração já sabe. */
  senhaGerada?: string;
}

export interface DepsAcesso {
  admin: Cliente;
  /** Inteiro aleatório de 0 a n-1 (`crypto.randomInt` no servidor). */
  sortear: (n: number) => number;
}

export async function aplicarAcesso(p: PedidoDeAcesso, deps: DepsAcesso): Promise<ResultadoDeAcesso> {
  const { admin } = deps;
  const { pessoas } = await carregarPessoas(admin, p.studentId);
  // O alvo precisa ser uma das pessoas que entram por este aluno: nunca redefinir senha de quem não tem ligação com ele.
  const alvo = pessoas.find((x) => x.tipo === p.alvo.tipo && x.id === p.alvo.id);
  if (!alvo) throw new Error("Essa pessoa não tem ligação com este aluno.");
  const tabela = alvo.tipo === "aluno" ? "students" : "guardians";

  const { data: linha } = await admin.from(tabela).select("id, full_name, email, cpf, user_id, people_id").eq("id", alvo.id).maybeSingle();
  if (!linha) throw new Error("Cadastro não encontrado.");

  const novoEmail = p.novoEmail?.trim() ? emailNormalizado(p.novoEmail) : null;
  if (p.novoEmail?.trim() && !novoEmail) throw new Error("E-mail inválido.");

  let senha: string;
  let senhaGerada: string | undefined;
  if ((p.modo as string) === "cpf") {
    // P0: senha inicial nunca é o CPF (dado que circula em todo cadastro). Chamada antiga é recusada.
    throw new Error("Senha igual ao CPF não é mais permitida. Gere uma senha aleatória.");
  } else if (p.modo === "gerar") {
    senha = gerarSenhaTemporaria(deps.sortear);
    senhaGerada = senha;
  } else {
    const erro = erroDaSenha(p.senha ?? "");
    if (erro) throw new Error(erro);
    if (cpfSoDigitos(linha.cpf) && (p.senha ?? "").replace(/\D/g, "") === cpfSoDigitos(linha.cpf)) throw new Error("Escolha uma senha diferente do CPF da pessoa.");
    senha = p.senha as string;
  }

  let userId: string | null = linha.user_id ?? null;
  let criada = false;
  let emailLogin: string;

  if (userId) {
    const { data: atual } = await admin.auth.admin.getUserById(userId);
    const emailAtual = (atual?.user?.email as string | undefined) ?? null;
    emailLogin = novoEmail ?? emailAtual ?? "";
    const { error } = await admin.auth.admin.updateUserById(userId, { password: senha, ...(novoEmail && novoEmail !== emailAtual ? { email: novoEmail, email_confirm: true } : {}) });
    if (error) throw new Error(traduzirErro(error.message));
  } else {
    const email = novoEmail ?? emailNormalizado(linha.email);
    if (!email) throw new Error("Esta pessoa não tem e-mail válido cadastrado. Informe o e-mail para criar o acesso.");
    const { data: criado, error } = await admin.auth.admin.createUser({ email, password: senha, email_confirm: true, app_metadata: { academia_id: academiaDoContexto() ?? undefined }, user_metadata: { full_name: linha.full_name, phone: null } });
    if (error || !criado?.user?.id) throw new Error(traduzirErro(error?.message ?? "Não consegui criar o acesso."));
    userId = criado.user.id as string;
    criada = true;
    emailLogin = email;
    await admin.from(tabela).update({ user_id: userId }).eq("id", alvo.id).is("user_id", null);
    if (linha.people_id) await admin.from("people").update({ user_id: userId }).eq("id", linha.people_id).is("user_id", null);
  }

  // A pessoa troca a senha no primeiro acesso, qualquer que seja a forma de redefinir.
  await admin.from("profiles").update({ must_change_password: true }).eq("id", userId);

  // E-mail corrigido: o cadastro acompanha o login (senão o aviso de cobrança continuaria indo para o e-mail errado).
  if (novoEmail) {
    await admin.from(tabela).update({ email: novoEmail }).eq("id", alvo.id);
    if (linha.people_id) await admin.from("people").update({ email: novoEmail }).eq("id", linha.people_id);
  }

  return { criada, emailLogin, ...(senhaGerada ? { senhaGerada } : {}) };
}

function traduzirErro(msg: string): string {
  if (/already|registered|exists|duplicate/i.test(msg)) return "Esse e-mail já pertence a outra conta. Use outro e-mail ou fale com o suporte.";
  if (/password/i.test(msg)) return "O sistema recusou essa senha. Tente outra.";
  return msg || "Não consegui concluir.";
}
