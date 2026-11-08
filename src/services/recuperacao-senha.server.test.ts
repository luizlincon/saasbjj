import { describe, expect, it, vi } from "vitest";
import { fakeSupabase } from "@/test/fake-supabase";
import { lerIdentificador, solicitarRecuperacao } from "./recuperacao-senha.server";

const SITE = "https://www.progressivebjj.com.br";

function montar(opts: {
  perfis?: unknown[];
  telefoneExtra?: string | null;
  link?: { token?: string | null; erro?: string | null };
  whatsapp?: boolean;
}) {
  const { cliente } = fakeSupabase({
    profiles: { data: opts.perfis ?? [] },
    students: { data: opts.telefoneExtra ? { phone: opts.telefoneExtra } : null },
    guardians: { data: null },
    teachers: { data: null },
  });
  const generateLink = vi.fn(async () => ({
    data: opts.link?.token === null ? null : { properties: { hashed_token: opts.link?.token ?? "tok/abc+123" } },
    error: opts.link?.erro ? { message: opts.link.erro } : null,
  }));
  const admin = { from: (cliente as unknown as { from: unknown }).from, auth: { admin: { generateLink } } };
  const enviar = vi.fn(async (_m: unknown) => ({ ok: true, idExterno: "x" }));
  return { admin: admin as never, generateLink, enviar, whatsapp: opts.whatsapp === false ? null : { enviar } };
}

const perfil = (extra: Record<string, unknown> = {}) => ({ id: "u1", full_name: "Maria Souza", email: "maria@exemplo.com", phone: "(11) 99999-8888", cpf: "52998224725", ...extra });

describe("lerIdentificador", () => {
  it("e-mail, CPF válido e celular", () => {
    expect(lerIdentificador(" Maria@Exemplo.com ")).toEqual({ tipo: "email", valor: "maria@exemplo.com" });
    expect(lerIdentificador("529.982.247-25")).toEqual({ tipo: "cpf", valor: "52998224725" });
    expect(lerIdentificador("(11) 99999-8888")).toEqual({ tipo: "celular", valor: "11999998888" });
  });
  it("lixo e CPF inválido viram nulo", () => {
    expect(lerIdentificador("abc")).toBeNull();
    expect(lerIdentificador("111.111.111-11")).toBeNull();
    expect(lerIdentificador("a@")).toBeNull();
  });
});

describe("solicitarRecuperacao", () => {
  it("manda o link ao celular do cadastro, apontando para a página do portal (não para o endereço de verificação)", async () => {
    const m = montar({ perfis: [perfil()] });
    const r = await solicitarRecuperacao({ admin: m.admin, whatsapp: m.whatsapp, siteUrl: SITE + "/", identificador: "maria@exemplo.com", agora: new Date("2026-11-08T15:00:00Z") });
    expect(r).toBe("enviado");
    expect(m.generateLink).toHaveBeenCalledWith({ type: "recovery", email: "maria@exemplo.com" });
    const msg = m.enviar.mock.calls[0]![0] as { destino: string; texto: string; idempotencia: string };
    expect(msg.destino).toMatch(/^55?11999998888$/);
    expect(msg.texto).toContain(`${SITE}/recuperar-senha?t=tok%2Fabc%2B123`);
    expect(msg.texto).toContain("Olá, Maria.");
    expect(msg.texto).toContain("1 hora");
    expect(msg.texto).not.toContain("/auth/v1/verify");
    expect(msg.idempotencia).toMatch(/^recuperacao:u1:/);
  });

  it("sem celular no perfil, usa o do aluno ligado à conta", async () => {
    const m = montar({ perfis: [perfil({ phone: null })], telefoneExtra: "11988887777" });
    expect(await solicitarRecuperacao({ admin: m.admin, whatsapp: m.whatsapp, siteUrl: SITE, identificador: "maria@exemplo.com" })).toBe("enviado");
    expect((m.enviar.mock.calls[0]![0] as { destino: string }).destino).toMatch(/11988887777$/);
  });

  it("cadastro que não existe: não gera link nem manda nada", async () => {
    const m = montar({ perfis: [] });
    expect(await solicitarRecuperacao({ admin: m.admin, whatsapp: m.whatsapp, siteUrl: SITE, identificador: "ninguem@exemplo.com" })).toBe("ignorado");
    expect(m.generateLink).not.toHaveBeenCalled();
    expect(m.enviar).not.toHaveBeenCalled();
  });

  it("dois cadastros com o mesmo dado: ambíguo, não manda para ninguém", async () => {
    const m = montar({ perfis: [perfil(), perfil({ id: "u2" })] });
    expect(await solicitarRecuperacao({ admin: m.admin, whatsapp: m.whatsapp, siteUrl: SITE, identificador: "maria@exemplo.com" })).toBe("ignorado");
    expect(m.enviar).not.toHaveBeenCalled();
  });

  it("sem nenhum celular cadastrado: não manda (e não vaza o motivo)", async () => {
    const m = montar({ perfis: [perfil({ phone: null })], telefoneExtra: null });
    expect(await solicitarRecuperacao({ admin: m.admin, whatsapp: m.whatsapp, siteUrl: SITE, identificador: "maria@exemplo.com" })).toBe("ignorado");
    expect(m.generateLink).not.toHaveBeenCalled();
  });

  it("WhatsApp desligado: não gera link (para não deixar token solto)", async () => {
    const m = montar({ perfis: [perfil()], whatsapp: false });
    expect(await solicitarRecuperacao({ admin: m.admin, whatsapp: m.whatsapp, siteUrl: SITE, identificador: "maria@exemplo.com" })).toBe("ignorado");
    expect(m.generateLink).not.toHaveBeenCalled();
  });

  it("falha ao gerar o link: ignora sem mandar mensagem", async () => {
    const m = montar({ perfis: [perfil()], link: { token: null, erro: "falhou" } });
    expect(await solicitarRecuperacao({ admin: m.admin, whatsapp: m.whatsapp, siteUrl: SITE, identificador: "maria@exemplo.com" })).toBe("ignorado");
    expect(m.enviar).not.toHaveBeenCalled();
  });

  it("identificador inválido não consulta o banco", async () => {
    const m = montar({ perfis: [perfil()] });
    expect(await solicitarRecuperacao({ admin: m.admin, whatsapp: m.whatsapp, siteUrl: SITE, identificador: "xx" })).toBe("ignorado");
    expect(m.generateLink).not.toHaveBeenCalled();
  });
});
