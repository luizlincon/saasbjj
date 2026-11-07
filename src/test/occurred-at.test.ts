import { describe, expect, it } from "vitest";
import { z } from "zod";

// Formato que o serviço da VPS (Python isoformat com Z) envia em `occurredAt`.
const campo = z.string().datetime({ offset: true });

describe("occurredAt vindo da VPS", () => {
  it.each(["2026-11-02T19:00:00.123Z", "2026-11-02T19:00:00Z", "2026-11-02T16:00:00.123456-03:00", "2026-11-02T19:00:00.123456Z"])(
    "aceita %s",
    (v) => expect(campo.safeParse(v).success).toBe(true),
  );
});
