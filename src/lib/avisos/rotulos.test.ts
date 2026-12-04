import { describe, expect, it } from "vitest";
import { podeReenviar, rotuloStatus, rotuloTipo , rotuloAvisoDoAluno } from "./rotulos";
import type { StatusAviso, TipoAviso } from "./tipos";

const STATUS: StatusAviso[] = [
  "pendente",
  "enviando",
  "enviada",
  "falhou",
  "cancelada",
  "expirada",
  "sem_destino",
  "lida",
];
const TIPOS: TipoAviso[] = [
  "lembrete_vespera",
  "vencimento",
  "atraso",
  "aviso_professor_atraso",
  "matricula_confirmada",
  "cobranca_avulsa",
  "graduacao",
  "ausencia",
];

describe("rotuloStatus", () => {
  it.each(STATUS)("%s_tem_rotulo_em_portugues_nao_vazio", (s) => {
    expect(rotuloStatus(s).texto.length).toBeGreaterThan(0);
  });

  it("falhou_e_erro", () => {
    expect(rotuloStatus("falhou").tom).toBe("erro");
  });

  it.each(["enviada", "lida"] as const)("%s_e_ok", (s) => {
    expect(rotuloStatus(s).tom).toBe("ok");
  });

  it("pendente_e_neutro", () => {
    expect(rotuloStatus("pendente").tom).toBe("neutro");
  });

  it.each(["sem_destino", "expirada"] as const)(
    "%s_pede_atencao_porque_o_cliente_nao_foi_avisado",
    (s) => {
      expect(rotuloStatus(s).tom).toBe("aviso");
    },
  );
});

describe("rotuloTipo", () => {
  it.each(TIPOS)("%s_tem_rotulo_em_portugues_nao_vazio", (t) => {
    expect(rotuloTipo(t).length).toBeGreaterThan(0);
  });
});

describe("podeReenviar", () => {
  const agora = new Date("2026-11-03T15:00:00Z");
  const horasAtras = (h: number) => new Date(agora.getTime() - h * 3_600_000).toISOString();
  const aviso = (sobre: Partial<Parameters<typeof podeReenviar>[0]> = {}) => ({
    tipo: "atraso" as TipoAviso,
    canal: "whatsapp",
    status: "falhou" as StatusAviso,
    created_at: agora.toISOString(),
    ...sobre,
  });

  it("falhou_de_atraso_pode", () => {
    expect(podeReenviar(aviso(), agora)).toBe(true);
  });

  it("expirada_de_atraso_pode_porque_o_texto_continua_verdadeiro", () => {
    expect(podeReenviar(aviso({ status: "expirada" }), agora)).toBe(true);
  });

  it.each(["lembrete_vespera", "vencimento"] as const)(
    "expirada_de_%s_nao_pode_porque_o_texto_ficou_errado",
    (tipo) => {
      expect(podeReenviar(aviso({ tipo, status: "expirada" }), agora)).toBe(false);
    },
  );

  it("falhou_de_lembrete_recente_pode_e_antigo_nao", () => {
    expect(
      podeReenviar(aviso({ tipo: "lembrete_vespera", created_at: horasAtras(2) }), agora),
    ).toBe(true);
    expect(
      podeReenviar(aviso({ tipo: "lembrete_vespera", created_at: horasAtras(30) }), agora),
    ).toBe(false);
  });

  it("painel_nunca_e_reenviado", () => {
    expect(podeReenviar(aviso({ canal: "painel" }), agora)).toBe(false);
  });

  it.each(["pendente", "enviando", "enviada", "cancelada", "sem_destino", "lida"] as const)(
    "status_%s_nao_oferece_reenvio",
    (status) => {
      expect(podeReenviar(aviso({ status }), agora)).toBe(false);
    },
  );
});

describe("rotuloAvisoDoAluno", () => {
  it("nomeia o tipo conhecido e cai em 'Aviso' para o desconhecido", () => {
    expect(rotuloAvisoDoAluno("atraso")).toBe("Em atraso");
    expect(rotuloAvisoDoAluno("tipo_novo")).toBe("Aviso");
    expect(rotuloAvisoDoAluno("constructor")).toBe("Aviso");
  });
});