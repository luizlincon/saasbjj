import { describe, expect, it } from "vitest";
import { doDia, quandoBR, rotuloVezes, type NaoIdentificado } from "./nao-identificados";

const item = (id: string, primeiro_em: string, vezes = 1): NaoIdentificado => ({ id, primeiro_em, ultimo_em: primeiro_em, vezes });

describe("doDia", () => {
  it("conta_pelo_dia_de_brasilia_e_nao_pelo_utc", () => {
    // 23:17 de sábado em Brasília já é domingo em UTC
    const itens = [item("a", "2026-11-08T02:17:00Z"), item("b", "2026-11-07T15:00:00Z"), item("c", "2026-11-06T15:00:00Z")];
    expect(doDia(itens, "2026-11-07").map((i) => i.id)).toEqual(["a", "b"]);
    expect(doDia(itens, "2026-11-06").map((i) => i.id)).toEqual(["c"]);
  });
  it("sem_itens", () => expect(doDia([], "2026-11-07")).toEqual([]));
});

describe("quandoBR", () => {
  it("hoje_mostra_so_a_hora_em_brasilia", () => {
    expect(quandoBR("2026-11-08T02:17:00Z", "2026-11-07")).toBe("hoje às 23:17");
  });
  it("outro_dia_mostra_dia_e_mes", () => {
    expect(quandoBR("2026-11-06T15:05:00Z", "2026-11-07")).toBe("06/11 às 12:05");
  });
});

describe("rotuloVezes", () => {
  it("singular_e_plural", () => {
    expect(rotuloVezes(1)).toBe("Passou 1 vez");
    expect(rotuloVezes(3)).toBe("Passou 3 vezes");
  });
});
