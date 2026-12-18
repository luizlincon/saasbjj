import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { RotateCw } from "lucide-react";
import { toast } from "sonner";
import { AppShell, EmptyState, PageHeader } from "@/components/layout/AppShell";
import { StatusPill, type Tone } from "@/components/StatusPill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";
import { podeReenviar, rotuloStatus, rotuloTipo, type TomAviso } from "@/lib/avisos/rotulos";
import type { StatusAviso, TipoAviso } from "@/lib/avisos/tipos";
import { estadoDosProvedores } from "@/services/avisos/avisos.functions";
import { TesteDeEnvio } from "@/components/avisos/TesteDeEnvio";
import { ChavesDeAvisos } from "@/components/avisos/ChavesDeAvisos";

export const Route = createFileRoute("/_authenticated/_admin/avisos")({
  head: () => ({
    meta: [
      { title: "Avisos — FlowFight Academy" },
      { name: "description", content: "Avisos de cobrança enviados por WhatsApp e e-mail." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AvisosPage,
});

const POR_PAGINA = 25;
const TODOS = "todos";
const STATUS: StatusAviso[] = [
  "pendente",
  "enviando",
  "enviada",
  "falhou",
  "cancelada",
  "expirada",
  "sem_destino",
  "lida",
];
const TOM_PILL: Record<TomAviso, Tone> = {
  ok: "success",
  aviso: "warning",
  erro: "danger",
  neutro: "muted",
};
const PROVEDOR: Record<string, string> = {
  desligado: "desligado",
  evolution: "Evolution API",
  meta: "WhatsApp oficial (Meta)",
  resend: "Resend",
  mal_configurado: "mal configurado",
};

interface LinhaAviso {
  id: string;
  tipo: TipoAviso;
  canal: string;
  status: StatusAviso;
  destino: string | null;
  erro: string | null;
  tentativas: number;
  created_at: string;
  students: { full_name: string } | null;
}

function AvisosPage() {
  const [status, setStatus] = useState<string>(TODOS);
  const [aluno, setAluno] = useState("");
  const [pagina, setPagina] = useState(0);
  const provedoresFn = useServerFn(estadoDosProvedores);

  const provedores = useQuery({ queryKey: ["avisos-provedores"], queryFn: () => provedoresFn() });

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["avisos", status, aluno, pagina],
    queryFn: async () => {
      // `!inner` só quando há busca por aluno: sem ela, aviso sem aluno também aparece.
      const relacao = aluno ? "students!inner(full_name)" : "students(full_name)";
      let consulta = supabase
        .from("notificacoes")
        .select(`id, tipo, canal, status, destino, erro, tentativas, created_at, ${relacao}`, {
          count: "exact",
        })
        .order("created_at", { ascending: false })
        .range(pagina * POR_PAGINA, pagina * POR_PAGINA + POR_PAGINA - 1);
      if (status !== TODOS) consulta = consulta.eq("status", status);
      if (aluno) consulta = consulta.ilike("students.full_name", `%${aluno}%`);
      const { data: linhas, error, count } = await consulta;
      if (error) throw error;
      return { linhas: (linhas ?? []) as unknown as LinhaAviso[], total: count ?? 0 };
    },
  });

  async function reenviar(id: string) {
    const agora = Date.now();
    const { error } = await supabase
      .from("notificacoes")
      .update({
        status: "pendente",
        tentativas: 0,
        erro: null,
        enviar_apos: new Date(agora).toISOString(),
        expira_em: new Date(agora + 24 * 3_600_000).toISOString(),
      })
      .eq("id", id);
    if (error) {
      toast.error("Não foi possível reenviar.");
      return;
    }
    toast.success("Na fila para reenvio (sai no próximo ciclo de 15 min, entre 8h e 20h).");
    void refetch();
  }

  const totalPaginas = Math.max(1, Math.ceil((data?.total ?? 0) / POR_PAGINA));

  return (
    <AppShell>
      <PageHeader
        title="Avisos"
        description="Cobranças enviadas por WhatsApp e e-mail e avisos aos professores."
      />

      <div className="mb-6 flex flex-wrap gap-x-6 gap-y-2 rounded-lg border border-border bg-card px-4 py-3 text-sm">
        <span>
          WhatsApp: <strong>{provedores.data ? PROVEDOR[provedores.data.whatsapp] : "…"}</strong>
        </span>
        <span>
          E-mail: <strong>{provedores.data ? PROVEDOR[provedores.data.email] : "…"}</strong>
        </span>
        {provedores.data &&
          (provedores.data.whatsapp === "desligado" || provedores.data.email === "desligado") && (
            <span className="text-muted-foreground">
              Com o provedor desligado nada é enviado; os avisos esperam na fila e expiram.
            </span>
          )}
      </div>

      <ChavesDeAvisos />

      <TesteDeEnvio />

      <div className="mb-4 flex flex-wrap gap-3">
        <select
          aria-label="Filtrar por status"
          className="h-10 rounded-md border border-border bg-background px-3 text-base md:text-sm"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPagina(0);
          }}
        >
          <option value={TODOS}>Todos os status</option>
          {STATUS.map((s) => (
            <option key={s} value={s}>
              {rotuloStatus(s).texto}
            </option>
          ))}
        </select>
        <Input
          aria-label="Buscar aluno"
          className="max-w-xs"
          placeholder="Buscar aluno"
          value={aluno}
          onChange={(e) => {
            setAluno(e.target.value);
            setPagina(0);
          }}
        />
      </div>

      {isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : data?.linhas.length ? (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-card text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Quando</th>
                <th className="px-4 py-3">Aluno</th>
                <th className="px-4 py-3">Aviso</th>
                <th className="px-4 py-3">Canal</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Erro</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.linhas.map((l) => {
                const rotulo = rotuloStatus(l.status);
                return (
                  <tr key={l.id}>
                    <td className="whitespace-nowrap px-4 py-3">
                      {new Date(l.created_at).toLocaleString("pt-BR", {
                        dateStyle: "short",
                        timeStyle: "short",
                      })}
                    </td>
                    <td className="px-4 py-3">{l.students?.full_name ?? "—"}</td>
                    <td className="px-4 py-3">{rotuloTipo(l.tipo)}</td>
                    <td className="px-4 py-3">{l.canal}</td>
                    <td className="px-4 py-3">
                      <StatusPill tone={TOM_PILL[rotulo.tom]}>{rotulo.texto}</StatusPill>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{l.erro ?? ""}</td>
                    <td className="px-4 py-3 text-right">
                      {podeReenviar(l) && (
                        <Button size="sm" variant="outline" onClick={() => void reenviar(l.id)}>
                          <RotateCw className="mr-1.5 h-3.5 w-3.5" /> Reenviar
                        </Button>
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
          title="Nenhum aviso por aqui"
          description="Os avisos aparecem quando a régua de cobrança gera mensagens ou quando um aluno em atraso chega na turma."
        />
      )}

      <div className="mt-4 flex items-center justify-between text-sm text-muted-foreground">
        <span>
          Página {pagina + 1} de {totalPaginas} · {data?.total ?? 0} avisos
        </span>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={pagina === 0}
            onClick={() => setPagina((p) => p - 1)}
          >
            Anterior
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={pagina + 1 >= totalPaginas}
            onClick={() => setPagina((p) => p + 1)}
          >
            Próxima
          </Button>
        </div>
      </div>
    </AppShell>
  );
}
