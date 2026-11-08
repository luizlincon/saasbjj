import { describe, expect, it } from "vitest";
import {
  ITEM_MS,
  ITENS_MAX,
  atualizarPainel,
  itemDoConfirmado,
  type ConfirmadoVps,
  type ItemPainel,
  type RespostaVps,
} from "./terminal-estado";

function resposta(sobrescreve: Partial<RespostaVps> = {}): RespostaVps {
  return { estado: "ocioso", progresso: 0, confianca: 0, aluno_id: null, site: null, ...sobrescreve };
}

const conf = (id: string, nome: string | null, status = "PRESENCA_REGISTRADA", turma: string | null = "Kids"): ConfirmadoVps => ({
  aluno_id: id,
  confianca: 0.8,
  site: { status, primeiro_nome: nome, turma },
});

describe("itemDoConfirmado", () => {
  it("presenca_registrada_mostra_nome_e_turma", () => {
    const i = itemDoConfirmado(conf("a", "Ana"), 1000);
    expect(i).toMatchObject({ alunoId: "a", tipo: "ok", titulo: "Presença registrada, Ana", detalhe: "Kids" });
    expect(i.ate).toBe(1000 + ITEM_MS);
  });

  it("bloqueio_nunca_diz_o_motivo", () => {
    for (const status of ["ACESSO_BLOQUEADO", "SEM_CONSENTIMENTO_VALIDO", "PERFIL_INVALIDO", "MATRICULA_INATIVA"]) {
      const i = itemDoConfirmado(conf("a", "Ana", status), 0);
      expect(i.tipo).toBe("aviso");
      expect(JSON.stringify(i)).not.toMatch(/inadimpl|consentimento|bloquead|pagamento|valor|R\$/i);
    }
  });

  it("sem_resposta_do_portal_ainda_confirma", () => {
    const i = itemDoConfirmado({ aluno_id: "a", confianca: 0.7, site: null }, 0);
    expect(i).toMatchObject({ tipo: "ok", titulo: "Reconhecido" });
  });
});

describe("atualizarPainel", () => {
  it("varios_confirmados_no_mesmo_quadro_viram_varios_cartoes", () => {
    const r = resposta({ estado: "confirmado", confirmados: [conf("a", "Ana"), conf("b", "Bia"), conf("c", "Caio")] });
    const { itens, resumo } = atualizarPainel([], r, 0);
    expect(itens.map((i) => i.alunoId)).toEqual(["a", "b", "c"]);
    expect(resumo).toMatchObject({ tipo: "ok", titulo: "3 presenças registradas" });
  });

  it("aceita_a_resposta_antiga_com_um_confirmado_so", () => {
    const r = resposta({ estado: "confirmado", aluno_id: "a", site: { status: "PRESENCA_REGISTRADA", primeiro_nome: "Ana", turma: null } });
    const { itens } = atualizarPainel([], r, 0);
    expect(itens).toHaveLength(1);
    expect(itens[0]).toMatchObject({ alunoId: "a", titulo: "Presença registrada, Ana" });
  });

  it("cartao_fica_na_tela_apos_os_quadros_seguintes_e_sai_no_prazo", () => {
    const primeiro = atualizarPainel([], resposta({ estado: "confirmado", confirmados: [conf("a", "Ana")] }), 0);
    const depois = atualizarPainel(primeiro.itens, resposta({ estado: "ocioso" }), 5000);
    expect(depois.itens).toHaveLength(1);
    const muitoDepois = atualizarPainel(depois.itens, resposta({ estado: "ocioso" }), ITEM_MS + 1);
    expect(muitoDepois.itens).toHaveLength(0);
  });

  it("mesma_pessoa_confirmada_de_novo_substitui_o_cartao", () => {
    const a = atualizarPainel([], resposta({ estado: "confirmado", confirmados: [conf("a", "Ana")] }), 0);
    const b = atualizarPainel(a.itens, resposta({ estado: "confirmado", confirmados: [conf("a", "Ana", "ALREADY_PRESENT")] }), 2000);
    expect(b.itens).toHaveLength(1);
    expect(b.itens[0]!.titulo).toMatch(/já está presente/);
    expect(b.itens[0]!.ate).toBe(2000 + ITEM_MS);
  });

  it("os_mais_novos_vao_na_frente_e_a_lista_tem_teto", () => {
    let itens: ItemPainel[] = [];
    for (let i = 0; i < ITENS_MAX + 3; i++) {
      itens = atualizarPainel(itens, resposta({ estado: "confirmado", confirmados: [conf(`id${i}`, `N${i}`)] }), i).itens;
    }
    expect(itens).toHaveLength(ITENS_MAX);
    expect(itens[0]!.alunoId).toBe(`id${ITENS_MAX + 2}`);
  });

  it("reconhecendo_varias_pessoas_mostra_quantas_sem_nomes", () => {
    const { resumo, itens } = atualizarPainel([], resposta({ estado: "vendo", progresso: 0.5, reconhecendo: 3, rostos: 3 }), 0);
    expect(resumo).toMatchObject({ tipo: "neutro", titulo: "Reconhecendo 3 pessoas…", progresso: 0.5 });
    expect(itens).toEqual([]);
  });

  it("nunca_pede_para_chegar_perto", () => {
    for (const r of [resposta(), resposta({ estado: "vendo", reconhecendo: 1 }), resposta({ estado: "desconhecido" })]) {
      const { resumo } = atualizarPainel([], r, 0);
      expect(JSON.stringify(resumo)).not.toMatch(/aproxime|perto|chegue/i);
    }
  });

  it("erro_do_servico_mantem_a_lista_e_avisa", () => {
    const a = atualizarPainel([], resposta({ estado: "confirmado", confirmados: [conf("a", "Ana")] }), 0);
    const e = atualizarPainel(a.itens, { erro: "vps_indisponivel" }, 1000);
    expect(e.itens).toHaveLength(1);
    expect(e.resumo.tipo).toBe("erro");
  });

  it("confirmado_ja_na_lista_com_resposta_de_espera_nao_some", () => {
    const a = atualizarPainel([], resposta({ estado: "confirmado", confirmados: [conf("a", "Ana")] }), 0);
    const b = atualizarPainel(a.itens, resposta({ estado: "vendo", progresso: 1, rostos: 1 }), 400);
    expect(b.itens.map((i) => i.alunoId)).toEqual(["a"]);
  });
});
