import { describe, expect, it } from "vitest";
import { mensagemCheckin, mensagemRecusaGeo } from "./mensagens";
import type { MotivoRecusaGeo } from "@/lib/geo";

const STATUS = [
  "PRESENCA_REGISTRADA",
  "PRESENCA_COM_PENDENCIA",
  "ALREADY_PRESENT",
  "FORA_DO_HORARIO",
  "ACESSO_BLOQUEADO",
  "WEEKLY_LIMIT_REACHED",
  "AMBIGUOUS_CLASS",
  "SEM_CONSENTIMENTO_VALIDO",
  "PERFIL_INVALIDO",
  "MATRICULA_INATIVA",
  "ALUNO_NAO_ENCONTRADO",
] as const;

const MOTIVOS: MotivoRecusaGeo[] = [
  "sem_configuracao",
  "coordenadas_invalidas",
  "precisao_ruim",
  "fora_do_raio",
];

/** Nada de dinheiro na tela do aluno: nem pagamento, nem atraso, nem valor, nem pendência. */
const PALAVRAS_PROIBIDAS =
  /pag|atras|valor|R\$|mensalid|cobran|inadimpl|pend[eê]nc|d[ií]vid|d[eé]bito/i;

describe("mensagemCheckin: privacidade", () => {
  it.each(STATUS)("status_%s_nunca_cita_pagamento_atraso_ou_valor", (status) => {
    const m = mensagemCheckin({ aceito: true, status, turma: "Adulto 19h" });
    expect(m.texto).not.toMatch(PALAVRAS_PROIBIDAS);
    expect(m.texto.length).toBeGreaterThan(0);
  });

  it.each(MOTIVOS)("recusa_%s_nunca_cita_pagamento", (motivo) => {
    expect(mensagemCheckin({ aceito: false, motivo }).texto).not.toMatch(PALAVRAS_PROIBIDAS);
  });
});

describe("mensagemCheckin: textos", () => {
  it("pendencia_diz_exatamente_presenca_registrada_procure_a_recepcao", () => {
    expect(
      mensagemCheckin({ aceito: true, status: "PRESENCA_COM_PENDENCIA", turma: "Adulto 19h" }),
    ).toEqual({ ok: true, texto: "Presença registrada. Procure a recepção." });
  });

  it("bloqueio_diz_exatamente_procure_a_recepcao", () => {
    expect(mensagemCheckin({ aceito: true, status: "ACESSO_BLOQUEADO", turma: null })).toEqual({
      ok: false,
      texto: "Não foi possível liberar o seu check-in agora. Procure a recepção.",
    });
    expect(mensagemCheckin({ aceito: true, status: "MATRICULA_INATIVA", turma: null })).toEqual({
      ok: false,
      texto: "Não foi possível liberar o seu check-in agora. Procure a recepção.",
    });
  });

  it("presenca_normal_cita_a_turma", () => {
    const m = mensagemCheckin({ aceito: true, status: "PRESENCA_REGISTRADA", turma: "Adulto 19h" });
    expect(m.ok).toBe(true);
    expect(m.texto).toContain("Adulto 19h");
  });

  it("presenca_normal_sem_turma_ainda_confirma", () => {
    const m = mensagemCheckin({ aceito: true, status: "PRESENCA_REGISTRADA", turma: null });
    expect(m).toMatchObject({ ok: true });
  });

  it("presenca_ja_registrada_e_sucesso", () => {
    expect(mensagemCheckin({ aceito: true, status: "ALREADY_PRESENT", turma: "x" }).ok).toBe(true);
  });

  it("fora_do_horario_explica_a_janela", () => {
    const m = mensagemCheckin({ aceito: true, status: "FORA_DO_HORARIO", turma: null });
    expect(m.ok).toBe(false);
    expect(m.texto).toMatch(/30 minutos/);
  });
});

describe("mensagemRecusaGeo", () => {
  it("cada_motivo_tem_texto_proprio", () => {
    const textos = new Set(MOTIVOS.map(mensagemRecusaGeo));
    expect(textos.size).toBe(MOTIVOS.length);
  });
});
