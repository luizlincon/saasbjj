import { describe, expect, it } from "vitest";
import { statusAposMatriculaMassa } from "./matricula-massa.server";

describe("matrícula em massa: status do aluno reaproveitado", () => {
  it("só reativa quem estava inativo; inadimplente/suspenso não é apagado", () => {
    expect(statusAposMatriculaMassa("inativo")).toBe("ativo");
    expect(statusAposMatriculaMassa("inadimplente")).toBeNull();
    expect(statusAposMatriculaMassa("suspenso")).toBeNull();
    expect(statusAposMatriculaMassa("ativo")).toBeNull();
    expect(statusAposMatriculaMassa(null)).toBeNull();
  });
});
