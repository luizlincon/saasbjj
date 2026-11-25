import { describe, expect, it } from "vitest";
import { ehPermissao, filtrarColaboradores, PERMISSOES, PERMISSOES_PADRAO_PROFESSOR } from "./permissoes";

const pessoas = [
  { full_name: "Ana Professora", email: "ana@x.com", roles: ["teacher"] },
  { full_name: "Bruno Admin", email: "bruno@x.com", roles: ["admin"] },
  { full_name: "Carla Master", email: "carla@x.com", roles: ["admin_master", "admin"] },
  { full_name: "Davi Aluno", email: "davi@x.com", roles: ["student"] },
  { full_name: "Érica Prof e Aluna", email: "erica@x.com", roles: ["student", "teacher"] },
];

describe("filtrarColaboradores", () => {
  it("professores, administração e todos; aluno sem papel de equipe nunca aparece", () => {
    expect(filtrarColaboradores(pessoas, "professores", "").map((p) => p.full_name)).toEqual(["Ana Professora", "Érica Prof e Aluna"]);
    expect(filtrarColaboradores(pessoas, "administracao", "").map((p) => p.full_name)).toEqual(["Bruno Admin", "Carla Master"]);
    expect(filtrarColaboradores(pessoas, "todos", "")).toHaveLength(4);
  });
  it("busca por nome ou e-mail, sem diferenciar acento e maiúscula", () => {
    expect(filtrarColaboradores(pessoas, "todos", "erica").map((p) => p.full_name)).toEqual(["Érica Prof e Aluna"]);
    expect(filtrarColaboradores(pessoas, "todos", "BRUNO@").map((p) => p.full_name)).toEqual(["Bruno Admin"]);
  });
});

describe("catálogo", () => {
  it("padrão do professor não inclui o cadastro facial", () => {
    expect(PERMISSOES_PADRAO_PROFESSOR).not.toContain("cadastro_facial");
    expect(PERMISSOES_PADRAO_PROFESSOR.every((p) => PERMISSOES.includes(p))).toBe(true);
    expect(ehPermissao("graduar")).toBe(true);
    expect(ehPermissao("financeiro")).toBe(false);
  });
});
