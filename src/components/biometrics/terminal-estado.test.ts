import { describe, expect, it } from "vitest";
import {
  aplicarResposta,
  atualizarPainel,
  mensagemTerminal,
  orientacaoEnquadramento,
  reconhecimentoAvancou,
  type RespostaVps,
} from "./terminal-estado";

function resposta(sobrescreve: Partial<RespostaVps> = {}): RespostaVps {
  return { estado: "ocioso", progresso: 0, confianca: 0, aluno_id: null, site: null, ...sobrescreve };
}

const confirmado = (status: string, primeiro_nome: string | null = "Luis", turma: string | null = "Adulto") =>
  resposta({
    estado: "confirmado",
    aluno_id: "3f2a4b6c-1d2e-4f3a-8b4c-5d6e7f8a9b0c",
    confianca: 0.7,
    site: { status, primeiro_nome, turma },
  });

describe("mensagemTerminal", () => {
  it("ocioso_e_neutro", () => {
    expect(mensagemTerminal(resposta())).toMatchObject({ tipo: "neutro", titulo: "Aproxime-se da câmera" });
  });

  it("vendo_mostra_progresso_sem_dizer_quem_e", () => {
    const m = mensagemTerminal(resposta({ estado: "vendo", progresso: 0.6 }));
    expect(m).toMatchObject({ tipo: "neutro", progresso: 0.6 });
    expect(JSON.stringify(m)).not.toMatch(/Luis/);
  });

  it("desconhecido_orienta_a_procurar_a_recepcao", () => {
    expect(mensagemTerminal(resposta({ estado: "desconhecido" }))).toMatchObject({
      tipo: "aviso",
      titulo: "Não reconhecido",
      detalhe: expect.stringMatching(/recep/i),
    });
  });

  it("vps_indisponivel_manda_usar_lancamento_manual", () => {
    expect(mensagemTerminal({ erro: "vps_indisponivel" })).toMatchObject({
      tipo: "erro",
      titulo: "Reconhecimento indisponível",
      detalhe: expect.stringMatching(/manual/i),
    });
  });

  it("confirmado_com_portal_fora_do_ar_nao_sabe_o_nome", () => {
    const m = mensagemTerminal(resposta({ estado: "confirmado", aluno_id: "x", site: null }));
    expect(m).toMatchObject({ tipo: "ok", titulo: "Reconhecido", detalhe: expect.stringMatching(/será registrada/i) });
  });

  it("presenca_registrada_mostra_nome_e_turma", () => {
    expect(mensagemTerminal(confirmado("PRESENCA_REGISTRADA"))).toEqual({
      tipo: "ok",
      titulo: "Presença registrada, Luis",
      detalhe: "Adulto",
    });
  });

  it("presenca_com_pendencia_mostra_EXATAMENTE_o_mesmo_texto_de_uma_presenca_normal", () => {
    // Regressão do vazamento: um texto diferente ("Procure um professor") entregava à turma quem está devendo.
    for (const [nome, turma] of [["Ana", "Adulto"], [null, null], ["Luis", "Kids"]] as const) {
      expect(mensagemTerminal(confirmado("PRESENCA_COM_PENDENCIA", nome, turma))).toEqual(
        mensagemTerminal(confirmado("PRESENCA_REGISTRADA", nome, turma)),
      );
    }
    const m = mensagemTerminal(confirmado("PRESENCA_COM_PENDENCIA", "Ana"));
    expect(m).toEqual({ tipo: "ok", titulo: "Presença registrada, Ana", detalhe: "Adulto" });
    expect(JSON.stringify(m)).not.toMatch(/professor|inadimpl|pagamento|atras|d[ée]bito|mensalidade|bloquead|pend[êe]ncia|R\$/i);
  });

  it("item_do_painel_com_pendencia_e_identico_ao_de_presenca_normal", () => {
    const a = atualizarPainel([], confirmado("PRESENCA_COM_PENDENCIA", "Ana"), 0).itens[0];
    const b = atualizarPainel([], confirmado("PRESENCA_REGISTRADA", "Ana"), 0).itens[0];
    expect(a).toEqual(b);
  });

  it("ja_presente_e_ok", () => {
    expect(mensagemTerminal(confirmado("ALREADY_PRESENT"))).toMatchObject({
      tipo: "ok",
      titulo: "Você já está presente, Luis",
    });
  });

  it.each([
    ["FORA_DO_HORARIO", /hor/i],
    ["AMBIGUOUS_CLASS", /turma/i],
  ])("%s_e_aviso_com_texto_proprio", (status, esperado) => {
    const m = mensagemTerminal(confirmado(status));
    expect(m.tipo).toBe("aviso");
    expect(m.titulo).toMatch(/Luis/);
    expect(`${m.titulo} ${m.detalhe ?? ""}`).toMatch(esperado);
  });

  it.each([
    "ACESSO_BLOQUEADO",
    "SEM_CONSENTIMENTO_VALIDO",
    "PERFIL_INVALIDO",
    "MATRICULA_INATIVA",
    "ALUNO_NAO_ENCONTRADO",
    "WEEKLY_LIMIT_REACHED",
    "NAO_MATRICULADO_NA_TURMA",
  ])(
    "%s_manda_procurar_a_recepcao_sem_dar_o_motivo",
    (status) => {
      const m = mensagemTerminal(confirmado(status));
      expect(m.tipo).toBe("aviso");
      expect(m.titulo).toBe("Luis, procure a recepção");
      expect(m.detalhe).toBeUndefined();
    },
  );

  it("inadimplencia_nunca_aparece_na_tela_da_turma", () => {
    const todos = [
      "PRESENCA_REGISTRADA", "ALREADY_PRESENT", "FORA_DO_HORARIO", "ACESSO_BLOQUEADO", "WEEKLY_LIMIT_REACHED",
      "AMBIGUOUS_CLASS", "SEM_CONSENTIMENTO_VALIDO", "PERFIL_INVALIDO", "MATRICULA_INATIVA", "ALUNO_NAO_ENCONTRADO",
      "PRESENCA_COM_PENDENCIA", "NAO_MATRICULADO_NA_TURMA", "STATUS_QUE_NAO_EXISTE",
    ];
    for (const status of todos) {
      expect(JSON.stringify(mensagemTerminal(confirmado(status)))).not.toMatch(
        /inadimpl|pagamento|atras|d[ée]bito|mensalidade|bloquead|limite|plano|professor/i,
      );
    }
  });

  it("status_desconhecido_cai_em_procure_a_recepcao", () => {
    expect(mensagemTerminal(confirmado("STATUS_QUE_NAO_EXISTE"))).toMatchObject({
      tipo: "aviso",
      titulo: "Luis, procure a recepção",
    });
  });

  it("sem_primeiro_nome_a_mensagem_continua_coerente", () => {
    expect(mensagemTerminal(confirmado("PRESENCA_REGISTRADA", null, null))).toMatchObject({
      tipo: "ok",
      titulo: "Presença registrada",
    });
    expect(mensagemTerminal(confirmado("ACESSO_BLOQUEADO", null))).toMatchObject({ titulo: "Procure a recepção" });
  });
});

