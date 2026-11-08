import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { MessageCircle, PhoneOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { brtParts } from "@/lib/brt";
import { dateBR } from "@/lib/format";
import { diasEntre } from "@/lib/mensalidades";
import { renderTemplate, whatsappLink } from "@/lib/whatsapp";
import { logWhatsappSent } from "@/services/whatsapp.functions";

/**
 * Cobrança por WhatsApp com clique manual: monta a mensagem do modelo `cobranca_atraso`, abre a conversa e registra
 * no histórico (o mesmo da tela Inadimplência). O link da mensagem é o da fatura da própria cobrança, quando existe.
 */
export function BotaoCobrarWhatsapp({
  cobranca,
  aluno,
  plano,
}: {
  cobranca: { due_date: string; invoice_url?: string | null };
  aluno: { id: string; full_name: string; phone: string | null };
  plano?: string | null;
}) {
  const registrar = useServerFn(logWhatsappSent);
  const [enviando, setEnviando] = useState(false);
  const modelo = useQuery({
    queryKey: ["whatsapp-modelo", "cobranca_atraso"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("whatsapp_templates")
        .select("key, body")
        .eq("key", "cobranca_atraso")
        .eq("active", true)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  if (!aluno.phone) {
    return (
      <span className="flex items-center text-[11px] text-muted-foreground">
        <PhoneOff className="mr-1 h-3 w-3" /> Sem telefone
      </span>
    );
  }

  const cobrar = async () => {
    if (!modelo.data) {
      toast.error("Modelo de cobrança não encontrado (Configurações → Templates).");
      return;
    }
    const hoje = brtParts(new Date()).todayISO;
    const mensagem = renderTemplate(modelo.data.body, {
      nome: aluno.full_name.split(" ")[0] ?? aluno.full_name,
      plano: plano ?? "Mensalidade",
      data_vencimento: dateBR(cobranca.due_date),
      dias_atraso: String(Math.max(0, diasEntre(cobranca.due_date, hoje))),
      link_regularizacao: cobranca.invoice_url || `${window.location.origin}/regularizacao`,
    });
    const link = whatsappLink(aluno.phone, mensagem);
    if (!link) {
      toast.error("Telefone inválido.");
      return;
    }
    setEnviando(true);
    try {
      await registrar({
        data: { studentId: aluno.id, templateKey: "cobranca_atraso", message: mensagem, phone: aluno.phone ?? "" },
      });
      window.open(link, "_blank");
      toast.success("WhatsApp aberto e cobrança registrada.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao registrar a cobrança.");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Button size="sm" variant="outline" onClick={cobrar} disabled={enviando || modelo.isLoading}>
      <MessageCircle className="mr-1 h-3.5 w-3.5" /> Cobrar no WhatsApp
    </Button>
  );
}
