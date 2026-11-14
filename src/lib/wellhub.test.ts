import { describe, expect, it } from "vitest";
import { classificarEvento, idDoEvento, interpretarEvento, quandoTexto } from "./wellhub";

describe("classificarEvento", () => {
  it("reconhece os eventos conhecidos, com variações de escrita", () => {
    expect(classificarEvento("booking-requested")).toBe("agendamento");
    expect(classificarEvento("booking-canceled")).toBe("cancelamento");
    expect(classificarEvento("booking-late-canceled")).toBe("cancelamento");
    expect(classificarEvento("booking.LateCancelation")).toBe("cancelamento");
    expect(classificarEvento("checkin")).toBe("checkin");
    expect(classificarEvento("checkin-booking-occurred")).toBe("checkin");
    expect(classificarEvento("qualquer-outro")).toBe("outro");
  });
});

describe("interpretarEvento", () => {
  it("lê um agendamento no formato documentado", () => {
    const e = interpretarEvento({
      event_type: "booking-requested",
      event_data: {
        user: { unique_token: "u-123", name: "Maria Souza" },
        slot: { id: 77, class_id: 45, gym_id: 857420, booking_number: "B-9", occur_date: "2026-11-20T21:00:00-03:00" },
      },
    });
    expect(e).toMatchObject({
      tipo: "agendamento",
      bookingNumber: "B-9",
      usuario: "u-123",
      usuarioNome: "Maria Souza",
      wellhubClassId: "45",
      wellhubSlotId: "77",
      inicio: "2026-11-21T00:00:00.000Z",
    });
  });

  it("campo que não acha vira null, sem quebrar", () => {
    const e = interpretarEvento({ event_type: "booking-requested", event_data: {} });
    expect(e).toMatchObject({ tipo: "agendamento", bookingNumber: null, usuario: null, wellhubClassId: null, inicio: null });
  });

  it("corpo sem nome de evento ou que não é objeto não é evento", () => {
    expect(interpretarEvento({ event_data: {} })).toBeNull();
    expect(interpretarEvento("texto")).toBeNull();
    expect(interpretarEvento(null)).toBeNull();
  });

  it("data inválida é ignorada", () => {
    expect(interpretarEvento({ event_type: "booking-requested", event_data: { slot: { occur_date: "não é data" } } })?.inicio).toBeNull();
  });
});

describe("idDoEvento", () => {
  it("usa reserva + tipo; sem reserva, o resumo do corpo", () => {
    const comReserva = interpretarEvento({ event_type: "booking-requested", event_data: { booking_number: "B-9" } })!;
    expect(idDoEvento(comReserva, "abc")).toBe("booking-requested:B-9");
    const sem = interpretarEvento({ event_type: "booking-requested", event_data: {} })!;
    expect(idDoEvento(sem, "abc")).toBe("booking-requested:abc");
  });
});

describe("quandoTexto", () => {
  it("formata em Brasília", () => {
    const q = quandoTexto("2026-11-21T00:00:00.000Z");
    expect(q.hora).toBe("21:00");
    expect(q.data).toContain("20/11");
  });
  it("sem horário avisa que está a confirmar", () => {
    expect(quandoTexto(null)).toEqual({ data: "data a confirmar", hora: "horário a confirmar" });
  });
});
