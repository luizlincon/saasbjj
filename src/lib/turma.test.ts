import { describe, expect, it } from "vitest";
import { erroDaTurma, linhaDaTurma, TURMA_VAZIA } from "./turma";

const ok = { ...TURMA_VAZIA, name: "Adulto noite", weekdays: [3, 1], start_time: "20:00", end_time: "21:30" };

describe("cadastro de turma", () => {
  it("aceita uma turma completa", () => {
    expect(erroDaTurma(ok)).toBeNull();
  });

  it("exige nome, dia, início e término depois do início", () => {
    expect(erroDaTurma({ ...ok, name: " a " })).toMatch(/nome/);
    expect(erroDaTurma({ ...ok, weekdays: [] })).toMatch(/dia/);
    expect(erroDaTurma({ ...ok, start_time: "" })).toMatch(/início/);
    expect(erroDaTurma({ ...ok, end_time: "19:00" })).toMatch(/depois/);
  });

  it("grava dias em ordem e campos opcionais como nulos", () => {
    expect(linhaDaTurma({ ...ok, name: " Kids ", end_time: "", teacher_id: "" })).toMatchObject({
      name: "Kids",
      weekdays: [1, 3],
      end_time: null,
      teacher_id: null,
      active: true,
    });
  });
});
