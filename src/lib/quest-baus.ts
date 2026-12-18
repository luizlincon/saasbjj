/**
 * Baús de recompensas do FlowFight Quest (Fase 6). Funções puras: o servidor (`quest-baus.server.ts`) entrega os números reais do aluno
 * (saldo de GÁS, baús e itens que já tem) e aqui só se decide quando um baú fica disponível e qual item sai.
 *
 * Os baús são liberados por MARCOS de GÁS e NÃO gastam GÁS: o saldo é sempre o total acumulado, então o nível do jogador nunca cai.
 * Os itens são cosméticos: nada daqui mexe em faixa, grau, graduação ou presença.
 */
import type { Raridade } from "@/lib/quest-medalhas";

export const SLOTS = [
  "chapeu",
  "oculos",
  "broche",
  "patch",
  "acessorio",
  "kimono",
  "comemorativo",
] as const;
export type Slot = (typeof SLOTS)[number];

export const ROTULO_SLOT: Record<Slot, string> = {
  chapeu: "Chapéus",
  oculos: "Óculos",
  broche: "Broches",
  patch: "Patches",
  acessorio: "Acessórios",
  kimono: "Detalhes do kimono",
  comemorativo: "Comemorativos",
};

/** Ícones disponíveis para o emblema do item (o componente mapeia cada nome para um desenho). */
export const ICONES_DE_ITEM = [
  "crown",
  "glasses",
  "sparkles",
  "shirt",
  "badge",
  "star",
  "shield",
  "flame",
  "award",
  "medal",
  "trophy",
  "gem",
  "target",
  "swords",
] as const;
export type IconeDeItem = (typeof ICONES_DE_ITEM)[number];

/** Código estável a partir do nome: sem acento, minúsculas e hífens (só ASCII). */
export function codigoDoNome(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
}

export interface CategoriaDeBau {
  id: string;
  codigo: string;
  nome: string;
  raridade: Raridade;
  /** GÁS entre um baú e o próximo; `null` = categoria só concedida pela equipe (ex.: Baú Especial). */
  intervalo_gas: number | null;
  /** Máximo de baús fechados guardados por categoria (evita uma enxurrada para quem já tem muito GÁS). */
  max_guardados: number;
  /** GÁS dado quando o aluno já tem todos os itens do baú. */
  gas_consolo: number;
  ativa: boolean;
  ordem: number;
}

export interface ItemDef {
  id: string;
  codigo: string;
  nome: string;
  slot: Slot;
  raridade: Raridade;
  icone: string;
  /** Arte própria (https ou caminho do site); sem ela o emblema padrão é desenhado. */
  imagem: string | null;
  /** PNG transparente 441×720 (mesmo quadro do Frenzy) que substitui o desenho vetorial do item no Gorila; `null` usa o desenho do aplicativo. */
  camada_imagem: string | null;
  ativo: boolean;
  ordem: number;
}

/**
 * Números dos baús que devem passar a existir agora. O baú de número `n` da categoria fica disponível quando o saldo chega a
 * `n × intervalo`. Entram do menor para o maior, pulando os que já existem, e só até `maxGuardados` baús fechados
 * (`fechados` já conta os que o aluno tem guardados). Categoria sem intervalo (manual) nunca libera sozinha.
 */
export function numerosParaLiberar(e: {
  intervalo: number | null;
  saldo: number;
  existentes: ReadonlySet<number>;
  fechados: number;
  maxGuardados: number;
}): number[] {
  const { intervalo } = e;
  if (!intervalo || intervalo < 1 || !Number.isFinite(e.saldo) || e.saldo < intervalo) return [];
  const ate = Math.floor(e.saldo / intervalo);
  const novos: number[] = [];
  let fechados = e.fechados;
  for (let n = 1; n <= ate; n += 1) {
    if (e.existentes.has(n)) continue;
    if (fechados >= e.maxGuardados) break;
    novos.push(n);
    fechados += 1;
  }
  return novos;
}

export interface ProximaMeta {
  numero: number;
  /** Saldo de GÁS em que esse baú fica disponível. */
  metaGas: number;
  faltam: number;
  /** 0..100; só chega a 100 quando a meta foi batida. */
  percentual: number;
  /** Meta já batida, mas o baú ainda não saiu porque há baús demais guardados: é só abrir um. */
  cheio: boolean;
}

/** O próximo marco da categoria (o menor número de baú que ainda não existe). `null` sem intervalo. */
export function proximaMeta(e: {
  intervalo: number | null;
  saldo: number;
  existentes: ReadonlySet<number>;
}): ProximaMeta | null {
  const { intervalo } = e;
  if (!intervalo || intervalo < 1) return null;
  let numero = 1;
  while (e.existentes.has(numero)) numero += 1;
  const metaGas = numero * intervalo;
  const saldo = Math.max(0, e.saldo);
  if (saldo >= metaGas) return { numero, metaGas, faltam: 0, percentual: 100, cheio: true };
  const percentual = Math.min(
    99,
    Math.max(0, Math.floor(((saldo - (numero - 1) * intervalo) / intervalo) * 100)),
  );
  return { numero, metaGas, faltam: metaGas - saldo, percentual, cheio: false };
}

export interface ItemNoBau {
  id: string;
  peso: number;
}

/** Itens que ainda podem sair: com peso e que o aluno ainda não tem (nunca repete item). */
export function itensSorteaveis(
  pool: readonly ItemNoBau[],
  donos: ReadonlySet<string>,
): ItemNoBau[] {
  return pool.filter((i) => i.peso > 0 && !donos.has(i.id));
}

/** Sorteio por peso. `aleatorio` devolve um número em [0, 1) (injetável para testar). `null` quando não há o que sortear. */
export function sortearItem(
  candidatos: readonly ItemNoBau[],
  aleatorio: () => number = Math.random,
): string | null {
  const total = candidatos.reduce((s, c) => s + Math.max(0, c.peso), 0);
  if (total <= 0) return null;
  const alvo = Math.min(Math.max(0, aleatorio()), 0.999999999) * total;
  let acumulado = 0;
  for (const c of candidatos) {
    if (c.peso <= 0) continue;
    acumulado += c.peso;
    if (alvo < acumulado) return c.id;
  }
  // Só chega aqui por arredondamento: devolve o último com peso.
  for (let i = candidatos.length - 1; i >= 0; i -= 1)
    if (candidatos[i]!.peso > 0) return candidatos[i]!.id;
  return null;
}
