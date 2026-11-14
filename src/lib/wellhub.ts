/**
 * Wellhub (ex-Gympass): regras puras, sem rede nem banco.
 *
 * Os avisos (webhooks) do Wellhub trazem `event_type` e `event_data` e vêm assinados: o cabeçalho `X-Gympass-Signature` é o
 * HMAC-SHA1, em hexadecimal, do corpo EXATO da requisição, com o segredo combinado no cadastro do aviso. O formato de `event_data`
 * não é público por inteiro, então a leitura abaixo é tolerante: procura cada campo nos lugares conhecidos e, o que não achar,
 * fica `null` (o evento é guardado inteiro em `payload` para ser conferido depois).
 */

export type TipoEventoWellhub = "agendamento" | "cancelamento" | "checkin" | "outro";

export interface EventoWellhub {
  /** Nome original do evento (`booking-requested`, ...). */
  tipoOriginal: string;
  tipo: TipoEventoWellhub;
  bookingNumber: string | null;
  usuario: string | null;
  usuarioNome: string | null;
  wellhubClassId: string | null;
  wellhubSlotId: string | null;
  /** ISO 8601 do início da aula, quando o aviso informa. */
  inicio: string | null;
}

type Obj = Record<string, unknown>;

const ehObjeto = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** Texto ou número viram texto; o resto é ausência. */
const texto = (v: unknown): string | null => {
  if (typeof v === "string") return v.trim() ? v.trim().slice(0, 200) : null;
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return null;
};

const primeiro = (...valores: unknown[]): string | null => {
  for (const v of valores) {
    const t = texto(v);
    if (t) return t;
  }
  return null;
};

const dataValida = (v: unknown): string | null => {
  const t = texto(v);
  if (!t) return null;
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

export function classificarEvento(tipo: string): TipoEventoWellhub {
  const t = tipo.toLowerCase().replace(/[._\s]/g, "-");
  if (t === "booking-requested") return "agendamento";
  if (t === "booking-canceled" || t === "booking-cancelled" || t === "booking-late-canceled" || t === "booking-late-cancelled" || t === "booking-cancelation" || t === "booking-latecancelation") return "cancelamento";
  if (t === "checkin" || t === "checkin-booking-occurred") return "checkin";
  return "outro";
}

/** Lê o corpo de um aviso. `null` se não for um evento do Wellhub (sem nome de evento). */
export function interpretarEvento(corpo: unknown): EventoWellhub | null {
  if (!ehObjeto(corpo)) return null;
  const tipoOriginal = primeiro(corpo["event_type"], corpo["eventType"], corpo["type"], corpo["event"]);
  if (!tipoOriginal) return null;
  const dados = ehObjeto(corpo["event_data"]) ? corpo["event_data"] : ehObjeto(corpo["data"]) ? corpo["data"] : {};
  const usuario = ehObjeto(dados["user"]) ? dados["user"] : {};
  const slot = ehObjeto(dados["slot"]) ? dados["slot"] : dados;
  const reserva = ehObjeto(dados["booking"]) ? dados["booking"] : {};
  const aula = ehObjeto(slot["class"]) ? slot["class"] : {};

  return {
    tipoOriginal,
    tipo: classificarEvento(tipoOriginal),
    bookingNumber: primeiro(reserva["booking_number"], dados["booking_number"], slot["booking_number"], reserva["number"]),
    usuario: primeiro(usuario["unique_token"], usuario["id"], dados["user_id"], dados["unique_token"]),
    usuarioNome: primeiro(usuario["name"], usuario["full_name"], [usuario["first_name"], usuario["last_name"]].filter(Boolean).join(" ")),
    wellhubClassId: primeiro(slot["class_id"], dados["class_id"], aula["id"]),
    wellhubSlotId: primeiro(slot["id"], slot["slot_id"], dados["slot_id"]),
    inicio: dataValida(slot["occur_date"] ?? slot["starts_at"] ?? slot["start_time"] ?? slot["begin"] ?? dados["occur_date"] ?? dados["start_time"]),
  };
}

/**
 * Identificador estável do evento, para o Wellhub poder reenviar sem duplicar. Prefere número da reserva + tipo; sem ele, o
 * `fallback` (um resumo do corpo) garante que o mesmo corpo caia sempre no mesmo identificador.
 */
export function idDoEvento(e: EventoWellhub, fallback: string): string {
  return e.bookingNumber ? `${e.tipoOriginal}:${e.bookingNumber}` : `${e.tipoOriginal}:${fallback}`;
}

/** Dia e hora da aula em Brasília, para o texto do aviso. Sem horário informado, avisa que está a confirmar. */
export function quandoTexto(inicioISO: string | null): { data: string; hora: string } {
  if (!inicioISO) return { data: "data a confirmar", hora: "horário a confirmar" };
  const d = new Date(inicioISO);
  const fmt = (opcoes: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", ...opcoes }).format(d);
  return { data: fmt({ weekday: "short", day: "2-digit", month: "2-digit" }).replace(/[.,]/g, ""), hora: fmt({ hour: "2-digit", minute: "2-digit" }) };
}
