/**
 * CSV para Excel em português: separador ";", vírgula decimal, UTF-8 com BOM (acentos certos) e proteção contra
 * "injeção de fórmula" (célula que começa com = + - @ vira texto, para a planilha não executar nada).
 */

export type Celula = string | number | null | undefined;

function celula(v: Celula): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return Number.isFinite(v) ? String(v).replace(".", ",") : "";
  let t = String(v).replace(/\r?\n/g, " ");
  if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
  return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

export function paraCsv(colunas: string[], linhas: Celula[][]): string {
  const corpo = [colunas, ...linhas].map((l) => l.map(celula).join(";")).join("\r\n");
  return `﻿${corpo}\r\n`;
}

/** Valor em reais com duas casas, como número (a planilha soma). */
export const reais = (v: number | string | null | undefined): number => Math.round(Number(v ?? 0) * 100) / 100;

/** AAAA-MM-DD → DD/MM/AAAA (vazio se não houver). */
export function dataCsv(iso: string | null | undefined): string {
  if (!iso) return "";
  const [a, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
}
