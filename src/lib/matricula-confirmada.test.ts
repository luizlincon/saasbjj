import { describe, expect, it } from "vitest";
import { textosDaConfirmacao, urlDaMatricula } from "./matricula-confirmada";

describe("textosDaConfirmacao", () => {
  it("adulto_entra_com_email_e_link_seguro_sem_cpf", () => {
    const t = textosDaConfirmacao({ ehKids: false, email: "ana@exemplo.com" });
    expect(t.acesso).toContain("ana@exemplo.com");
    expect(t.senha).toMatch(/link seguro/i); expect(t.senha).toMatch(/Nunca use o CPF/i);
    expect(t.senha).not.toMatch(/senha é o seu CPF/i);
  });

  it("kids_link_seguro_no_whatsapp_do_responsavel", () => {
    const t = textosDaConfirmacao({ ehKids: true, email: "mae@exemplo.com" });
    expect(t.acesso).toContain("mae@exemplo.com");
    expect(t.senha).toMatch(/WhatsApp do responsável/i);
  });

  it("sem_email_orienta_a_falar_com_a_recepcao_sem_inventar_endereco", () => {
    const t = textosDaConfirmacao({ ehKids: false, email: null });
    expect(t.acesso).not.toMatch(/@/);
    expect(t.acesso).toMatch(/recepção/i);
  });

  it("sempre_orienta_a_criar_a_senha_e_a_cadastrar_o_rosto_na_recepcao", () => {
    for (const ehKids of [false, true]) {
      const t = textosDaConfirmacao({ ehKids, email: "a@b.com" });
      expect(t.senha).toMatch(/criar sua senha/i);
      expect(t.proximoPasso).toMatch(/rosto|biometria/i);
      expect(t.proximoPasso).toMatch(/recepção/i);
    }
  });
});

describe("urlDaMatricula", () => {
  it("junta_a_origem_e_o_caminho_da_matricula", () => {
    expect(urlDaMatricula("https://app.flowfight.com.br")).toBe(
      "https://app.flowfight.com.br/matricula",
    );
  });

  it("nao_duplica_a_barra_final_da_origem", () => {
    expect(urlDaMatricula("https://app.flowfight.com.br/")).toBe(
      "https://app.flowfight.com.br/matricula",
    );
  });
});

describe("urlDaMatricula com academia", () => {
  it("leva o slug da academia no endereço", () => {
    expect(urlDaMatricula("https://s.com/", "gracie-barra")).toBe("https://s.com/matricula?a=gracie-barra");
  });
});
