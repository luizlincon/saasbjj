import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { AppShell, EmptyState, PageHeader } from "@/components/layout/AppShell";
import { StatusPill, type Tone } from "@/components/StatusPill";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { normalizarTelefone } from "@/lib/whatsapp";

export const Route = createFileRoute("/_authenticated/_admin/oportunidades")({
  head: () => ({
    meta: [
      { title: "Oportunidades — Progressive BJJ" },
      { name: "description", content: "Leads: quem não finalizou a matrícula e quem agendou aula experimental." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: OportunidadesPage,
});

type Origem = "todos" | "cadastro_incompleto" | "aula_experimental";
type Status = "abertos" | "novo" | "contatado" | "convertido" | "descartado";

const ORIGENS: Array<{ id: Origem; rotulo: string }> = [
  { id: "todos", rotulo: "Todos" },
  { id: "cadastro_incompleto", rotulo: "Não finalizou o cadastro" },
  { id: "aula_experimental", rotulo: "Aula experimental" },
];
const STATUS: Array<{ id: Status; rotulo: string }> = [
  { id: "abertos", rotulo: "Em aberto" },
  { id: "convertido", rotulo: "Viraram aluno" },
  { id: "descartado", rotulo: "Descartados" },
];
const TOM: Record<string, Tone> = { novo: "warning", contatado: "muted", convertido: "success", descartado: "muted" };
const ROTULO: Record<string, string> = { novo: "Novo", contatado: "Contatado", convertido: "Virou aluno", descartado: "Descartado" };

function mensagemWhatsApp(origem: string, nome: string): string {
  const primeiro = nome.trim().split(/\s+/)[0] ?? "";
  return origem === "cadastro_incompleto"
    ? `Olá, ${primeiro}! Aqui é da Progressive Checkmat. Vi que você começou sua matrícula e não finalizou. Posso ajudar com alguma dúvida?`
    : `Olá, ${primeiro}! Aqui é da Progressive Checkmat. Como foi a aula experimental? Posso ajudar com a matrícula?`;
}

function OportunidadesPage() {
  const qc = useQueryClient();
  const [origem, setOrigem] = useState<Origem>("todos");
  const [status, setStatus] = useState<Status>("abertos");

  const { data, isLoading } = useQuery({
    queryKey: ["leads"],
    queryFn: async () => {
      const { data, error } = await supabase.from("leads").select("id, origem, nome, telefone, email, detalhe, status, created_at").order("created_at", { ascending: false }).limit(300);
      if (error) throw error;
      return data ?? [];
    },
  });

  const mudar = async (id: string, novo: "novo" | "contatado" | "descartado") => {
    const { error } = await supabase.from("leads").update({ status: novo }).eq("id", id);
    if (error) return void toast.error("Não consegui alterar.");
    void qc.invalidateQueries({ queryKey: ["leads"] });
  };

  const lista = (data ?? []).filter((l) => (origem === "todos" || l.origem === origem) && (status === "abertos" ? l.status === "novo" || l.status === "contatado" : l.status === status));
  const contagem = (o: Origem) => (data ?? []).filter((l) => (o === "todos" || l.origem === o) && (l.status === "novo" || l.status === "contatado")).length;

  return (
    <AppShell>
      <PageHeader title="Oportunidades" description="Quem deixou os dados e ainda não virou aluno: matrícula preenchida e não paga, e aula experimental agendada. Quem paga a matrícula sai da lista sozinho." />

      <div className="mb-3 flex flex-wrap gap-2" role="tablist" aria-label="Origem">
        {ORIGENS.map((o) => (
          <button key={o.id} role="tab" aria-selected={origem === o.id} onClick={() => setOrigem(o.id)} className={cn("min-h-[40px] rounded-full border px-4 text-sm transition-colors", origem === o.id ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted/60")}>
            {o.rotulo} <span className="opacity-70">({contagem(o.id)})</span>
          </button>
        ))}
      </div>
      <div className="mb-6 flex flex-wrap gap-2" role="tablist" aria-label="Situação">
        {STATUS.map((s) => (
          <button key={s.id} role="tab" aria-selected={status === s.id} onClick={() => setStatus(s.id)} className={cn("min-h-[36px] rounded-md px-3 text-sm transition-colors", status === s.id ? "bg-muted font-medium" : "text-muted-foreground hover:bg-muted/50")}>
            {s.rotulo}
          </button>
        ))}
      </div>

      {isLoading ? (
        <Skeleton className="h-40" />
      ) : lista.length === 0 ? (
        <EmptyState title="Nenhum lead aqui" {...(status === "abertos" ? { description: "Quando alguém preencher a matrícula e não pagar, ou agendar uma aula experimental, aparece aqui." } : {})} />
      ) : (
        <ul className="space-y-3">
          {lista.map((l) => {
            const tel = normalizarTelefone(l.telefone);
            return (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{l.nome}</span>
                    <StatusPill tone={TOM[l.status] ?? "muted"}>{ROTULO[l.status] ?? l.status}</StatusPill>
                    <span className="text-xs text-muted-foreground">{l.origem === "cadastro_incompleto" ? "Não finalizou o cadastro" : "Aula experimental"}</span>
                  </div>
                  {l.detalhe && <p className="mt-1 text-sm text-muted-foreground">{l.detalhe}</p>}
                  <p className="mt-1 text-xs text-muted-foreground">
                    {l.telefone ?? "sem telefone"}{l.email ? ` · ${l.email}` : ""} · {new Date(l.created_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {tel && l.status !== "convertido" && (
                    <Button asChild size="sm" variant="outline">
                      <a href={`https://wa.me/${tel}?text=${encodeURIComponent(mensagemWhatsApp(l.origem, l.nome))}`} target="_blank" rel="noreferrer" onClick={() => l.status === "novo" && void mudar(l.id, "contatado")}>
                        <MessageCircle className="mr-1.5 h-4 w-4" /> WhatsApp
                      </a>
                    </Button>
                  )}
                  {l.status === "novo" && <Button size="sm" variant="ghost" onClick={() => void mudar(l.id, "contatado")}>Marcar contatado</Button>}
                  {(l.status === "novo" || l.status === "contatado") && <Button size="sm" variant="ghost" onClick={() => void mudar(l.id, "descartado")}>Descartar</Button>}
                  {l.status === "descartado" && <Button size="sm" variant="ghost" onClick={() => void mudar(l.id, "novo")}>Reabrir</Button>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </AppShell>
  );
}
