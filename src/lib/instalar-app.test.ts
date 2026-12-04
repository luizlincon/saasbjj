import { describe, expect, it } from "vitest";
import { deveConvidarInstalar, REPETIR_CONVITE_MS, sistemaDoAparelho } from "./instalar-app";

const base = { sistema: "ios" as const, standalone: false, podeInstalar: false, dispensadoEm: null, agora: 1_000_000_000_000 };

describe("sistemaDoAparelho", () => {
  it("reconhece iPhone, iPad e Android", () => {
    expect(sistemaDoAparelho("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)")).toBe("ios");
    expect(sistemaDoAparelho("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)")).toBe("ios");
    expect(sistemaDoAparelho("Mozilla/5.0 (Linux; Android 14; Pixel 8)")).toBe("android");
    expect(sistemaDoAparelho("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe("outro");
  });
  it("iPad moderno (se apresenta como Mac) é reconhecido pelo toque; Mac de verdade não", () => {
    const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15";
    expect(sistemaDoAparelho(mac, 5)).toBe("ios");
    expect(sistemaDoAparelho(mac, 0)).toBe("outro");
  });
  it("navegador dentro de outro app (Instagram, Facebook, WebView Android) não recebe convite", () => {
    expect(sistemaDoAparelho("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Instagram 300.0")).toBe("outro");
    expect(sistemaDoAparelho("Mozilla/5.0 (iPhone) [FBAN/FBIOS;FBAV/450.0]")).toBe("outro");
    expect(sistemaDoAparelho("Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36")).toBe("outro");
  });
});

describe("deveConvidarInstalar", () => {
  it("iPhone no navegador: convida (a instalação é manual)", () => expect(deveConvidarInstalar(base)).toBe(true));
  it("já instalado (standalone): não convida", () => expect(deveConvidarInstalar({ ...base, standalone: true })).toBe(false));
  it("computador: não convida", () => expect(deveConvidarInstalar({ ...base, sistema: "outro" })).toBe(false));
  it("Android só convida quando o navegador ofereceu a instalação", () => {
    expect(deveConvidarInstalar({ ...base, sistema: "android", podeInstalar: false })).toBe(false);
    expect(deveConvidarInstalar({ ...base, sistema: "android", podeInstalar: true })).toBe(true);
  });
  it("dispensado há menos de 30 dias: não; passado o prazo: volta", () => {
    expect(deveConvidarInstalar({ ...base, dispensadoEm: base.agora - 1000 })).toBe(false);
    expect(deveConvidarInstalar({ ...base, dispensadoEm: base.agora - REPETIR_CONVITE_MS })).toBe(true);
  });
  it("data de dispensa no futuro (relógio errado) não bloqueia para sempre", () => {
    expect(deveConvidarInstalar({ ...base, dispensadoEm: base.agora + 10_000_000 })).toBe(true);
  });
});
