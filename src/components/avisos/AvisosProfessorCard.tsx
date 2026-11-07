import { useQuery } from "@tanstack/react-query";
import { BellRing } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

/**
 * Avisos de painel (aluno com pendência chegou na turma). A RLS já limita o que cada um vê: o professor, só os
 * dele; a administração, todos. `somenteSemProfessor` faz o painel da administração mostrar apenas os que não
 * têm professor responsável. Sem avisos, não ocupa espaço na tela.
 */
export function AvisosProfessorCard({
  somenteSemProfessor = false,
}: {
  somenteSemProfessor?: boolean;
}) {
  const { data, refetch } = useQuery({
    queryKey: ["avisos-painel", somenteSemProfessor],
    refetchInterval: 60_000,
    queryFn: async () => {
      const desde = new Date(Date.now() - 24 * 3_600_000).toISOString();
      let consulta = supabase
        .from("notificacoes")
        .select("id, texto, created_at")
        .eq("canal", "painel")
        .eq("status", "pendente")
        .gte("created_at", desde)
        .order("created_at", { ascending: false });
      if (somenteSemProfessor) consulta = consulta.is("teacher_id", null);
      const { data: linhas, error } = await consulta;
      if (error) throw error;
      return linhas;
    },
  });

  async function marcarLido(id: string) {
    const { error } = await supabase.rpc("marcar_aviso_lido", { _id: id });
    if (error) {
      toast.error("Não foi possível marcar como lido.");
      return;
    }
    void refetch();
  }

  if (!data?.length) return null;

  return (
    <section className="mb-8 rounded-lg border border-warning/30 bg-warning/5 p-5">
      <div className="mb-3 flex items-center gap-2">
        <BellRing className="h-4 w-4 text-warning" />
        <h2 className="font-display text-lg">Avisos de hoje</h2>
      </div>
      <ul className="space-y-3">
        {data.map((aviso) => (
          <li key={aviso.id} className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm text-foreground">{aviso.texto}</p>
              <p className="text-xs text-muted-foreground">
                {new Date(aviso.created_at).toLocaleTimeString("pt-BR", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </p>
            </div>
            <Button size="sm" variant="outline" onClick={() => void marcarLido(aviso.id)}>
              ok
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
