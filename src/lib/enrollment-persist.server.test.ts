import { describe, expect, it } from "vitest";
import { fakeSupabase, gravou } from "@/test/fake-supabase";
import { upsertGuardianAdmin, upsertStudentAdmin } from "./enrollment-persist.server";

const aluno = { full_name: "pedro da silva", birth_date: "2015-06-01", cpf: null, phone: "11999990000", email: "resp@exemplo.com", is_minor: true, people_id: "p1" };

describe("upsertStudentAdmin: cadastro que já existe", () => {
  it("não troca o nome nem apaga o contato; completa só o que está vazio", async () => {
    const { cliente, chamadas } = fakeSupabase({ students: { data: { id: "s1", status: "inativo", phone: null, email: "antigo@exemplo.com", cpf: null } } });
    expect(await upsertStudentAdmin(cliente, aluno, { exigirVaga: async () => undefined })).toBe("s1");
    const [up] = gravou(chamadas, "students", "update");
    expect(up?.args[0]).toEqual({ phone: "11999990000" }); // e-mail antigo preservado, nome intocado
  });
  it("cadastro completo: nada é gravado", async () => {
    const { cliente, chamadas } = fakeSupabase({ students: { data: { id: "s1", status: "inativo", phone: "11888880000", email: "a@b.com", cpf: "52998224725" } } });
    await upsertStudentAdmin(cliente, aluno, { exigirVaga: async () => undefined });
    expect(gravou(chamadas, "students", "update")).toHaveLength(0);
  });
  it("aluno ativo: devolve o id sem mexer em nada", async () => {
    const { cliente, chamadas } = fakeSupabase({ students: { data: { id: "s1", status: "ativo", phone: null, email: null, cpf: null } } });
    expect(await upsertStudentAdmin(cliente, aluno, { exigirVaga: async () => undefined })).toBe("s1");
    expect(gravou(chamadas, "students", "update")).toHaveLength(0);
  });
});

describe("upsertGuardianAdmin: responsável que já existe", () => {
  const resp = { full_name: "maria da silva", cpf: "529.982.247-25", phone: "11977770000", email: "novo@exemplo.com", people_id: "g1" };
  it("não troca nome nem contato já cadastrado", async () => {
    const { cliente, chamadas } = fakeSupabase({ guardians: { data: { id: "g1", phone: "11966660000", email: "antigo@exemplo.com" } } });
    expect(await upsertGuardianAdmin(cliente, resp)).toBe("g1");
    expect(gravou(chamadas, "guardians", "update")).toHaveLength(0);
  });
  it("completa contato vazio", async () => {
    const { cliente, chamadas } = fakeSupabase({ guardians: { data: { id: "g1", phone: null, email: null } } });
    await upsertGuardianAdmin(cliente, resp);
    expect(gravou(chamadas, "guardians", "update")[0]?.args[0]).toEqual({ phone: "11977770000", email: "novo@exemplo.com" });
  });
});

describe("upsertStudentAdmin: limite de alunos no retorno", () => {
  it("aluno inativo que volta confere vaga (excluindo ele mesmo) antes de reaproveitar", async () => {
    const { cliente } = fakeSupabase({ students: { data: { id: "s1", status: "inativo", phone: "1", email: "a@b.com", cpf: "1" } } });
    const vistos: (string | null)[] = [];
    await upsertStudentAdmin(cliente, aluno, { exigirVaga: async (id) => { vistos.push(id); } });
    expect(vistos).toEqual(["s1"]);
  });
  it("sem vaga, o retorno é recusado", async () => {
    const { cliente } = fakeSupabase({ students: { data: { id: "s1", status: "cancelado", phone: "1", email: "a@b.com", cpf: "1" } } });
    await expect(upsertStudentAdmin(cliente, aluno, { exigirVaga: async () => { throw new Error("sem vaga"); } })).rejects.toThrow("sem vaga");
  });
});
