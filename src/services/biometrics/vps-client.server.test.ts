import { describe, expect, it, vi } from "vitest";
import { ErroVps, mensagemErroVps, vpsEnviarRosto, vpsExcluirBiometria } from "./vps-client.server";

const ALUNO = "3f2a4b6c-1d2e-4f3a-8b4c-5d6e7f8a9b0c";
const ACADEMIA = "00000000-0000-0000-0000-000000000001";
const cfg = (fetchImpl: typeof fetch) => ({ url: "http://vps.test", segredo: "seg", academiaId: ACADEMIA, fetch: fetchImpl });

function resposta(status: number, corpo: unknown): Response {
  return new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } });
}

describe("vpsEnviarRosto", () => {
  it("envia_com_segredo_e_corpo_jpeg", async () => {
    const f = vi.fn(async () => resposta(200, { rostos: 2 }));
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const r = await vpsEnviarRosto(ALUNO, jpeg, cfg(f as unknown as typeof fetch));
    expect(r).toEqual({ rostos: 2 });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`http://vps.test/v1/alunos/${ALUNO}/rostos`);
    expect(init.method).toBe("POST");
    const headers = new Headers(init.headers);
    expect(headers.get("x-facial-secret")).toBe("seg");
    expect(headers.get("x-academia-id")).toBe("00000000000000000000000000000001");
    expect(headers.get("content-type")).toBe("image/jpeg");
    expect(init.body).toBe(jpeg);
  });

  it.each(["nenhum_rosto", "varios_rostos", "rosto_pequeno", "imagem_invalida"])(
    "422_%s_vira_erro_com_codigo",
    async (codigo) => {
      const f = vi.fn(async () => resposta(422, { erro: codigo }));
      await expect(vpsEnviarRosto(ALUNO, new Uint8Array([1]), cfg(f as unknown as typeof fetch))).rejects.toMatchObject({
        name: "ErroVps",
        codigo,
      });
    },
  );

  it("vps_fora_do_ar_vira_vps_indisponivel", async () => {
    const f = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    await expect(vpsEnviarRosto(ALUNO, new Uint8Array([1]), cfg(f as unknown as typeof fetch))).rejects.toMatchObject({
      codigo: "vps_indisponivel",
    });
  });

  it("5xx_vira_vps_indisponivel", async () => {
    const f = vi.fn(async () => resposta(502, {}));
    await expect(vpsEnviarRosto(ALUNO, new Uint8Array([1]), cfg(f as unknown as typeof fetch))).rejects.toMatchObject({
      codigo: "vps_indisponivel",
    });
  });

  it("401_vira_vps_nao_autorizada", async () => {
    const f = vi.fn(async () => resposta(401, {}));
    await expect(vpsEnviarRosto(ALUNO, new Uint8Array([1]), cfg(f as unknown as typeof fetch))).rejects.toMatchObject({
      codigo: "vps_nao_autorizada",
    });
  });

  it("sem_configuracao_vira_vps_nao_configurada", async () => {
    await expect(
      vpsEnviarRosto(ALUNO, new Uint8Array([1]), { url: undefined, segredo: undefined }),
    ).rejects.toMatchObject({ codigo: "vps_nao_configurada" });
  });

  it("aluno_id_que_nao_e_uuid_e_recusado_antes_de_chamar_a_rede", async () => {
    const f = vi.fn();
    await expect(
      vpsEnviarRosto("../../x", new Uint8Array([1]), cfg(f as unknown as typeof fetch)),
    ).rejects.toBeInstanceOf(ErroVps);
    expect(f).not.toHaveBeenCalled();
  });
});

