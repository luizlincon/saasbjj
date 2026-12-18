/**
 * Desafios Kids do FlowFight Quest (Fase 3). Regras PURAS: quem consulta o banco (`quest-desafios.server.ts`) entrega os dados.
 *
 * TOKEN: são os 4 últimos dígitos do telefone cadastrado do responsável. Não é gerado, não é enviado e não é guardado:
 * é conferido no servidor contra o telefone que já está no cadastro. É uma confirmação simples de que o responsável
 * está por perto, NÃO uma autenticação forte, e não substitui o login da conta.
 */

export const TOKEN_TAMANHO = 4;
/** Padrões (a configuração do Super Admin pode mudar): 5 erros seguidos bloqueiam a aprovação por 15 minutos. */
export const MAX_TENTATIVAS_PADRAO = 5;
export const BLOQUEIO_MINUTOS_PADRAO = 15;
export const GAS_POR_DESAFIO_PADRAO = 3;
/** Desafio não aprovado vale por este tempo (dias, contando o dia em que saiu); depois some da tela como expirado. */
export const VALIDADE_DO_DESAFIO_DIAS = 3;

const soDigitos = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");

/** Os 4 últimos dígitos do telefone; `null` se o telefone não tem dígitos suficientes para ter um TOKEN. */
export function tokenDoTelefone(telefone: string | null | undefined): string | null {
  const d = soDigitos(telefone);
  return d.length >= 8 ? d.slice(-TOKEN_TAMANHO) : null;
}

/** O que a pessoa digitou, só os dígitos, se tem exatamente 4; senão `null` (nem chega a ser comparado). */
export function normalizarToken(informado: string | null | undefined): string | null {
  const d = soDigitos(informado);
  return d.length === TOKEN_TAMANHO ? d : null;
}

/** Compara sem parar no primeiro dígito diferente (o tempo de resposta não revela quantos dígitos batem). */
function iguaisEmTempoConstante(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diferenca = 0;
  for (let i = 0; i < a.length; i++) diferenca |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diferenca === 0;
}

/** Confere o que foi digitado com o TOKEN de qualquer responsável com telefone cadastrado (comparação em tempo constante). */
export function tokenConfere(informado: string | null | undefined, telefonesDosResponsaveis: ReadonlyArray<string | null | undefined>): boolean {
  const digitado = normalizarToken(informado);
  if (!digitado) return false;
  let acertou = false;
  for (const telefone of telefonesDosResponsaveis) {
    const esperado = tokenDoTelefone(telefone);
    if (esperado && iguaisEmTempoConstante(esperado, digitado)) acertou = true;
  }
  return acertou;
}

/** Algum responsável tem telefone utilizável? Sem isso não há TOKEN possível. */
export const haTokenPossivel = (telefones: ReadonlyArray<string | null | undefined>) => telefones.some((t) => tokenDoTelefone(t) !== null);

export interface EstadoDeTentativas {
  bloqueado: boolean;
  restantes: number;
}

/** Erros recentes (já filtrados pela janela) contra o limite. */
export function estadoDeTentativas(errosRecentes: number, maximo: number): EstadoDeTentativas {
  const restantes = Math.max(0, maximo - errosRecentes);
  return { bloqueado: restantes === 0, restantes };
}

export interface TarefaDoCatalogo {
  id: string;
  titulo: string;
  orientacao: string;
  idade_min: number;
  idade_max: number;
  gas: number | null;
  ativa: boolean;
}

export const idadeServe = (t: Pick<TarefaDoCatalogo, "idade_min" | "idade_max">, idade: number | null) =>
  idade !== null && idade >= t.idade_min && idade <= t.idade_max;

/** Número estável a partir de um texto (a mesma criança no mesmo dia sempre cai na mesma tarefa). */
function hash(texto: string): number {
  let h = 2166136261;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Escolhe a tarefa do dia: só ativas e adequadas à idade; evita as que a criança já fez há pouco (se só restarem
 * repetidas, repete); a escolha é estável para o par criança + dia. `null` se nenhuma serve.
 */
export function escolherTarefa(
  tarefas: readonly TarefaDoCatalogo[],
  entrada: { studentId: string; dia: string; idade: number | null; recentes: ReadonlySet<string> },
): TarefaDoCatalogo | null {
  const servem = tarefas.filter((t) => t.ativa && idadeServe(t, entrada.idade)).sort((a, b) => a.id.localeCompare(b.id));
  if (servem.length === 0) return null;
  const novas = servem.filter((t) => !entrada.recentes.has(t.id));
  const base = novas.length > 0 ? novas : servem;
  return base[hash(`${entrada.studentId}:${entrada.dia}`) % base.length]!;
}

/** Dia da semana (0 = domingo) de uma data `YYYY-MM-DD`, sem depender do fuso do servidor. */
export function diaDaSemana(iso: string): number {
  return new Date(`${iso}T00:00:00Z`).getUTCDay();
}

export const ehDiaDeDesafio = (diasProgramados: readonly number[], hojeISO: string) => diasProgramados.includes(diaDaSemana(hojeISO));

/** Dias entre duas datas `YYYY-MM-DD` (b - a). */
export function diasEntre(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export type StatusDoDesafio = "pendente" | "concluido" | "aprovado" | "expirado";

/** Desafio ainda aberto (pendente ou esperando aprovação) dentro da validade? */
export function desafioAberto(status: StatusDoDesafio, dataDoDesafio: string, hojeISO: string): boolean {
  return (status === "pendente" || status === "concluido") && diasEntre(dataDoDesafio, hojeISO) < VALIDADE_DO_DESAFIO_DIAS;
}
