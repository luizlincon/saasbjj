import { supabase } from "@/integrations/supabase/client";

/**
 * Registra um evento de pagamento para auditoria e log detalhado.
 */
export const recordPaymentEvent = async (data: {
  event: string;
  id: string;
  payload: any;
  status?: "pending" | "processed" | "failed";
  errorMessage?: string;
}) => {
  const { error } = await supabase.from("payment_events").upsert({
    asaas_event_id: data.id,
    asaas_event: data.event,
    payload: data.payload,
    status: data.status || "pending",
    error_message: data.errorMessage ?? null,
    processed_at: data.status === "processed" || data.status === "failed" ? new Date().toISOString() : null,
  }, {
    onConflict: 'asaas_event_id'
  });
  
  return { error };
};
