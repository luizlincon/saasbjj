/**
 * Cadastro em massa (uso interno): leitura da lista colada e regra de vencimento. Funções puras, sem banco nem relógio.
 * Linha: `nome; nascimento; cpf; telefone; email; dia do vencimento` e, para menores, `; responsável; cpf; telefone; email`.
 * Separador: `;` ou TAB (planilha colada). Nascimento: `dd/mm/aaaa` ou `aaaa-mm-dd`.
 */
import { proximoVencimento, proximoVencimentoApos } from "./mensalidades";

export const MAX_LINHAS_MASSA = 60;
/** Mês para onde o cadastro em massa leva todos os vencimentos (dezembro). */
export const MES_DO_LOTE = 12;

export interface LinhaMassa {
  linha: number;
  nome: string;
  nascimento: string;
  cpf: string;
  telefone: string;
  email: string;
  diaVencimento: number;
  responsavel?: { nome: string; cpf: string; telefone: string; email: string };
}

export interface LinhaInvalida {
  linha: number;
  texto: string;
  erro: string;
}

const digitos = (s: string) => s.replace(/\D/g, "");

export function cpfValido(valor: string): boolean {
  const c = digitos(valor);
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
  for (const t of [9, 10]) {
    let soma = 0;
    for (let i = 0; i < t; i++) soma += Number(c[i]) * (t + 1 - i);
    const dv = ((soma * 10) % 11) % 10;
    if (dv !== Number(c[t])) return false;
  }
  return true;
}

