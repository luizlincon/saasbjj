// Permissões por colaborador (aba Colaboradores). A administração tem todas; o professor tem as que forem ligadas.
// O banco é quem garante (`tem_permissao`/`usuario_tem_permissao`); este arquivo é o catálogo e os textos da tela.

export const PERMISSOES = ["alunos_ver", "chamada", "terminal", "cadastro_facial", "graduar"] as const;
export type Permissao = (typeof PERMISSOES)[number];

export const SOBRE_PERMISSAO: Record<Permissao, { rotulo: string; descricao: string; area: "Alunos e chamada" | "Cadastro facial e graduação" }> = {
  alunos_ver: { rotulo: "Ver alunos", descricao: "Lista e ficha dos alunos de toda a academia (sem valores financeiros).", area: "Alunos e chamada" },
  chamada: { rotulo: "Fazer chamada", descricao: "Lançar presença manual nas aulas.", area: "Alunos e chamada" },
  terminal: { rotulo: "Terminal facial", descricao: "Operar o terminal de reconhecimento e ver os não identificados.", area: "Alunos e chamada" },
  cadastro_facial: { rotulo: "Cadastro facial", descricao: "Cadastrar e desativar o rosto do aluno.", area: "Cadastro facial e graduação" },
  graduar: { rotulo: "Graduar", descricao: "Registrar troca de faixa e grau dos alunos.", area: "Cadastro facial e graduação" },
};

/** O que o professor recebe ao ser cadastrado (cadastro facial fica a critério da administração). */
export const PERMISSOES_PADRAO_PROFESSOR: Permissao[] = ["alunos_ver", "chamada", "terminal", "graduar"];

/**
 * Banco ainda SEM a migration de permissões (função ou tabela inexistente). Nesse caso o sistema volta à regra de antes
 * (pelo papel) em vez de travar o terminal, a chamada e as fotos. Com a migration aplicada, isto nunca dispara.
 */
export function migracaoPendente(erro: unknown): boolean {
  const e = erro as { code?: unknown } | null;
  return !!e && typeof e.code === "string" && ["PGRST202", "PGRST205", "42883", "42P01"].includes(e.code);
}

/** Regra de antes da migration: administração tem tudo; professor tem o padrão (cadastro facial só a administração). */
export function permitidoPeloPapel(papeis: readonly string[], permissao: Permissao): boolean {
  if (papeis.includes("admin") || papeis.includes("admin_master")) return true;
  return papeis.includes("teacher") && PERMISSOES_PADRAO_PROFESSOR.includes(permissao);
}

export const ehPermissao = (p: string): p is Permissao => (PERMISSOES as readonly string[]).includes(p);

export type FiltroColaborador = "professores" | "administracao" | "todos";

export interface PessoaComAcesso {
  full_name: string | null;
  email: string | null;
  roles: string[];
}

/** Filtro da aba: alunos sem outro papel nunca aparecem; "todos" é quem tem algum papel de equipe. */
export function filtrarColaboradores<T extends PessoaComAcesso>(pessoas: T[], filtro: FiltroColaborador, busca: string): T[] {
  const termo = busca
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();
  const sem = (s: string | null) =>
    (s ?? "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase();
  return pessoas
    .filter((p) => {
      const adm = p.roles.includes("admin") || p.roles.includes("admin_master");
      const prof = p.roles.includes("teacher");
      if (filtro === "professores") return prof;
      if (filtro === "administracao") return adm;
      return adm || prof;
    })
    .filter((p) => !termo || sem(p.full_name).includes(termo) || sem(p.email).includes(termo))
    .sort((a, b) => sem(a.full_name).localeCompare(sem(b.full_name)));
}
