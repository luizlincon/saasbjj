import type { Database } from "@/integrations/supabase/types";

export type Belt = Database["public"]["Enums"]["belt_color"];
export type StudentStatus = Database["public"]["Enums"]["student_status"];
export type BillingCycle = Database["public"]["Enums"]["billing_cycle"];
export type ChargeStatus = Database["public"]["Enums"]["charge_status"];
export type AppRole = Database["public"]["Enums"]["app_role"];

export const WEEKDAYS = [
  { value: 1, short: "Seg", label: "Segunda" },
  { value: 2, short: "Ter", label: "Terça" },
  { value: 3, short: "Qua", label: "Quarta" },
  { value: 4, short: "Qui", label: "Quinta" },
  { value: 5, short: "Sex", label: "Sexta" },
  { value: 6, short: "Sáb", label: "Sábado" },
  { value: 0, short: "Dom", label: "Domingo" },
] as const;

export function weekdaysLabel(days: number[] | null | undefined) {
  if (!days?.length) return "—";
  return WEEKDAYS.filter((d) => days.includes(d.value))
    .map((d) => d.short)
    .join(" · ");
}

/** Idade em que o aluno passa a usar as faixas adultas. Até 15 anos: faixas infantis. */
export const IDADE_FAIXA_ADULTA = 16;

/** Grau máximo de qualquer faixa (0 = sem grau). */
export const GRAU_MAXIMO = 4;

export type GrupoFaixa = "infantil" | "adulto";

/** Faixas infantis (até 15 anos), na ordem da academia. A Branca é comum aos dois grupos. */
export const BELTS_INFANTIL: { value: Belt; label: string }[] = [
  { value: "branca", label: "Branca" },
  { value: "cinza_e_branca", label: "Cinza e Branca" },
  { value: "cinza", label: "Cinza" },
  { value: "cinza_e_preta", label: "Cinza e Preta" },
  { value: "amarela_e_branca", label: "Amarela e Branca" },
  { value: "amarela", label: "Amarela" },
  { value: "amarela_e_preta", label: "Amarela e Preta" },
  { value: "laranja_e_branca", label: "Laranja e Branca" },
  { value: "laranja", label: "Laranja" },
  { value: "laranja_e_preta", label: "Laranja e Preta" },
  { value: "verde_e_branca", label: "Verde e Branca" },
  { value: "verde", label: "Verde" },
  { value: "verde_e_preta", label: "Verde e Preta" },
];

/** Faixas adultas (a partir de 16 anos). */
export const BELTS_ADULTO: { value: Belt; label: string }[] = [
  { value: "branca", label: "Branca" },
  { value: "azul", label: "Azul" },
  { value: "roxa", label: "Roxa" },
  { value: "marrom", label: "Marrom" },
  { value: "preta", label: "Preta" },
];

/** Catálogo completo, em ordem de progressão (infantil, depois azul → preta). Sem repetir a Branca. */
export const BELTS: { value: Belt; label: string }[] = [
  ...BELTS_INFANTIL,
  ...BELTS_ADULTO.filter((b) => b.value !== "branca"),
];

/** Valores antigos que continuam no banco, mas a academia não usa: não aparecem nas telas. */
const BELTS_ANTIGAS: { value: Belt; label: string }[] = [
  { value: "coral", label: "Coral" },
  { value: "vermelha", label: "Vermelha" },
];

/** Todas as faixas conhecidas (inclui as antigas), só para rótulo e ordem. */
const TODAS_AS_FAIXAS = [...BELTS, ...BELTS_ANTIGAS];

export function faixasDoGrupo(grupo: GrupoFaixa) {
  return grupo === "infantil" ? BELTS_INFANTIL : BELTS_ADULTO;
}

/** Idade em anos completos na data `hojeISO`; `null` sem data de nascimento válida. */
export function idadeEmAnos(nascimentoISO: string | null | undefined, hojeISO: string): number | null {
  if (!nascimentoISO || !/^\d{4}-\d{2}-\d{2}/.test(nascimentoISO)) return null;
  const [a, m, d] = nascimentoISO.slice(0, 10).split("-").map(Number) as [number, number, number];
  const [ha, hm, hd] = hojeISO.slice(0, 10).split("-").map(Number) as [number, number, number];
  return ha - a - (hm < m || (hm === m && hd < d) ? 1 : 0);
}

