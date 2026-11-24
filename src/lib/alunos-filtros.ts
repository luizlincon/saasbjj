/**
 * Filtros e ordenação da lista de alunos. Funções puras: recebem as linhas já lidas e a data de hoje (Brasília,
 * `YYYY-MM-DD`), então o resultado não depende do relógio nem do fuso do servidor.
 */

export interface AlunoDaLista {
  id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  birth_date: string | null;
  status: string;
  belt: string;
  degree: number | null;
  is_minor: boolean | null;
  photo_url: string | null;
  /** `timestamptz` de quando o cadastro foi criado. */
  created_at: string;
  /** Responsáveis (só chegam para a administração). */
  responsaveis: { nome: string; email: string | null; pagador: boolean }[];
  /** Leitor facial: `cadastrada` (ativa e com consentimento), `desativada`, `pendente` (precisa recadastrar) ou `nenhuma`. */
  biometria: SituacaoBiometria;
}

export type SituacaoBiometria = "cadastrada" | "desativada" | "pendente" | "nenhuma";

/** Situação do leitor facial a partir da linha de `student_facial_status` (ou `null` se o aluno nunca cadastrou). */
export function situacaoBiometria(perfil: { active: boolean | null; consent_given: boolean | null; status: string | null } | null | undefined): SituacaoBiometria {
  if (!perfil) return "nenhuma";
  if (perfil.active && perfil.consent_given) return "cadastrada";
  if (perfil.status === "pendente_recadastro") return "pendente";
  if (perfil.status === "desativado") return "desativada";
  return "nenhuma";
}

export type FaixaDeIdade = "todas" | "kids" | "teen" | "jovem" | "adulto" | "veterano";

/** Cada faixa de idade com o rótulo e os limites (inclusivos). */
export const FAIXAS_DE_IDADE: { valor: FaixaDeIdade; rotulo: string; de: number; ate: number }[] = [
  { valor: "todas", rotulo: "Todas as idades", de: 0, ate: 200 },
  { valor: "kids", rotulo: "Kids (até 12)", de: 0, ate: 12 },
  { valor: "teen", rotulo: "Adolescentes (13 a 17)", de: 13, ate: 17 },
  { valor: "jovem", rotulo: "Adultos (18 a 29)", de: 18, ate: 29 },
  { valor: "adulto", rotulo: "Adultos (30 a 39)", de: 30, ate: 39 },
  { valor: "veterano", rotulo: "40 anos ou mais", de: 40, ate: 200 },
];

export type OrdemDaLista = "nome" | "recentes" | "idade_asc" | "idade_desc";

export const ORDENS: { valor: OrdemDaLista; rotulo: string }[] = [
  { valor: "nome", rotulo: "Nome (A a Z)" },
  { valor: "recentes", rotulo: "Cadastro mais recente" },
  { valor: "idade_asc", rotulo: "Mais novos primeiro" },
  { valor: "idade_desc", rotulo: "Mais velhos primeiro" },
];

export type FiltroBiometria = "todos" | "com" | "sem";

export interface Filtros {
  termo: string;
  /** `todos` ou o status exato do aluno (`ativo`, `inativo`, `inadimplente`...). */
  status: string;
  /** Só quem se cadastrou nos últimos `DIAS_RECENTES` dias. */
  recentes: boolean;
  idade: FaixaDeIdade;
  /** Faixas (cores) marcadas; vazio = todas. */
  faixas: readonly string[];
  /** `com` = leitor facial cadastrado; `sem` = qualquer outra situação (nunca cadastrou, desativada ou a recadastrar). */
  biometria: FiltroBiometria;
}

export const FILTROS_VAZIOS: Filtros = { termo: "", status: "todos", recentes: false, idade: "todas", faixas: [], biometria: "todos" };

export const DIAS_RECENTES = 30;

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const soDigitos = (t: string) => t.replace(/\D/g, "");

/** Idade completa em `hoje`; `null` sem data de nascimento válida. */
export function idadeEm(nascimento: string | null | undefined, hoje: string): number | null {
  if (!nascimento || !/^\d{4}-\d{2}-\d{2}/.test(nascimento)) return null;
  const [a, m, d] = nascimento.slice(0, 10).split("-").map(Number) as [number, number, number];
  const [ah, mh, dh] = hoje.split("-").map(Number) as [number, number, number];
  let idade = ah - a;
  if (mh < m || (mh === m && dh < d)) idade--;
  return idade >= 0 ? idade : null;
}

