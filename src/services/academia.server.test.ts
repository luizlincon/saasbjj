import { describe, expect, it, vi } from "vitest";
import { fakeSupabase } from "@/test/fake-supabase";

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));

import { academiaDoUsuario, exigirAcademia } from "./academia.server";

const academia = { id: "a1", nome: "FlowFight Academy", slug: "progressive", status: "ativa", trial_ate: null };

describe("academiaDoUsuario", () => {
  it("devolve a academia do vínculo mais antigo", async () => {
    const fake = fakeSupabase({ academia_membros: { data: { academia_id: "a1" } }, academias: { data: academia } });
    const r = await academiaDoUsuario("u1", fake.cliente as never);
    expect(r).toEqual({ id: "a1", nome: "FlowFight Academy", slug: "progressive", status: "ativa", trialAte: null });
    const filtro = fake.chamadas.find((c) => c.tabela === "academia_membros" && c.metodo === "eq");
    expect(filtro?.args).toEqual(["user_id", "u1"]);
  });

  it("sem vínculo devolve null (nunca cai na academia padrão)", async () => {
    const fake = fakeSupabase({ academia_membros: { data: null }, academias: { data: academia } });
    expect(await academiaDoUsuario("u1", fake.cliente as never)).toBeNull();
  });

  it("status desconhecido vira suspensa (falha para o lado seguro)", async () => {
    const fake = fakeSupabase({
      academia_membros: { data: { academia_id: "a1" } },
      academias: { data: { ...academia, status: "qualquer" } },
    });
    expect((await academiaDoUsuario("u1", fake.cliente as never))?.status).toBe("suspensa");
  });

  it("erro de leitura devolve null e exigirAcademia lança", async () => {
    const fake = fakeSupabase({ academia_membros: { error: { message: "boom" } } });
    expect(await academiaDoUsuario("u1", fake.cliente as never)).toBeNull();
    await expect(exigirAcademia("u1", fake.cliente as never)).rejects.toThrow(/nenhuma academia/);
  });
});