/** `dd/mm/aaaa` ou `aaaa-mm-dd` → `aaaa-mm-dd`, ou null se a data não existir. */
export function normalizarData(valor: string): string | null {
  const v = valor.trim();
  let a: number, m: number, d: number;
  const br = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v);
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (br) [d, m, a] = [Number(br[1]), Number(br[2]), Number(br[3])];
  else if (iso) [a, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else return null;
  const dt = new Date(Date.UTC(a, m - 1, d));
  if (dt.getUTCFullYear() !== a || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  if (a < 1900) return null;
  return `${a}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function idadeEm(nascimentoISO: string, hojeISO: string): number {
  const [a, m, d] = nascimentoISO.split("-").map(Number) as [number, number, number];
  const [ha, hm, hd] = hojeISO.split("-").map(Number) as [number, number, number];
  return ha - a - (hm < m || (hm === m && hd < d) ? 1 : 0);
}

/**
 * Valida os campos de uma linha já separada. Devolve a linha limpa ou a mensagem do primeiro problema.
 * Menor de 18 exige responsável com CPF próprio; adulto não leva responsável.
 */
export function validarLinha(campos: string[], linha: number, hojeISO: string): LinhaMassa | string {
  const [nome = "", nasc = "", cpf = "", tel = "", email = "", dia = "", rNome = "", rCpf = "", rTel = "", rEmail = ""] = campos.map((c) => c.trim());
  if (nome.split(/\s+/).filter(Boolean).length < 2) return "Informe nome e sobrenome.";
  const nascimento = normalizarData(nasc);
  if (!nascimento) return "Data de nascimento inválida (use dd/mm/aaaa).";
  const idade = idadeEm(nascimento, hojeISO);
  if (idade < 0 || idade > 110) return "Data de nascimento fora do possível.";
  const d = Number(dia);
  if (!Number.isInteger(d) || d < 1 || d > 31) return "Dia de vencimento deve ser de 1 a 31.";
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "E-mail inválido.";
  if (tel && ![10, 11].includes(digitos(tel).length)) return "Telefone inválido (DDD + número).";
  const menor = idade < 18;
  if (menor) {
    if (!rNome || !rCpf) return "Menor de 18 anos: informe o responsável (nome e CPF).";
    if (!cpfValido(rCpf)) return "CPF do responsável inválido.";
    if (cpf && !cpfValido(cpf)) return "CPF do aluno inválido.";
    if (cpf && digitos(cpf) === digitos(rCpf)) return "O CPF do aluno não pode ser o do responsável.";
    if (!rTel || ![10, 11].includes(digitos(rTel).length)) return "Telefone do responsável inválido (DDD + número).";
    return { linha, nome, nascimento, cpf: digitos(cpf), telefone: digitos(tel), email, diaVencimento: d, responsavel: { nome: rNome, cpf: digitos(rCpf), telefone: digitos(rTel), email: rEmail } };
  }
  if (!cpf || !cpfValido(cpf)) return "CPF inválido ou ausente.";
  return { linha, nome, nascimento, cpf: digitos(cpf), telefone: digitos(tel), email, diaVencimento: d };
}

/** Lê o texto colado. Cabeçalho (primeira linha começando por "nome") e linhas vazias são ignorados. CPF repetido na lista é recusado. */
export function lerLista(texto: string, hojeISO: string): { validas: LinhaMassa[]; invalidas: LinhaInvalida[] } {
  const validas: LinhaMassa[] = [];
  const invalidas: LinhaInvalida[] = [];
  const vistos = new Set<string>();
  const linhas = texto.split(/\r?\n/);
  linhas.forEach((bruta, i) => {
    if (!bruta.trim()) return;
    if (/^\s*nome\b/i.test(bruta)) return;
    const separador = bruta.includes("\t") ? "\t" : ";";
    const r = validarLinha(bruta.split(separador), i + 1, hojeISO);
    if (typeof r === "string") return void invalidas.push({ linha: i + 1, texto: bruta.slice(0, 80), erro: r });
    if (r.cpf && vistos.has(r.cpf)) return void invalidas.push({ linha: i + 1, texto: bruta.slice(0, 80), erro: "CPF repetido na lista." });
    if (r.cpf) vistos.add(r.cpf);
    validas.push(r);
  });
  return { validas, invalidas };
}

/**
 * Vencimento do lote: o dia escolhido em DEZEMBRO (20/11 → 20/12). Dezembro do ano de hoje; se dezembro já passou
 * (ou o dia já passou dentro dele), cai no próximo vencimento válido a partir de hoje.
 */
export function vencimentoDeDezembro(dia: number, hojeISO: string): string {
  const ano = Number(hojeISO.slice(0, 4));
  const mes = Number(hojeISO.slice(5, 7));
  if (mes > MES_DO_LOTE) return proximoVencimentoApos(hojeISO, dia);
  // proximoVencimento soma meses ao dia 1 do mês de partida: parte de novembro para cair em dezembro.
  const alvo = proximoVencimento(`${ano}-${String(MES_DO_LOTE - 1).padStart(2, "0")}-01`, dia, 1);
  return alvo < hojeISO ? proximoVencimentoApos(hojeISO, dia) : alvo;
}

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/**
 * Casa o nome de um arquivo de foto com uma linha da lista: pelo CPF do aluno (só dígitos no nome do arquivo) ou pelo
 * nome completo (sem acento, maiúsculas ou extensão). Devolve a `linha` ou null se não houver correspondência única.
 */
export function casarFoto(nomeArquivo: string, linhas: Pick<LinhaMassa, "linha" | "nome" | "cpf">[]): number | null {
  const base = nomeArquivo.replace(/\.[^.]+$/, "");
  const d = digitos(base);
  if (d.length === 11) {
    const porCpf = linhas.filter((l) => l.cpf === d);
    return porCpf.length === 1 ? porCpf[0]!.linha : null;
  }
  // Sufixos de cópia ("Maria Souza (1)", "Maria Souza - cópia") não fazem parte do nome.
  const n = semAcento(base.replace(/\s*\(\d+\)\s*$/, "").replace(/\s*[-_ ]\s*(copia|cópia|copy)\s*\d*$/i, ""));
  if (!n) return null;
  const exato = linhas.filter((l) => semAcento(l.nome) === n);
  if (exato.length === 1) return exato[0]!.linha;
  if (exato.length > 1) return null;
  // Aproximado: todas as palavras do arquivo (2 ou mais) aparecem no nome do aluno, ou o contrário; só vale se for único.
  const pal = n.split(" ");
  if (pal.length < 2) return null;
  const parecidos = linhas.filter((l) => {
    const q = semAcento(l.nome).split(" ");
    return pal.every((w) => q.includes(w)) || q.every((w) => pal.includes(w));
  });
  return parecidos.length === 1 ? parecidos[0]!.linha : null;
}
