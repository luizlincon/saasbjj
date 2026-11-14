import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { fakeSupabase, gravou } from "@/test/fake-supabase";
import { assinaturaConfere, receberEventoWellhub } from "./wellhub.server";

const SEGREDO = "segredo-de-teste";
const assinar = (corpo: string, segredo = SEGREDO) => createHmac("sha1", segredo).update(corpo).digest("hex");

const corpoAgendamento = JSON.stringify({
  event_type: "booking-requested",
  event_data: { user: { unique_token: "u-1", name: "Maria Souza" }, slot: { id: 77, class_id: 45, booking_number: "B-9", occur_date: "2026-11-21T00:00:00Z" } },
});

const montar = (extra: Record<string, any> = {}) => {
  const { cliente, chamadas } = fakeSupabase({
    wellhub_turmas: { data: { class_id: "t1", classes: { name: "Adulto 21h" } } },
    wellhub_agendamentos: { data: { id: "ag1" } },
    whatsapp_templates: { data: { body: "Wellhub: {{aluno}} na turma {{turma}}, {{data}} às {{hora}}." } },
    classes: { data: { teacher_id: "p1", teachers: { id: "p1", phone: "61999990000", user_id: "usr1" } } },
    teachers: { data: [] },
    notificacoes: {},
    ...extra,
  });
  return { chamadas, deps: { supabase: cliente, segredo: SEGREDO, agora: () => new Date("2026-11-14T13:00:00Z") } };
};

describe("assinaturaConfere", () => {
  it("aceita o HMAC-SHA1 hex do corpo, com ou sem prefixo sha1=", () => {
    const sig = assinar("{}");
    expect(assinaturaConfere("{}", sig, SEGREDO)).toBe(true);
    expect(assinaturaConfere("{}", `sha1=${sig}`, SEGREDO)).toBe(true);
  });
  it("recusa corpo alterado, segredo errado, ausência de assinatura ou de segredo", () => {
    const sig = assinar("{}");
    expect(assinaturaConfere('{"a":1}', sig, SEGREDO)).toBe(false);
    expect(assinaturaConfere("{}", assinar("{}", "outro"), SEGREDO)).toBe(false);
    expect(assinaturaConfere("{}", null, SEGREDO)).toBe(false);
    expect(assinaturaConfere("{}", sig, undefined)).toBe(false);
  });
});

describe("receberEventoWellhub", () => {
  it("sem segredo configurado a rota fica fechada", async () => {
    const { deps } = montar();
    const r = await receberEventoWellhub(corpoAgendamento, assinar(corpoAgendamento), { ...deps, segredo: undefined });
    expect(r).toMatchObject({ ok: false, status: 503 });
  });

  it("assinatura errada: recusa e não grava nada", async () => {
    const { chamadas, deps } = montar();
    const r = await receberEventoWellhub(corpoAgendamento, "00", deps);
    expect(r).toMatchObject({ ok: false, status: 401 });
    expect(gravou(chamadas, "wellhub_agendamentos", "insert")).toHaveLength(0);
  });

  it("corpo que não é JSON ou sem evento: 400", async () => {
    const { deps } = montar();
    expect(await receberEventoWellhub("não é json", assinar("não é json"), deps)).toMatchObject({ ok: false, status: 400 });
    const semEvento = JSON.stringify({ event_data: {} });
    expect(await receberEventoWellhub(semEvento, assinar(semEvento), deps)).toMatchObject({ ok: false, status: 400 });
  });

  it("agendamento: grava, liga à turma e avisa o professor (WhatsApp e painel)", async () => {
    const { chamadas, deps } = montar();
    const r = await receberEventoWellhub(corpoAgendamento, assinar(corpoAgendamento), deps);
    expect(r).toMatchObject({ ok: true, duplicado: false, avisados: 2 });
    const gravado = gravou(chamadas, "wellhub_agendamentos", "insert")[0]!.args[0] as Record<string, unknown>;
    expect(gravado).toMatchObject({ evento_id: "booking-requested:B-9", class_id: "t1", booking_number: "B-9", status: "recebido" });
    const linhas = gravou(chamadas, "notificacoes", "upsert")[0]!.args[0] as Array<{ canal: string; texto: string; tipo: string; chave: string }>;
    expect(linhas).toHaveLength(2);
    expect(linhas.map((l) => l.canal).sort()).toEqual(["painel", "whatsapp"]);
    expect(linhas[0]!.texto).toBe("Wellhub: Maria Souza na turma Adulto 21h, sex 20/11 às 21:00.");
    expect(linhas.every((l) => l.tipo === "wellhub_professor" && String(l.chave).startsWith("wh:B-9:"))).toBe(true);
  });

  it("o mesmo evento reenviado não duplica nem avisa de novo", async () => {
    const { chamadas, deps } = montar({ wellhub_agendamentos: { error: { code: "23505", message: "duplicate" } } });
    const r = await receberEventoWellhub(corpoAgendamento, assinar(corpoAgendamento), deps);
    expect(r).toMatchObject({ ok: true, duplicado: true, avisados: 0 });
    expect(gravou(chamadas, "notificacoes", "upsert")).toHaveLength(0);
  });

  it("cancelamento: cancela o aviso que ainda não saiu e marca a reserva como cancelada", async () => {
    const corpo = JSON.stringify({ event_type: "booking-canceled", event_data: { booking_number: "B-9" } });
    const { chamadas, deps } = montar();
    const r = await receberEventoWellhub(corpo, assinar(corpo), deps);
    expect(r).toMatchObject({ ok: true, avisados: 0 });
    expect(gravou(chamadas, "notificacoes", "update")[0]!.args[0]).toEqual({ status: "cancelada" });
    expect(gravou(chamadas, "notificacoes", "like")[0]!.args).toEqual(["chave", "wh:B-9:%"]);
    expect(gravou(chamadas, "wellhub_agendamentos", "update").some((c) => (c.args[0] as { status: string }).status === "cancelado")).toBe(true);
  });
});
