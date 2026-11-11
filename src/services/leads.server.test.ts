import { describe, expect, it } from "vitest";
import { memSupabase, type Tabelas } from "@/test/mem-supabase";
import { capturarLeadsDeCadastro, converterLeadsDaMatricula, MINUTOS_PARA_PAGAR } from "./leads.server";

const AGORA = new Date("2026-11-10T15:00:00Z");
const minutosAtras = (m: number) => new Date(AGORA.getTime() - m * 60_000).toISOString();

const mem = (bd: Tabelas) =>
  memSupabase(bd, { unico: { leads: [{ cols: ["enrollment_id"], onde: (l) => l["enrollment_id"] != null }] }, aoInserir: (t, l) => { if (t === "leads") l["status"] ??= "novo"; } }).cliente as never;

const matricula = (o: Record<string, unknown>) => ({
  id: "m1",
  status: "pendente",
  created_at: minutosAtras(MINUTOS_PARA_PAGAR + 5),
  plans: { name: "Guerreiro" },
  students: { full_name: "Pedro Souza", phone: "(61) 98888-7777", email: "p@x.com" },
  guardians: null,
  ...o,
});

describe("leads: matrícula preenchida e não paga", () => {
  it("depois de 30 minutos sem pagar vira lead, com o nome de quem paga e o telefone padronizado", async () => {
    const bd: Tabelas = { enrollments: [matricula({ guardians: { full_name: "Maria Souza", phone: "(61) 97777-1111", email: "m@x.com" } })], leads: [] };
    const r = await capturarLeadsDeCadastro({ supabase: mem(bd), agora: AGORA });
    expect(r).toEqual({ criados: 1, convertidos: 0 });
    expect(bd["leads"]![0]).toMatchObject({ origem: "cadastro_incompleto", nome: "Maria Souza", telefone: "5561977771111", email: "m@x.com", enrollment_id: "m1", status: "novo" });
    expect(bd["leads"]![0]!["detalhe"]).toMatch(/Plano Guerreiro.*Aluno: Pedro Souza.*não pagou/);
  });

  it("quem ainda está no prazo de pagar o PIX não é lead", async () => {
    const bd: Tabelas = { enrollments: [matricula({ created_at: minutosAtras(10) })], leads: [] };
    expect(await capturarLeadsDeCadastro({ supabase: mem(bd), agora: AGORA })).toEqual({ criados: 0, convertidos: 0 });
    expect(bd["leads"]).toHaveLength(0);
  });

  it("matrícula ativa (paga) nunca vira lead", async () => {
    const bd: Tabelas = { enrollments: [matricula({ status: "ativa" })], leads: [] };
    await capturarLeadsDeCadastro({ supabase: mem(bd), agora: AGORA });
    expect(bd["leads"]).toHaveLength(0);
  });

  it("rodar de novo não duplica o lead", async () => {
    const bd: Tabelas = { enrollments: [matricula({})], leads: [] };
    await capturarLeadsDeCadastro({ supabase: mem(bd), agora: AGORA });
    const r = await capturarLeadsDeCadastro({ supabase: mem(bd), agora: AGORA });
    expect(r.criados).toBe(0);
    expect(bd["leads"]).toHaveLength(1);
  });

  it("quando a matrícula é paga o lead vira 'convertido' sozinho", async () => {
    const bd: Tabelas = { enrollments: [matricula({})], leads: [] };
    await capturarLeadsDeCadastro({ supabase: mem(bd), agora: AGORA });
    bd["enrollments"]![0]!["status"] = "ativa";
    const r = await capturarLeadsDeCadastro({ supabase: mem(bd), agora: AGORA });
    expect(r.convertidos).toBe(1);
    expect(bd["leads"]![0]!["status"]).toBe("convertido");
  });

  it("lead descartado ou já contatado não é recriado nem reaberto", async () => {
    const bd: Tabelas = { enrollments: [matricula({})], leads: [{ id: "l1", origem: "cadastro_incompleto", enrollment_id: "m1", status: "descartado" }] };
    const r = await capturarLeadsDeCadastro({ supabase: mem(bd), agora: AGORA });
    expect(r).toEqual({ criados: 0, convertidos: 0 });
    expect(bd["leads"]).toHaveLength(1);
    expect(bd["leads"]![0]!["status"]).toBe("descartado");
  });

  it("sem nome do pagador: ignora em vez de criar lead vazio", async () => {
    const bd: Tabelas = { enrollments: [matricula({ students: null })], leads: [] };
    expect(await capturarLeadsDeCadastro({ supabase: mem(bd), agora: AGORA })).toEqual({ criados: 0, convertidos: 0 });
  });
});

describe("converterLeadsDaMatricula", () => {
  it("fecha na hora o lead da matrícula paga", async () => {
    const bd: Tabelas = { leads: [{ id: "l1", enrollment_id: "m1", status: "novo" }, { id: "l2", enrollment_id: "m2", status: "novo" }] };
    await converterLeadsDaMatricula(mem(bd), "m1");
    expect(bd["leads"]!.map((l) => l["status"])).toEqual(["convertido", "novo"]);
  });
});