/** Grupo de faixas pela idade; sem nascimento, trata como adulto. */
export function grupoPorIdade(idade: number | null): GrupoFaixa {
  return idade !== null && idade < IDADE_FAIXA_ADULTA ? "infantil" : "adulto";
}

export function beltLabel(belt: Belt | null | undefined, degree = 0) {
  if (!belt) return "—";
  const label = TODAS_AS_FAIXAS.find((b) => b.value === belt)?.label ?? belt;
  return degree > 0 ? `${label} · ${degree}º grau` : label;
}

/** Posição da faixa na progressão (antigas ficam depois da preta). */
export function ordemDaFaixaCatalogo(belt: Belt): number {
  return TODAS_AS_FAIXAS.findIndex((b) => b.value === belt);
}

const COR_BASE: Record<Belt, string> = {
  branca: "#F7F3EA",
  cinza: "#6B6A70",
  amarela: "#EAB308",
  laranja: "#F97316",
  verde: "#16A34A",
  azul: "#1D4ED8",
  roxa: "#6D28D9",
  marrom: "#5C3317",
  preta: "#0D0D0F",
  coral: "#E40014",
  vermelha: "#FB2C36",
  cinza_e_branca: "#6B6A70",
  cinza_e_preta: "#6B6A70",
  amarela_e_branca: "#EAB308",
  amarela_e_preta: "#EAB308",
  laranja_e_branca: "#F97316",
  laranja_e_preta: "#F97316",
  verde_e_branca: "#16A34A",
  verde_e_preta: "#16A34A",
};

const PONTEIRA = "#0D0D0F";

/** Cores reais de uma faixa: a cor base e a listra central das infantis bicolores (`null` nas lisas). Serve ao desenho da faixa no Flowzinho. */
export function coresDaFaixa(belt: Belt): { base: string; listra: string | null } {
  return {
    base: COR_BASE[belt] ?? COR_BASE.branca,
    listra: belt.endsWith("_e_branca") ? "#F7F3EA" : belt.endsWith("_e_preta") ? "#0D0D0F" : null,
  };
}

function visualDaFaixa(belt: Belt): string {
  const { base, listra } = coresDaFaixa(belt);
  // Todas as faixas de jiu-jitsu têm ponteira preta na ponta.
  const ponteira = `linear-gradient(to right, transparent 0 74%, ${PONTEIRA} 74% 100%)`;
  const corpo = listra
    ? `linear-gradient(to bottom, ${base} 0 30%, ${listra} 30% 70%, ${base} 70% 100%)`
    : `linear-gradient(${base}, ${base})`;
  return `${ponteira}, ${corpo}`;
}

/** Valor CSS de `background` de cada faixa (cor, listra central quando é bicolor e ponteira preta). */
export const BELT_SWATCH = Object.fromEntries(
  (Object.keys(COR_BASE) as Belt[]).map((b) => [b, visualDaFaixa(b)]),
) as Record<Belt, string>;


export const STUDENT_STATUS: Record<
  StudentStatus,
  { label: string; tone: "success" | "danger" | "warning" | "muted" }
> = {
  ativo: { label: "Ativo", tone: "success" },
  inadimplente: { label: "Inadimplente", tone: "danger" },
  suspenso: { label: "Suspenso", tone: "warning" },
  inativo: { label: "Inativo", tone: "muted" },
  cancelado: { label: "Cancelado", tone: "muted" },
};

export const CYCLE_LABEL: Record<BillingCycle, string> = {
  mensal: "Mensal",
  semestral: "Semestral",
  anual: "Anual",
};

export const CHARGE_STATUS: Record<
  ChargeStatus,
  { label: string; tone: "success" | "danger" | "warning" | "muted" }
> = {
  pago: { label: "Pago", tone: "success" },
  pendente: { label: "Em aberto", tone: "warning" },
  vencido: { label: "Vencido", tone: "danger" },
  cancelado: { label: "Cancelado", tone: "muted" },
  estornado: { label: "Estornado", tone: "muted" },
};

export const ROLE_LABEL: Record<AppRole, string> = {
  admin_master: "Admin Master",
  admin: "Administrador",
  teacher: "Professor",
  student: "Aluno / Responsável",
};