describe("vpsExcluirBiometria", () => {
  it("chama_delete_com_segredo_e_devolve_removidos", async () => {
    const f = vi.fn(async () => resposta(200, { removidos: 3 }));
    const r = await vpsExcluirBiometria(ALUNO, cfg(f as unknown as typeof fetch));
    expect(r).toEqual({ removidos: 3 });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`http://vps.test/v1/alunos/${ALUNO}/biometria`);
    expect(init.method).toBe("DELETE");
    expect(new Headers(init.headers).get("x-facial-secret")).toBe("seg");
  });

  it("vps_fora_do_ar_lanca_vps_indisponivel", async () => {
    const f = vi.fn(async () => {
      throw new Error("ECONNREFUSED");
    });
    await expect(vpsExcluirBiometria(ALUNO, cfg(f as unknown as typeof fetch))).rejects.toMatchObject({
      codigo: "vps_indisponivel",
    });
  });
});

describe("mensagemErroVps", () => {
  it("mensagens_em_portugues_e_com_numero_da_foto", () => {
    expect(mensagemErroVps(new ErroVps("nenhum_rosto", 2))).toMatch(/foto 2/i);
    expect(mensagemErroVps(new ErroVps("vps_indisponivel"))).toMatch(/indispon/i);
  });
});

describe("recusas novas do serviço (qualidade, duplicidade, imagem grande)", () => {
  const resp = (status: number, corpo: unknown) => (async () => new Response(JSON.stringify(corpo), { status })) as unknown as typeof fetch;
  it("409 de rosto parecido chega com a mensagem do serviço, sem revelar o outro aluno", async () => {
    const f = resp(409, { erro: "rosto_parecido_com_outro_aluno", mensagem: "Este rosto e parecido com o de outro aluno ja cadastrado." });
    const erro = await vpsEnviarRosto("11111111-1111-4111-8111-111111111111", new Uint8Array([1]), { url: "https://x", segredo: "s", academiaId: ACADEMIA, fetch: f }).catch((e) => e);
    expect(erro).toBeInstanceOf(ErroVps);
    expect(erro.codigo).toBe("rosto_parecido_com_outro_aluno");
    expect(mensagemErroVps(erro)).toBe("Este rosto e parecido com o de outro aluno ja cadastrado.");
  });
  it("413 de imagem grande e 422 de qualidade viram erro com código", async () => {
    const a = await vpsEnviarRosto("11111111-1111-4111-8111-111111111111", new Uint8Array([1]), { url: "https://x", segredo: "s", academiaId: ACADEMIA, fetch: resp(413, { erro: "imagem_grande_demais" }) }).catch((e) => e);
    expect(a.codigo).toBe("imagem_grande_demais");
    expect(mensagemErroVps(a)).toContain("resolução alta demais");
    const b = await vpsEnviarRosto("11111111-1111-4111-8111-111111111111", new Uint8Array([1]), { url: "https://x", segredo: "s", academiaId: ACADEMIA, fetch: resp(422, { erro: "imagem_borrada", mensagem: "A foto esta borrada." }) }).catch((e) => e);
    expect(b.codigo).toBe("imagem_borrada");
  });
  it("503 do serviço ocupado continua sendo 'indisponível' (o terminal tenta de novo)", async () => {
    const erro = await vpsEnviarRosto("11111111-1111-4111-8111-111111111111", new Uint8Array([1]), { url: "https://x", segredo: "s", academiaId: ACADEMIA, fetch: resp(503, { erro: "servico_ocupado" }) }).catch((e) => e);
    expect(erro.codigo).toBe("vps_indisponivel");
  });
});

describe("academia nas chamadas à VPS", () => {
  it("duas_academias_mandam_ids_diferentes", async () => {
    const f = vi.fn(async () => resposta(200, { removidos: 1 }));
    await vpsExcluirBiometria(ALUNO, { ...cfg(f as unknown as typeof fetch), academiaId: "0123456789abcdef0123456789abcdef" });
    const [, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(new Headers(init.headers).get("x-academia-id")).toBe("0123456789abcdef0123456789abcdef");
  });

  it("sem_academia_no_contexto_nem_na_chamada_falha_fechado", async () => {
    const f = vi.fn(async () => resposta(200, { rostos: 1 }));
    await expect(vpsEnviarRosto(ALUNO, new Uint8Array([1]), { url: "https://x", segredo: "s", fetch: f as unknown as typeof fetch })).rejects.toThrow();
    expect(f).not.toHaveBeenCalled();
  });
});
