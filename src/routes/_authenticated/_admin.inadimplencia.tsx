import { brtParts } from "@/lib/brt";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AppShell, PageHeader, EmptyState } from "@/components/layout/AppShell";
import { supabase } from "@/integrations/supabase/client";
import { dateBR, money, daysBetween } from "@/lib/format";
import { lateBreakdown } from "@/lib/billing";
import { renderTemplate, whatsappLink } from "@/lib/whatsapp";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { MessageCircle, PhoneOff, History } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { useServerFn } from "@tanstack/react-start";
import { logWhatsappSent } from "@/services/whatsapp.functions";
import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

/**
 * Modelos de WhatsApp que fazem sentido ao cobrar um aluno em atraso, na ordem de exibição. A tabela guarda todos os
 * modelos do sistema (experimental, Wellhub, graduação...): mostrar todos virava uma fila de 22 botões iguais.
 */
const MODELOS_DE_COBRANCA = ["cobranca_atraso", "inadimplencia", "bloqueio_acesso"];

function modelosDeCobranca<T extends { key: string }>(templates: readonly T[]): T[] {
  return MODELOS_DE_COBRANCA.map((k) => templates.find((t) => t.key === k)).filter((t): t is T => Boolean(t));
}

export const Route = createFileRoute("/_authenticated/_admin/inadimplencia")({
  head: () => ({
    meta: [
      { title: "Inadimplência — FlowFight Academy" },
      { name: "description", content: "Régua de cobrança e contato com alunos em atraso." },
      { property: "og:title", content: "Inadimplência — FlowFight Academy" },
      { property: "og:description", content: "Régua de cobrança e contato com alunos em atraso." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: InadimplenciaPage,
});

function InadimplenciaPage() {
  const { isAdmin, isAdminMaster } = useAuth();
  const isManager = isAdmin || isAdminMaster;
  const logWhatsappFn = useServerFn(logWhatsappSent);
  const [historyOpen, setHistoryOpen] = useState(false);

  // Mesma multa e juros que vão para o Asaas (Configurações), para o valor mostrado aqui bater com o do cliente.
  const regra = useQuery({
    queryKey: ["academy-atraso"],
    queryFn: async () => {
      const { data } = await supabase.from("academy_settings").select("multa_percent, juros_mensal_percent").maybeSingle();
      return data;
    },
  });
  const configAtraso = {
    lateFeePercent: Number(regra.data?.multa_percent ?? 2),
    dailyInterestPercent: Number(regra.data?.juros_mensal_percent ?? 1) / 30,
  };

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["inadimplencia"],
    queryFn: async () => {
      const today = brtParts(new Date()).todayISO;
      
      // Admin Master e Admin veem valores, professores não.
      // O Supabase RLS deve cuidar da visibilidade das colunas monetárias se configurado, 
      // mas aqui fazemos a lógica de UI baseada em isManager.
      const { data: charges, error } = await supabase
        .from("charges")
        .select(`
          id, 
          amount, 
          due_date, 
          status, 
          student_id,
          students(
            id, 
            full_name, 
            phone,
            enrollments(plans(name))
          )
        `)
        .in("status", ["pendente", "vencido"])
        .lt("due_date", today)
        .order("due_date");
      
      if (error) throw error;

      const { data: templates } = await supabase
        .from("whatsapp_templates")
        .select("key, name, body")
        .eq("active", true);

      return { 
        charges: (charges ?? []).sort((a, b) => daysBetween(b.due_date) - daysBetween(a.due_date)), 
        templates: templates ?? [] 
      };
    },
  });

  const handleCharge = async (charge: any, templateKey: string) => {
    const student = charge.students;
    if (!student?.phone) {
      toast.error("Telefone não cadastrado");
      return;
    }

    const template = data?.templates.find(t => t.key === templateKey);
    if (!template) {
      toast.error("Template não encontrado");
      return;
    }

    const days = daysBetween(charge.due_date);
    const planName = student.enrollments?.[0]?.plans?.name || "Não informado";
    
    // Variáveis seguras (sem valores monetários sensíveis na URL se possível)
    const vars = {
      nome: student.full_name.split(" ")[0],
      plano: planName,
      data_vencimento: dateBR(charge.due_date),
      dias_atraso: String(days),
      link_regularizacao: `${window.location.origin}/regularizacao`,
    };

    const message = renderTemplate(template.body, vars);
    const link = whatsappLink(student.phone, message);

    if (!link) {
      toast.error("Telefone inválido");
      return;
    }

    try {
      await logWhatsappFn({
        data: {
          studentId: student.id,
          templateKey,
          message,
          phone: student.phone,
        }
      });
      
      window.open(link, "_blank");
      toast.success("Cobrança registrada e WhatsApp aberto");
      refetch();
    } catch (err: any) {
      toast.error(err.message || "Erro ao registrar cobrança");
    }
  };

  return (
    <AppShell>
      <PageHeader
        title="Inadimplência"
        description="Gestão de cobrança e régua de atrasos."
        action={
          <div className="flex gap-2">
             <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
              <DialogTrigger asChild>
                <Button variant="outline" size="sm">
                  <History className="mr-2 h-4 w-4" /> Histórico
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>Histórico de Cobranças (WhatsApp)</DialogTitle>
                </DialogHeader>
                <WhatsappHistory />
              </DialogContent>
            </Dialog>
            {isAdminMaster && (
              <Button variant="outline" size="sm" asChild>
                <Link to="/configuracoes">Templates</Link>
              </Button>
            )}
          </div>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <div className="rounded-lg border border-border bg-card p-4">
          <p className="eyebrow text-muted-foreground">Total Inadimplentes</p>
          <p className="num text-3xl text-destructive">{data?.charges.length || 0}</p>
        </div>
      </div>

      {isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : data?.charges.length ? (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/50">
                <th className="px-5 py-3 font-semibold">Aluno / Plano</th>
                <th className="px-5 py-3 font-semibold">Vencimento</th>
                <th className="px-5 py-3 font-semibold">Atraso</th>
                {isManager && <th className="px-5 py-3 font-semibold">Valor Atualizado</th>}
                <th className="px-5 py-3 text-right font-semibold">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.charges.map((c) => {
                const days = daysBetween(c.due_date);
                const planName = c.students?.enrollments?.[0]?.plans?.name || "-";
                
                return (
                  <tr key={c.id} className="hover:bg-muted/30">
                    <td className="px-5 py-4">
                      <Link to="/alunos/$id" params={{ id: c.students?.id || "" }} className="font-medium hover:text-primary">
                        {c.students?.full_name}
                      </Link>
                      <p className="text-xs text-muted-foreground">{planName}</p>
                    </td>
                    <td className="px-5 py-4 text-muted-foreground">
                      {dateBR(c.due_date)}
                    </td>
                    <td className="px-5 py-4">
                      <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${days > 30 ? "bg-destructive/10 text-destructive" : "bg-warning/10 text-warning"}`}>
                        {days} dias
                      </span>
                    </td>
                    {isManager && (
                      <td className="px-5 py-4">
                        <p className="num text-sm">{money(lateBreakdown(Number(c.amount), c.due_date, configAtraso).total)}</p>
                        <p className="text-[10px] text-muted-foreground">orig. {money(c.amount)}</p>
                      </td>
                    )}
                    <td className="px-5 py-4 text-right">
                      {c.students?.phone ? (
                        <div className="flex justify-end gap-2">
                           {modelosDeCobranca(data.templates).map(t => (
                            <Button
                              key={t.key}
                              size="sm"
                              variant={t.key === 'cobranca_atraso' ? 'default' : 'outline'}
                              onClick={() => handleCharge(c, t.key)}
                              title={t.name}
                            >
                              <MessageCircle className="mr-1 h-3.5 w-3.5" />
                              {t.key === 'cobranca_atraso' ? "Cobrar" : t.name}
                            </Button>
                          ))}
                        </div>
                      ) : (
                        <span className="flex items-center justify-end text-[10px] text-muted-foreground">
                          <PhoneOff className="mr-1 h-3 w-3" /> Sem telefone
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState
          title="Ninguém em atraso"
          description="Todas as mensalidades do período estão regularizadas."
        />
      )}
    </AppShell>
  );
}

function WhatsappHistory() {
  const { data, isLoading } = useQuery({
    queryKey: ["whatsapp-logs"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("whatsapp_logs")
        .select(`
          sent_at,
          phone,
          template_key,
          message,
          students(full_name)
        `)
        .order("sent_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return data;
    },
  });

  if (isLoading) return <Skeleton className="h-40 w-full" />;

  return (
    <div className="mt-4 space-y-4">
      {data?.map((log, i) => (
        <div key={i} className="rounded border border-border p-3 text-xs">
          <div className="flex justify-between items-start mb-2">
            <div>
              <span className="font-bold">{log.students?.full_name}</span>
              <span className="text-muted-foreground ml-2">({log.phone})</span>
            </div>
            <span className="text-muted-foreground">{new Date(log.sent_at).toLocaleString('pt-BR')}</span>
          </div>
          <p className="text-muted-foreground italic mb-2">"{log.message}"</p>
          <div className="text-[10px] flex justify-between">
             <span>Template: <code className="bg-muted px-1">{log.template_key}</code></span>
             <span>Registrado no sistema</span>
          </div>
        </div>
      ))}
      {!data?.length && <p className="text-center py-8 text-muted-foreground">Nenhum log registrado.</p>}
    </div>
  );
}
