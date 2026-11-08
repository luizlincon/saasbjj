import { brtParts } from "./brt";
export const BRL = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

export function money(value: number | string | null | undefined) {
  const n = typeof value === "string" ? Number(value) : (value ?? 0);
  return BRL.format(Number.isFinite(n) ? n : 0);
}

export function dateBR(value: string | Date | null | undefined) {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(`${value}T12:00:00`) : value;
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("pt-BR");
}

export function timeBR(value: string | null | undefined) {
  if (!value) return "—";
  return value.slice(0, 5);
}

export function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

export function onlyDigits(v: string) {
  return v.replace(/\D+/g, "");
}

export function maskCPF(v: string) {
  return onlyDigits(v)
    .slice(0, 11)
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d{1,2})$/, "$1-$2");
}

export function maskPhone(v: string) {
  const d = onlyDigits(v).slice(0, 11);
  if (d.length <= 10) {
    return d.replace(/(\d{2})(\d)/, "($1) $2").replace(/(\d{4})(\d)/, "$1-$2");
  }
  return d.replace(/(\d{2})(\d)/, "($1) $2").replace(/(\d{5})(\d)/, "$1-$2");
}

export function isValidCPF(value: string) {
  const cpf = onlyDigits(value);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(cpf[i]) * (10 - i);
  let d1 = ((sum * 10) % 11) % 10;
  if (d1 !== Number(cpf[9])) return false;
  sum = 0;
  for (let i = 0; i < 10; i++) sum += Number(cpf[i]) * (11 - i);
  const d2 = ((sum * 10) % 11) % 10;
  return d2 === Number(cpf[10]);
}

export function ageFrom(birthDate: string | null | undefined) {
  if (!birthDate) return null;
  const b = new Date(`${birthDate}T12:00:00`);
  if (Number.isNaN(b.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - b.getFullYear();
  const m = now.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < b.getDate())) age--;
  return age;
}

export function daysBetween(from: string | Date, to: string | Date = new Date()) {
  const a = typeof from === "string" ? new Date(`${from}T12:00:00`) : from;
  const b = typeof to === "string" ? new Date(`${to}T12:00:00`) : to;
  return Math.floor((b.getTime() - a.getTime()) / 86_400_000);
}

export function toISODate(d: Date) {
  return d.toISOString().slice(0, 10);
}

/**
 * Data civil de Brasília (`YYYY-MM-DD`) de um instante. Use esta (e não `toISODate`) para "hoje" e para qualquer
 * instante real: `toISODate` usa UTC, e depois das 21h em Brasília o UTC já é o dia seguinte (a presença das 23h ia
 * para amanhã, e a chamada da turma noturna e a contagem de "presenças hoje" erravam o dia).
 */
export function hojeISO(d: Date = new Date()): string {
  return brtParts(d).todayISO;
}