/** Dia (Brasília) de um `timestamptz`. */
function diaBrasilia(iso: string): string {
  return new Date(new Date(iso).getTime() - 3 * 3_600_000).toISOString().slice(0, 10);
}

function diasEntre(de: string, ate: string): number {
  const [a1, m1, d1] = de.split("-").map(Number) as [number, number, number];
  const [a2, m2, d2] = ate.split("-").map(Number) as [number, number, number];
  return Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86_400_000);
}

/** Cadastrado há no máximo `DIAS_RECENTES` dias. */
export function ehRecente(a: Pick<AlunoDaLista, "created_at">, hoje: string): boolean {
  const dias = diasEntre(diaBrasilia(a.created_at), hoje);
  return dias >= 0 && dias <= DIAS_RECENTES;
}

/**
 * Busca por nome, telefone, e-mail (do aluno ou do responsável) e nome do responsável. Sem acento e sem diferenciar
 * maiúscula; telefone casa pelos dígitos, com ou sem máscara.
 */
function casaTermo(a: AlunoDaLista, termo: string): boolean {
  const q = semAcento(termo.trim());
  if (!q) return true;
  const digitos = soDigitos(q);
  const textos = [a.full_name, a.email ?? "", ...a.responsaveis.flatMap((r) => [r.nome, r.email ?? ""])].map(semAcento);
  if (textos.some((t) => t.includes(q))) return true;
  return digitos.length >= 3 && soDigitos(a.phone ?? "").includes(digitos);
}

export function filtrarAlunos(alunos: readonly AlunoDaLista[], f: Filtros, hoje: string): AlunoDaLista[] {
  const faixaIdade = FAIXAS_DE_IDADE.find((x) => x.valor === f.idade);
  const faixas = new Set(f.faixas);
  return alunos.filter((a) => {
    if (f.status !== "todos" && a.status !== f.status) return false;
    if (f.recentes && !ehRecente(a, hoje)) return false;
    if (faixas.size > 0 && !faixas.has(a.belt)) return false;
    if (f.biometria === "com" && a.biometria !== "cadastrada") return false;
    if (f.biometria === "sem" && a.biometria === "cadastrada") return false;
    if (faixaIdade && f.idade !== "todas") {
      const idade = idadeEm(a.birth_date, hoje);
      if (idade === null || idade < faixaIdade.de || idade > faixaIdade.ate) return false;
    }
    return casaTermo(a, f.termo);
  });
}

export function ordenarAlunos(alunos: readonly AlunoDaLista[], ordem: OrdemDaLista, hoje: string): AlunoDaLista[] {
  const porNome = (a: AlunoDaLista, b: AlunoDaLista) => a.full_name.localeCompare(b.full_name, "pt-BR");
  const copia = [...alunos];
  if (ordem === "recentes") return copia.sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : porNome(a, b)));
  if (ordem === "idade_asc" || ordem === "idade_desc") {
    const sinal = ordem === "idade_asc" ? 1 : -1;
    // Quem não tem data de nascimento vai sempre para o fim, nas duas direções.
    return copia.sort((a, b) => {
      const ia = idadeEm(a.birth_date, hoje);
      const ib = idadeEm(b.birth_date, hoje);
      if (ia === null && ib === null) return porNome(a, b);
      if (ia === null) return 1;
      if (ib === null) return -1;
      return (ia - ib) * sinal || porNome(a, b);
    });
  }
  return copia.sort(porNome);
}

/** Quantos alunos têm e quantos não têm o leitor facial cadastrado. */
export function contarBiometria(alunos: readonly Pick<AlunoDaLista, "biometria">[]): { com: number; sem: number } {
  const com = alunos.filter((a) => a.biometria === "cadastrada").length;
  return { com, sem: alunos.length - com };
}

/** Quantos alunos há em cada status (para os números nos botões de filtro). */
export function contarPorStatus(alunos: readonly Pick<AlunoDaLista, "status">[]): Record<string, number> {
  const mapa: Record<string, number> = { todos: alunos.length };
  for (const a of alunos) mapa[a.status] = (mapa[a.status] ?? 0) + 1;
  return mapa;
}

export function haFiltroAtivo(f: Filtros): boolean {
  return f.termo.trim() !== "" || f.status !== "todos" || f.recentes || f.idade !== "todas" || f.faixas.length > 0 || f.biometria !== "todos";
}
