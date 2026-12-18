import { describe, expect, it } from "vitest";
import { avisoDeCobranca, diasRestantesDoTrial, limiteDeAlunos, LIMITE_ALUNOS_NO_TRIAL, verificarVagaDeAluno } from "./saas-planos";

const agora = new Date("2026-12-20T12:00:00Z");
const trial = (dias: number) => ({ status: "trial" as const, trialAte: new Date(agora.getTime() + dias * 86_400_000).toISOString() });
const ativa = { status: "ativa" as const, trialAte: null };

describe("limiteDeAlunos", () => {
  it("plano manda; trial sem plano usa o limite do trial; ativa sem plano é ilimitada", () => {
    expect(limiteDeAlunos(ativa, { limiteAlunos: 50 })).toBe(50);
    expect(limiteDeAlunos(ativa, { limiteAlunos: null })).toBeNull();
    expect(limiteDeAlunos(trial(5), null)).toBe(LIMITE_ALUNOS_NO_TRIAL);
    expect(limiteDeAlunos(ativa, null)).toBeNull();
  });
});

describe("verificarVagaDeAluno", () => {
  it("libera abaixo do limite e recusa no limite", () => {
    expect(verificarVagaDeAluno(ativa, { limiteAlunos: 50 }, 49, agora).ok).toBe(true);
    const r = verificarVagaDeAluno(ativa, { limiteAlunos: 50 }, 50, agora);
    expect(r).toMatchObject({ ok: false, motivo: "limite", limite: 50 });
  });
  it("ilimitado nunca recusa por limite", () => {
    expect(verificarVagaDeAluno(ativa, { limiteAlunos: null }, 100000, agora).ok).toBe(true);
  });
  it("suspensa, cancelada e trial vencido recusam como somente leitura", () => {
    for (const a of [{ status: "suspensa" as const, trialAte: null }, { status: "cancelada" as const, trialAte: null }, trial(-1)]) {
      expect(verificarVagaDeAluno(a, null, 0, agora)).toMatchObject({ ok: false, motivo: "somente_leitura" });
    }
  });
  it("inadimplente ainda opera", () => {
    expect(verificarVagaDeAluno({ status: "inadimplente", trialAte: null }, { limiteAlunos: 50 }, 3, agora).ok).toBe(true);
  });
});

describe("diasRestantesDoTrial e avisoDeCobranca", () => {
  it("conta dias, zera no vencimento e ignora quem não está em trial", () => {
    expect(diasRestantesDoTrial(trial(14), agora)).toBe(14);
    expect(diasRestantesDoTrial(trial(-2), agora)).toBe(0);
    expect(diasRestantesDoTrial(ativa, agora)).toBeNull();
  });
  it("níveis do aviso", () => {
    expect(avisoDeCobranca(trial(10), agora)?.nivel).toBe("info");
    expect(avisoDeCobranca(trial(2), agora)?.nivel).toBe("alerta");
    expect(avisoDeCobranca(trial(-1), agora)?.nivel).toBe("bloqueio");
    expect(avisoDeCobranca({ status: "inadimplente", trialAte: null })?.nivel).toBe("alerta");
    expect(avisoDeCobranca({ status: "suspensa", trialAte: null })?.nivel).toBe("bloqueio");
    expect(avisoDeCobranca(ativa)).toBeNull();
  });
});
