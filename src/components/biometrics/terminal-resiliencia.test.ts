import { describe, expect, it } from "vitest";
import {
  classificarErroCamera,
  deveReligarCamera,
  ehErroDeSessao,
  requisitar,
  videoAvancou,
} from "./terminal-resiliencia";

/** fetch que nunca responde, mas respeita o `signal` (como o de verdade). */
const fetchPendurado: typeof fetch = (_url, init) =>
  new Promise((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
  });

describe("requisitar (timeout)", () => {
  it("fetch_pendurado_vira_timeout_em_vez_de_travar_para_sempre", async () => {
    const r = await requisitar(fetchPendurado, "/x", { method: "POST" }, 30);
    expect(r).toEqual({ ok: false, motivo: "timeout" });
  });

  it("falha_de_rede_vira_motivo_rede", async () => {
    const f: typeof fetch = async () => {
      throw new TypeError("Failed to fetch");
    };
    expect(await requisitar(f, "/x", {}, 1000)).toEqual({ ok: false, motivo: "rede" });
  });

  it("resposta_normal_passa_com_o_signal_de_prazo", async () => {
    let signal: AbortSignal | null | undefined;
    const f: typeof fetch = async (_u, init) => {
      signal = init?.signal;
      return new Response("{}", { status: 200 });
    };
    const r = await requisitar(f, "/x", {}, 1000);
    expect(r.ok).toBe(true);
    expect(signal).toBeInstanceOf(AbortSignal);
  });

  it("trava_ocupado_e_liberada_apos_o_timeout_no_padrao_try_finally_do_hook", async () => {
    const ocupado = { current: false };
    const processar = async () => {
      if (ocupado.current) return "ignorado";
      ocupado.current = true;
      try {
        const r = await requisitar(fetchPendurado, "/x", {}, 20);
        return r.ok ? "ok" : "vps_indisponivel";
      } finally {
        ocupado.current = false;
      }
    };
    expect(await processar()).toBe("vps_indisponivel");
    expect(ocupado.current).toBe(false);
    expect(await processar()).toBe("vps_indisponivel"); // o próximo quadro volta a ser processado
  });
});

describe("ehErroDeSessao", () => {
  it.each([
    new Error("Unauthorized: Invalid token"),
    new Error("Unauthorized: No authorization header provided"),
    new Error("JWT expired"),
    Object.assign(new Error("x"), { status: 401 }),
  ])("sessão: %s", (e) => expect(ehErroDeSessao(e)).toBe(true));

  it.each([new Error("Sem permissão para operar o terminal"), new Error("fetch failed"), null, undefined])(
    "não é sessão: %s",
    (e) => expect(ehErroDeSessao(e)).toBe(false),
  );
});

describe("câmera", () => {
  it("todo_estado_de_falha_religa_sozinho_e_os_normais_nao", () => {
    for (const s of ["denied", "unavailable", "busy", "error"] as const) expect(deveReligarCamera(s)).toBe(true);
    for (const s of ["initializing", "waiting"] as const) expect(deveReligarCamera(s)).toBe(false);
  });

  it("classifica_os_erros_do_getUserMedia", () => {
    expect(classificarErroCamera("OverconstrainedError")).toBe("restricao");
    expect(classificarErroCamera("NotAllowedError")).toBe("denied");
    expect(classificarErroCamera("NotFoundError")).toBe("unavailable");
    expect(classificarErroCamera("NotReadableError")).toBe("busy");
    expect(classificarErroCamera("Qualquer")).toBe("error");
  });

  it("selo_so_com_quadros_novos", () => {
    expect(videoAvancou(null, 0)).toBe(false);
    expect(videoAvancou(null, 0.5)).toBe(true);
    expect(videoAvancou(3, 3)).toBe(false); // congelado
    expect(videoAvancou(3, 3.2)).toBe(true);
  });
});
