import { describe, expect, it } from "vitest";
import { montarPassos, progressoDoOnboarding, type SinaisDaAcademia } from "./onboarding";

const vazio: SinaisDaAcademia = { dadosPreenchidos: false, asaasConfigurado: false, whatsappConectado: false, planoContratado: false, planosDeMensalidade: 0, turmas: 0, alunos: 0 };

describe("progressoDoOnboarding", () => {
  it("academia nova: nada feito, primeiro passo é os dados", () => {
    const p = progressoDoOnboarding(vazio);
    expect(p.feitos).toBe(0);
    expect(p.total).toBe(7);
    expect(p.obrigatoriosFaltando).toBe(4);
    expect(p.essencialConcluido).toBe(false);
    expect(p.proximo?.id).toBe("dados");
  });

  it("obrigatórios feitos: essencial concluído mesmo com opcionais pendentes; próximo é um opcional", () => {
    const p = progressoDoOnboarding({ ...vazio, dadosPreenchidos: true, planosDeMensalidade: 2, turmas: 1, alunos: 3 });
    expect(p.essencialConcluido).toBe(true);
    expect(p.obrigatoriosFaltando).toBe(0);
    expect(p.proximo?.opcional).toBe(true);
  });

  it("tudo feito: sem próximo", () => {
    const p = progressoDoOnboarding({ dadosPreenchidos: true, asaasConfigurado: true, whatsappConectado: true, planoContratado: true, planosDeMensalidade: 1, turmas: 1, alunos: 1 });
    expect(p.feitos).toBe(p.total);
    expect(p.proximo).toBeNull();
  });

  it("WhatsApp desconhecido (consulta falhou) não conta como feito", () => {
    const passo = montarPassos({ ...vazio, whatsappConectado: null }).find((x) => x.id === "whatsapp");
    expect(passo?.feito).toBe(false);
  });

  it("obrigatórios vêm antes dos opcionais na lista de próximos", () => {
    const p = progressoDoOnboarding({ ...vazio, dadosPreenchidos: true, asaasConfigurado: true });
    expect(p.proximo?.id).toBe("mensalidade");
  });
});
