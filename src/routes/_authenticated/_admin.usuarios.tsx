import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { 
  Users, 
  UserPlus, 
  AlertTriangle, 
  CheckCircle2, 
  Search,
  History,
  Info,
  UserCheck,
  ChevronRight,
  Database
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { resolveIdentity } from "@/services/identity-resolution.functions";

export const Route = createFileRoute("/_authenticated/_admin/usuarios")({
  component: ReconciliacaoIdentidades,
});

function ReconciliacaoIdentidades() {
  const [searchTerm, setSearchTerm] = useState("");
  const queryClient = useQueryClient();
  const resolveMutationFn = useServerFn(resolveIdentity);

  // 1. Buscar estudantes sem people_id ou com possíveis duplicidades
  const { data: students, isLoading } = useQuery({
    queryKey: ["admin", "pending-identities"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("students")
        .select(`
          *,
          guardian_students(
            guardian:guardians(*)
          )
        `)
        .is("people_id", null);
      
      if (error) throw error;
      return data;
    },
  });

  // 2. Buscar People candidatos (Heitor Base, etc)
  const { data: peopleCandidates } = useQuery({
    queryKey: ["admin", "people-candidates"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("people")
        .select("*")
        .is("user_id", null); // Identidades sem vínculo de usuário
      
      if (error) throw error;
      return data;
    },
  });

  const resolveMutation = useMutation({
    mutationFn: resolveMutationFn,
    onSuccess: () => {
      toast.success("Identidade resolvida com sucesso.");
      queryClient.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (error: any) => {
      toast.error(error.message || "Erro ao resolver identidade.");
    }
  });

  const handleResolve = (studentId: string, decision: "same_person" | "different_person", targetPeopleId?: string) => {
    resolveMutation.mutate({
      data: {
        studentId,
        decision,
        targetPeopleId,
      }
    });
  };

  return (
    <div className="min-h-screen bg-background text-foreground font-sans">
      <nav className="fixed top-0 z-50 w-full border-b border-border/10 bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 h-20">
          <Logo variant="light" />
          <div className="flex items-center gap-4">
            <Link to="/painel" className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors">Painel</Link>
            <Link to="/auditoria" className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors">Auditoria</Link>
          </div>
        </div>
      </nav>

      <main className="mx-auto max-w-7xl px-6 pt-32 pb-20">
        <div className="mb-12">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2 bg-accent/10 rounded-lg">
              <Users className="h-6 w-6 text-accent" />
            </div>
            <span className="eyebrow text-accent">ADMIN MASTER — FASE 4.8</span>
          </div>
          <h1 className="font-display text-4xl mb-4">Reconciliação de Identidades</h1>
          <p className="text-muted-foreground max-w-2xl leading-relaxed">
            Resolução de registros Kids legados sem vínculo de identidade central. 
            <strong> Decisões administrativas são registradas em trilha de auditoria.</strong>
          </p>
        </div>

        <div className="grid gap-8">
          {isLoading ? (
            <div className="py-20 text-center animate-pulse">
              <Database className="h-10 w-10 text-muted/20 mx-auto mb-4" />
              <p className="text-muted-foreground">Carregando registros pendentes...</p>
            </div>
          ) : students?.length === 0 ? (
            <div className="py-20 text-center border-2 border-dashed border-border rounded-xl">
              <CheckCircle2 className="h-12 w-12 text-success mx-auto mb-4" />
              <h3 className="text-xl font-bold mb-2">Tudo em ordem</h3>
              <p className="text-muted-foreground">Nenhum registro pendente de reconciliação encontrado.</p>
            </div>
          ) : (
            students?.map((student) => {
              const guardian = student.guardian_students?.[0]?.guardian;
              const isHeitor = student.full_name.includes("Heitor");
              
              return (
                <div key={student.id} className={`group relative overflow-hidden rounded-xl border border-border bg-surface p-8 transition-all hover:border-accent/30 ${isHeitor ? 'ring-1 ring-warning/30' : ''}`}>
                  {isHeitor && (
                    <div className="absolute top-0 right-0 bg-warning text-warning-foreground px-4 py-1 text-[10px] font-bold uppercase tracking-widest">
                      Caso Crítico (Legacy)
                    </div>
                  )}

                  <div className="grid lg:grid-cols-2 gap-12">
                    {/* Dados Atuais */}
                    <div>
                      <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-widest mb-6 flex items-center gap-2">
                        <Info className="h-3 w-3" /> Registro Estudante (Papel)
                      </h3>
                      
                      <div className="space-y-6">
                        <div>
                          <p className="text-2xl font-bold mb-1">{student.full_name}</p>
                          <div className="flex flex-wrap gap-4 text-sm text-muted-foreground">
                            <span>Nasc: {student.birth_date ? new Date(student.birth_date).toLocaleDateString('pt-BR') : '—'}</span>
                            <span>Status: <span className="text-foreground font-medium uppercase text-[10px]">{student.status}</span></span>
                            <span>ID: <code className="bg-muted px-1 rounded text-[10px]">{student.id.slice(0,8)}...</code></span>
                          </div>
                        </div>

                        <div className="p-4 rounded-lg bg-background/50 border border-border/50">
                          <p className="text-xs font-bold text-muted-foreground uppercase tracking-widest mb-2">Responsável Vinculado</p>
                          {guardian ? (
                            <div className="flex items-center gap-3">
                              <div className="h-8 w-8 rounded-full bg-accent/10 flex items-center justify-center text-accent font-bold text-xs">
                                {guardian.full_name.slice(0,2).toUpperCase()}
                              </div>
                              <div>
                                <p className="text-sm font-medium">{guardian.full_name}</p>
                                <p className="text-[10px] text-muted-foreground">CPF: {guardian.cpf || '—'}</p>
                              </div>
                            </div>
                          ) : (
                            <p className="text-sm text-destructive italic">Órfão / Sem responsável</p>
                          )}
                        </div>

                        <div className="grid grid-cols-3 gap-4 text-center py-4 border-y border-border/10">
                          <div>
                            <p className="text-[10px] font-bold text-muted-foreground uppercase mb-1">Matrículas</p>
                            <p className="text-lg font-mono">0</p>
                          </div>
                          <div>
                            <p className="text-[10px] font-bold text-muted-foreground uppercase mb-1">Cobranças</p>
                            <p className="text-lg font-mono">0</p>
                          </div>
                          <div>
                            <p className="text-[10px] font-bold text-muted-foreground uppercase mb-1">Presenças</p>
                            <p className="text-lg font-mono">0</p>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Ações de Resolução */}
                    <div className="flex flex-col justify-center border-t lg:border-t-0 lg:border-l border-border/10 lg:pl-12 pt-8 lg:pt-0">
                      <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-widest mb-6 flex items-center gap-2">
                        <AlertTriangle className="h-3 w-3 text-warning" /> Decisão Administrativa
                      </h3>

                      <div className="space-y-4">
                        {isHeitor && (
                          <div className="p-4 rounded-lg bg-warning/5 border border-warning/20 mb-4">
                            <p className="text-xs text-warning leading-relaxed">
                              <strong>Atenção:</strong> Existem dois registros históricos idênticos. 
                              Vincular ao "Heitor Base" irá consumir a disponibilidade desta identidade central.
                            </p>
                          </div>
                        )}

                        <div className="grid gap-3">
                          <p className="text-sm font-medium text-muted-foreground mb-1">Opções Disponíveis:</p>
                          
                          {peopleCandidates?.filter(p => p.full_name === student.full_name).map(p => (
                            <Button 
                              key={p.id}
                              variant="outline" 
                              className="h-auto py-4 px-6 flex flex-col items-start gap-1 text-left hover:border-success/50 hover:bg-success/5"
                              onClick={() => handleResolve(student.id, "same_person", p.id)}
                              disabled={resolveMutation.isPending}
                            >
                              <div className="flex w-full items-center justify-between">
                                <span className="font-bold flex items-center gap-2">
                                  <UserCheck className="h-4 w-4 text-success" /> É a mesma criança
                                </span>
                                <ChevronRight className="h-4 w-4 text-muted/30" />
                              </div>
                              <span className="text-[10px] text-muted-foreground">Vincular à Identidade Central: {p.id.slice(0,8)}...</span>
                            </Button>
                          ))}

                          <Button 
                            variant="outline" 
                            className="h-auto py-4 px-6 flex flex-col items-start gap-1 text-left hover:border-accent/50 hover:bg-accent/5"
                            onClick={() => handleResolve(student.id, "different_person")}
                            disabled={resolveMutation.isPending}
                          >
                            <div className="flex w-full items-center justify-between">
                              <span className="font-bold flex items-center gap-2">
                                <UserPlus className="h-4 w-4 text-accent" /> É outra criança
                              </span>
                              <ChevronRight className="h-4 w-4 text-muted/30" />
                            </div>
                            <span className="text-[10px] text-muted-foreground">Criar uma nova Identidade Central (Gêmeo/Homônimo)</span>
                          </Button>

                          <Button 
                            variant="ghost" 
                            className="text-muted-foreground text-xs hover:text-foreground mt-2"
                            onClick={() => toast.info("Registro mantido como pendente.")}
                          >
                            <History className="h-3 w-3 mr-2" /> Manter para análise posterior
                          </Button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Audit Log Hint */}
        <div className="mt-20 p-8 rounded-xl bg-surface border border-border flex flex-col md:flex-row items-center justify-between gap-8">
          <div className="max-w-xl">
            <h4 className="text-xl font-bold mb-2">Trilha de Auditoria Ativa</h4>
            <p className="text-sm text-muted-foreground">
              Toda vinculação ou criação de identidade é registrada na tabela <code>identity_resolution_logs</code>, 
              garantindo que ações administrativas sejam rastreáveis e justificadas para conformidade LGPD.
            </p>
          </div>
          <Button variant="outline" asChild>
            <Link to="/auditoria">VER LOGS DE AUDITORIA</Link>
          </Button>
        </div>
      </main>

      <footer className="py-10 border-t border-border/10 px-6">
        <div className="mx-auto max-w-7xl flex justify-between items-center opacity-50">
          <Logo variant="light" />
          <p className="text-[10px] uppercase tracking-widest font-bold">Resolução Administrativa v1.0</p>
        </div>
      </footer>
    </div>
  );
}
