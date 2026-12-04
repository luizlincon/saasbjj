import { describe, expect, it } from "vitest";
import { chaveParaBytes, estadoDasNotificacoes } from "./notificacoes-app";

const base = {
  pronto: true,
  chaveDoServidor: "BKey",
  sistema: "android" as const,
  instalado: false,
  temSuporte: true,
  permissao: "default" as const,
  inscrito: false,
};

describe("estadoDasNotificacoes", () => {
  it("Android no navegador já pode ativar", () => expect(estadoDasNotificacoes(base)).toBe("pode_ativar"));
  it("iPhone sem instalar: pede para pôr na tela de início primeiro", () =>
    expect(estadoDasNotificacoes({ ...base, sistema: "ios", temSuporte: false })).toBe("instalar_no_iphone"));
  it("iPhone instalado e com suporte: pode ativar", () =>
    expect(estadoDasNotificacoes({ ...base, sistema: "ios", instalado: true })).toBe("pode_ativar"));
  it("bloqueado pelo usuário", () => expect(estadoDasNotificacoes({ ...base, permissao: "denied" })).toBe("bloqueado"));
  it("permitido mas sem inscrição (ex.: limpou dados) volta a oferecer", () =>
    expect(estadoDasNotificacoes({ ...base, permissao: "granted" })).toBe("pode_ativar"));
  it("ativo", () => expect(estadoDasNotificacoes({ ...base, permissao: "granted", inscrito: true })).toBe("ativo"));
  it("servidor sem chave", () => expect(estadoDasNotificacoes({ ...base, chaveDoServidor: null })).toBe("desligado_no_servidor"));
  it("carregando", () => expect(estadoDasNotificacoes({ ...base, chaveDoServidor: undefined })).toBe("carregando"));
  it("sem suporte", () => expect(estadoDasNotificacoes({ ...base, temSuporte: false })).toBe("sem_suporte"));
});

it("chaveParaBytes decodifica base64url", () => {
  expect([...chaveParaBytes("AQID_w")]).toEqual([1, 2, 3, 255]);
});
