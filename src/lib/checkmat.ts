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

export const BELTS: { value: Belt; label: string }[] = [
  { value: "branca", label: "Branca" },
  { value: "cinza", label: "Cinza" },
  { value: "amarela", label: "Amarela" },
  { value: "laranja", label: "Laranja" },
  { value: "verde", label: "Verde" },
  { value: "azul", label: "Azul" },
  { value: "roxa", label: "Roxa" },
  { value: "marrom", label: "Marrom" },
  { value: "preta", label: "Preta" },
  { value: "coral", label: "Coral" },
  { value: "vermelha", label: "Vermelha" },
];

export function beltLabel(belt: Belt | null | undefined, degree = 0) {
  if (!belt) return "—";
  const label = BELTS.find((b) => b.value === belt)?.label ?? belt;
  return degree > 0 ? `${label} · ${degree}º grau` : label;
}

/** Swatches das faixas permanecem literais pois representam cores físicas. */
export const BELT_SWATCH: Record<Belt, string> = {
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
};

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