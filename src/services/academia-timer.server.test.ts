import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdminBruto: {} }));

import { academiaDoContexto } from "@/lib/tenant.server";
import { academiasParaProcessar, porAcademia } from "./academia-timer.server";

const linha = (id: string, status: string, trial_ate: string | null = null) => ({ id, slug: `s-${id}`, status, trial_ate });

describe("academiasParaProcessar", () => {
  it("só ativa, inadimplente e trial no prazo", async () => {
    const lista = await academiasParaProcessar(
      async () => [
        linha("1", "ativa"),
        linha("2", "inadimplente"),
        linha("3", "trial", "2026-12-20T00:00:00Z"),
        linha("4", "trial", "2026-12-01T00:00:00Z"),
        linha("5", "suspensa"),
        linha("6", "cancelada"),
        linha("7", "esquisito"),
      ],
      new Date("2026-12-18T12:00:00Z"),
    );
    expect(lista.map((a) => a.id)).toEqual(["1", "2", "3"]);
  });
});

describe("porAcademia", () => {
  const academias = (ids: string[]) => ids.map((id) => ({ id, slug: `s-${id}`, status: "ativa" as const, trialAte: null }));

  it("roda a tarefa uma vez por academia, cada uma no seu contexto", async () => {
    const vistos: (string | null)[] = [];
    const r = await porAcademia(async () => {
      vistos.push(academiaDoContexto());
      return "ok";
    }, academias(["a", "b"]));
    expect(vistos).toEqual(["a", "b"]);
    expect(r.academias.map((x) => x.ok)).toEqual([true, true]);
  });

  it("o erro de uma academia não impede as outras", async () => {
    const r = await porAcademia(async () => {
      if (academiaDoContexto() === "a") throw new Error("falhou");
      return 1;
    }, academias(["a", "b"]));
    expect(r.academias).toEqual([
      { slug: "s-a", ok: false, erro: "falhou" },
      { slug: "s-b", ok: true, resultado: 1 },
    ]);
  });
});