describe("aplicarResposta (destaque da confirmação)", () => {
  const ocioso = resposta();
  const desconhecido = resposta({ estado: "desconhecido" });
  const OUTRO = "aaaaaaaa-1111-4222-8333-444444444444";

  it("confirmacao_fica_na_tela_por_5s_mesmo_com_quadros_ociosos_depois", () => {
    const a = aplicarResposta(null, confirmado("PRESENCA_REGISTRADA"), 0);
    expect(a.exibir.titulo).toBe("Presença registrada, Luis");

    const b = aplicarResposta(a.destaque, ocioso, 1000);
    expect(b.exibir.titulo).toBe("Presença registrada, Luis");

    const c = aplicarResposta(b.destaque, ocioso, 4999);
    expect(c.exibir.titulo).toBe("Presença registrada, Luis");

    const d = aplicarResposta(c.destaque, ocioso, 5001);
    expect(d.exibir.titulo).toBe("Aproxime-se da câmera");
    expect(d.destaque).toBeNull();
  });

  it("desconhecido_durante_o_destaque_nao_interrompe", () => {
    // quem acabou de bater a presença vira o rosto para sair: não pode apagar a confirmação
    const a = aplicarResposta(null, confirmado("PRESENCA_REGISTRADA"), 0);
    const b = aplicarResposta(a.destaque, desconhecido, 800);
    expect(b.exibir.titulo).toBe("Presença registrada, Luis");
  });

  it("outro_aluno_confirmado_interrompe_o_destaque", () => {
    const a = aplicarResposta(null, confirmado("PRESENCA_REGISTRADA"), 0);
    const outro = { ...confirmado("PRESENCA_REGISTRADA", "Ana"), aluno_id: OUTRO };
    const b = aplicarResposta(a.destaque, outro, 1500);
    expect(b.exibir.titulo).toBe("Presença registrada, Ana");
    expect(b.destaque?.ate).toBe(1500 + 5000);
  });

  it("mesmo_aluno_confirmado_de_novo_nao_estende_o_destaque", () => {
    const a = aplicarResposta(null, confirmado("PRESENCA_REGISTRADA"), 0);
    const b = aplicarResposta(a.destaque, confirmado("ALREADY_PRESENT"), 2000);
    expect(b.exibir.titulo).toBe("Presença registrada, Luis");
    expect(b.destaque?.ate).toBe(5000);
  });

  it("presenca_com_pendencia_tambem_fica_5s_na_tela", () => {
    const a = aplicarResposta(null, confirmado("PRESENCA_COM_PENDENCIA", "Ana"), 0);
    const b = aplicarResposta(a.destaque, ocioso, 4000);
    expect(b.exibir).toEqual({ tipo: "ok", titulo: "Presença registrada, Ana", detalhe: "Adulto" });
  });

  it("sem_destaque_desconhecido_aparece_na_hora", () => {
    expect(aplicarResposta(null, desconhecido, 0).exibir.titulo).toBe("Não reconhecido");
  });

  it("vps_indisponivel_aparece_sem_destaque", () => {
    const r = aplicarResposta(null, { erro: "vps_indisponivel" }, 0);
    expect(r.exibir.tipo).toBe("erro");
    expect(r.destaque).toBeNull();
  });
});

