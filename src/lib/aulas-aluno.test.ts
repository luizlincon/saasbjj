import { describe, expect, it } from "vitest";
import { presencasNoMes, proximaAula, rotuloProximaAula, type TurmaDoAluno } from "./aulas-aluno";

const turma = (extra: Partial<TurmaDoAluno> = {}): TurmaDoAluno => ({
  id: "t1",
  name: "Adultos noite",
  weekdays: [1, 3],
  start_time: "19:00:00",
  end_time: "20:30:00",
  professor: null,
  ...extra,
});

// Brasília = UTC-3. 2026-12-07 é segunda-feira.
const brt = (iso: string) => new Date(`${iso}-03:00`);

describe("proximaAula", () => {
  it("antes da aula de hoje: é hoje", () => {
    const p = proximaAula([turma()], brt("2026-12-07T10:00:00"))!;
    expect(p.diasAte).toBe(0);
    expect(p.emAndamento).toBe(false);
    expect(rotuloProximaAula(p)).toBe("Hoje às 19:00");
  });

  it("durante a aula: acontecendo agora", () => {
    const p = proximaAula([turma()], brt("2026-12-07T19:30:00"))!;
    expect(p.emAndamento).toBe(true);
    expect(rotuloProximaAula(p)).toBe("Acontecendo agora · 19:00");
  });

  it("depois da aula de hoje: a próxima é a de quarta", () => {
    const p = proximaAula([turma()], brt("2026-12-07T21:00:00"))!;
    expect(p.diasAte).toBe(2);
    expect(rotuloProximaAula(p)).toBe("Quarta às 19:00");
  });

  it("no dia anterior: amanhã", () => {
    const p = proximaAula([turma({ weekdays: [2] })], brt("2026-12-07T21:00:00"))!;
    expect(rotuloProximaAula(p)).toBe("Amanhã às 19:00");
  });

  it("turma de um dia só, já passada hoje: a mesma de semana que vem", () => {
    const p = proximaAula([turma({ weekdays: [1] })], brt("2026-12-07T21:00:00"))!;
    expect(p.diasAte).toBe(7);
    expect(rotuloProximaAula(p)).toBe("Segunda às 19:00");
  });

  it("entre duas turmas no mesmo dia, escolhe a mais cedo ainda não terminada", () => {
    const manha = turma({ id: "m", name: "Manhã", start_time: "07:00", end_time: "08:00" });
    const noite = turma({ id: "n" });
    expect(proximaAula([noite, manha], brt("2026-12-07T06:00:00"))!.turma.id).toBe("m");
    expect(proximaAula([noite, manha], brt("2026-12-07T09:00:00"))!.turma.id).toBe("n");
  });

  it("sem horário de término assume 1 hora", () => {
    const t = turma({ end_time: null });
    expect(proximaAula([t], brt("2026-12-07T19:59:00"))!.emAndamento).toBe(true);
    expect(proximaAula([t], brt("2026-12-07T20:00:00"))!.diasAte).toBe(2);
  });

  it("domingo à noite no fuso de Brasília não vira segunda (servidor em UTC)", () => {
    // Domingo 22h em Brasília = segunda 01h UTC. A aula é segunda 19h: faltam ~21h, ou seja, 'amanhã'.
    const p = proximaAula([turma({ weekdays: [1] })], brt("2026-12-06T22:00:00"))!;
    expect(p.diasAte).toBe(1);
  });

  it("sem turmas, sem dias ou com horário inválido: null", () => {
    expect(proximaAula([], brt("2026-12-07T10:00:00"))).toBeNull();
    expect(proximaAula([turma({ weekdays: [] })], brt("2026-12-07T10:00:00"))).toBeNull();
    expect(proximaAula([turma({ start_time: "lixo" })], brt("2026-12-07T10:00:00"))).toBeNull();
  });
});

describe("presencasNoMes", () => {
  it("conta só as datas do mês de hoje", () => {
    expect(presencasNoMes(["2026-12-01", "2026-12-30", "2026-11-30", "2025-12-05"], "2026-12-15")).toBe(2);
    expect(presencasNoMes([], "2026-12-15")).toBe(0);
  });
});
