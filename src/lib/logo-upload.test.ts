import { describe, expect, it } from "vitest";
import { LOGO_MAX_BYTES, lerLogoEnviada } from "./logo-upload";
import { logoSegura } from "./marca-academia";

const dataUrl = (bytes: number[] | Buffer, mime = "image/png") => `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3];

describe("lerLogoEnviada", () => {
  it("aceita PNG e devolve os bytes", () => {
    expect(Array.from(lerLogoEnviada(dataUrl(PNG)) ?? [])).toEqual(PNG);
  });
  it("recusa outro formato, mesmo que se diga PNG", () => {
    expect(lerLogoEnviada(dataUrl(PNG, "image/svg+xml"))).toBeNull();
    expect(lerLogoEnviada(dataUrl([...Buffer.from("<svg onload=alert(1)>")]))).toBeNull();
    expect(lerLogoEnviada("data:image/png;base64,@@@")).toBeNull();
    expect(lerLogoEnviada("https://exemplo.com/logo.png")).toBeNull();
  });
  it("recusa acima do limite", () => {
    const grande = Buffer.alloc(LOGO_MAX_BYTES + 1);
    Buffer.from(PNG).copy(grande);
    expect(lerLogoEnviada(dataUrl(grande))).toBeNull();
  });
});

describe("endereço público do Storage", () => {
  it("passa na validação da marca, com o ?v= de cache", () => {
    const url = "https://abcdefgh.supabase.co/storage/v1/object/public/logos/00000000-0000-0000-0000-000000000001/logo.png?v=1766666666";
    expect(logoSegura(url)).toBe(url);
  });
});