import { LIMITE_RECONHECENDO_MS, limitarReconhecimento, MENSAGEM_NAO_IDENTIFICADO } from "./terminal-estado";

describe("limitarReconhecimento: 'Reconhecendo…' não fica para sempre", () => {
  const reconhecendo = { tipo: "neutro" as const, titulo: "Reconhecendo…", progresso: 1 };
  it("no início mostra 'Reconhecendo…'", () => {
    expect(limitarReconhecimento(reconhecendo, null, 1000)).toEqual({ resumo: reconhecendo, desde: 1000, expirou: false });
  });
  it("passado o limite sem confirmar, mostra 'Não identificado'", () => {
    const r = limitarReconhecimento(reconhecendo, 1000, 1000 + LIMITE_RECONHECENDO_MS);
    expect(r.resumo).toEqual(MENSAGEM_NAO_IDENTIFICADO);
    expect(r.expirou).toBe(true);
    expect(r.resumo.titulo).toBe("Não identificado");
  });
  it("continua 'Não identificado' enquanto o rosto segue na frente", () => {
    expect(limitarReconhecimento(reconhecendo, 1000, 60_000).resumo).toEqual(MENSAGEM_NAO_IDENTIFICADO);
  });
  it("qualquer outra mensagem zera a contagem", () => {
    const ok = { tipo: "ok" as const, titulo: "1 presença registrada" };
    expect(limitarReconhecimento(ok, 1000, 99_000)).toEqual({ resumo: ok, desde: null, expirou: false });
    // e um novo rosto recomeça do zero
    expect(limitarReconhecimento(reconhecendo, null, 99_000).expirou).toBe(false);
  });
});

describe("progresso do voto e 'todos já confirmados'", () => {
  it("progresso_que_avanca_zera_o_relogio_de_quem_so_demorou", () => {
    expect(reconhecimentoAvancou(null, 0.2)).toBe(false); // início: o relógio parte do 1º quadro
    expect(reconhecimentoAvancou(0.2, 0.4)).toBe(true);
    expect(reconhecimentoAvancou(0.4, 0.4)).toBe(false); // parado: o limite continua valendo
    expect(reconhecimentoAvancou(0.4, undefined)).toBe(false);
  });

  it("rosto_ja_confirmado_que_segue_na_frente_nao_vira_reconhecendo_nem_nao_identificado", () => {
    const vendo = resposta({ estado: "vendo", progresso: 1, rostos: 1, reconhecendo: 0 });
    const { resumo } = atualizarPainel([], vendo, 1000);
    expect(resumo.progresso).toBeUndefined(); // sem progresso, limitarReconhecimento nunca o expira
    expect(resumo.titulo).not.toMatch(/Reconhecendo/);
  });

  it("quem_esta_mesmo_em_votacao_continua_reconhecendo", () => {
    const { resumo } = atualizarPainel([], resposta({ estado: "vendo", progresso: 0.4, rostos: 1, reconhecendo: 1 }), 0);
    expect(resumo).toMatchObject({ titulo: "Reconhecendo…", progresso: 0.4 });
  });
});

describe("orientacaoEnquadramento", () => {
  it("rosto_pequeno_e_nenhum_em_condicao_orienta_com_aproxime_se", () => {
    expect(orientacaoEnquadramento(resposta({ rostos_pequenos: 1, rostos: 0 }))).toBe("Aproxime-se um pouco");
  });
  it("sem_o_campo_ou_com_rosto_em_votacao_ou_confirmado_nao_orienta", () => {
    expect(orientacaoEnquadramento(resposta())).toBeNull();
    expect(orientacaoEnquadramento(resposta({ rostos_pequenos: 1, rostos: 1, reconhecendo: 1, estado: "vendo" }))).toBeNull();
    expect(orientacaoEnquadramento(resposta({ rostos_pequenos: 1, estado: "confirmado" }))).toBeNull();
    expect(orientacaoEnquadramento({ erro: "vps_indisponivel" })).toBeNull();
  });
});
