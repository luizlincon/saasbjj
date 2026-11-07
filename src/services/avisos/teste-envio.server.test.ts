import { describe, expect, it, vi } from "vitest";
import type { CanalEnvio, MensagemEnvio, ResultadoEnvio } from "@/lib/avisos/tipos";
import { enviarTesteDeCanal } from "./teste-envio.server";

const canalQue = (r: ResultadoEnvio) =>
  ({ enviar: vi.fn(async (_m: MensagemEnvio) => r) }) satisfies CanalEnvio;

describe("enviarTesteDeCanal", () => {
  it("whatsapp_normaliza_o_telefone_e_envia_texto_de_teste_sem_dados_de_aluno", async () => {
    const whatsapp = canalQue({ ok: true, idExterno: "W1" });
    const r = await enviarTesteDeCanal({
      canal: "whatsapp",
      destino: "(11) 99999-8888",
      whatsapp,
      email: null,
    });
    expect(r).toMatchObject({ ok: true, idExterno: "W1" });
    expect(whatsapp.enviar).toHaveBeenCalledTimes(1);
    const enviada = whatsapp.enviar.mock.calls[0]![0];
    expect(enviada).toMatchObject({
      canal: "whatsapp",
      destino: "5511999998888",
      templateKey: "teste",
    });
    expect(enviada.texto).toMatch(/teste/i);
    // nada de cobrança, valor ou nome de aluno no texto
    expect(enviada.texto).not.toMatch(/R\$|mensalidade|cobrança|link/i);
  });

  it("email_normaliza_o_endereco_e_leva_assunto", async () => {
    const email = canalQue({ ok: true, idExterno: "E1" });
    const r = await enviarTesteDeCanal({
      canal: "email",
      destino: "  Luis@Exemplo.com ",
      whatsapp: null,
      email,
    });
    expect(r.ok).toBe(true);
    expect(email.enviar).toHaveBeenCalledWith(
      expect.objectContaining({
        canal: "email",
        destino: "luis@exemplo.com",
        assunto: expect.stringMatching(/teste/i),
      }),
    );
  });

  it.each([
    ["whatsapp", "WhatsApp"],
    ["email", "e-mail"],
  ] as const)("provedor_desligado_de_%s_explica_e_nao_envia", async (canal, nome) => {
    const r = await enviarTesteDeCanal({
      canal,
      destino: canal === "whatsapp" ? "11999998888" : "a@b.com",
      whatsapp: null,
      email: null,
    });
    expect(r.ok).toBe(false);
    expect(r.mensagem).toMatch(/desligado/i);
    expect(r.mensagem).toContain(nome);
  });

  it.each([
    ["whatsapp", "999-8888"],
    ["whatsapp", ""],
    ["email", "semarroba"],
    ["email", ""],
  ] as const)("destino_invalido_%s_%j_nao_chama_o_provedor", async (canal, destino) => {
    const whatsapp = canalQue({ ok: true });
    const email = canalQue({ ok: true });
    const r = await enviarTesteDeCanal({ canal, destino, whatsapp, email });
    expect(r.ok).toBe(false);
    expect(whatsapp.enviar).not.toHaveBeenCalled();
    expect(email.enviar).not.toHaveBeenCalled();
  });

  it("falha_do_provedor_devolve_o_motivo_para_o_administrador_ver", async () => {
    const whatsapp = canalQue({ ok: false, permanente: true, erro: "HTTP 401" });
    const r = await enviarTesteDeCanal({
      canal: "whatsapp",
      destino: "11999998888",
      whatsapp,
      email: null,
    });
    expect(r).toMatchObject({ ok: false });
    expect(r.mensagem).toContain("HTTP 401");
  });

  it("excecao_do_provedor_nao_vaza_como_erro_nao_tratado", async () => {
    const whatsapp = {
      enviar: vi.fn(async () => {
        throw new Error("rede caiu");
      }),
    };
    const r = await enviarTesteDeCanal({
      canal: "whatsapp",
      destino: "11999998888",
      whatsapp,
      email: null,
    });
    expect(r.ok).toBe(false);
    expect(r.mensagem).toContain("rede caiu");
  });
});
