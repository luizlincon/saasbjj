import { describe, expect, it } from "vitest";
import { aulasDoDia, GRADE } from "./grade-horaria";

describe("grade de horários", () => {
  it("toda linha tem uma célula por dia", () => {
    for (const g of GRADE) for (const l of g.linhas) expect(l.aulas).toHaveLength(g.dias.length);
  });
  it("sábado do adulto: aula integrada e open mat", () => {
    const adulto = GRADE[0]!;
    expect(aulasDoDia(adulto, 5).map((a) => a.hora)).toEqual(["10h – 11h", "11h – 12h"]);
  });
  it("terça dos kids: só o JJ Teens, às 17h", () => {
    expect(aulasDoDia(GRADE[1]!, 1)).toEqual([{ hora: "17h – 17h45", aula: "JJ Teens Competição (11 a 15 anos)" }]);
  });
});
