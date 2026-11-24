import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Pencil, Plus, Search } from "lucide-react";
import { AppShell, PageHeader, EmptyState } from "@/components/layout/AppShell";
import { StatusPill, type Tone } from "@/components/StatusPill";
import { DesistenciaDialog, type CotaParaDesistir } from "@/components/consorcio/DesistenciaDialog";
import { ParticipanteDialog, type ParticipanteEditavel } from "@/components/consorcio/ParticipanteDialog";
import { INATIVO, useGruposParaAdesao, useMembrosConsorcio, type MembroLinha } from "@/components/consorcio/dados";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { dateBR, maskCPF, maskPhone } from "@/lib/format";
import { NOME_MODULO } from "@/lib/consorcio/regras";

export const Route = createFileRoute("/_authenticated/_admin/consorcio/participantes")({
  head: () => ({
    meta: [
      { title: `Participantes — ${NOME_MODULO}` },
      { name: "description", content: "Participantes e cotas do clube do kimono." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ParticipantesPage,
});

const ROTULO: Record<string, string> = { ativo: "Ativo", quitado: "Quitado", desistente: "Desistente", cancelado: "Cancelado" };
const TOM: Record<string, Tone> = { ativo: "success", quitado: "gold", desistente: "muted", cancelado: "danger" };

function ParticipantesPage() {
  const { data: membros, isLoading } = useMembrosConsorcio();
  const { data: grupos } = useGruposParaAdesao(membros);
  const [busca, setBusca] = useState("");
  const [filtroGrupo, setFiltroGrupo] = useState("");
  const [mostrarInativos, setMostrarInativos] = useState(false);
  const [novo, setNovo] = useState(false);
  const [editando, setEditando] = useState<MembroLinha | null>(null);
  const [desistindo, setDesistindo] = useState<CotaParaDesistir | null>(null);

  const lista = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return (membros ?? []).filter((m) => {
      if (!mostrarInativos && INATIVO.includes(m.status)) return false;
      if (filtroGrupo && m.group_id !== filtroGrupo) return false;
      if (!q) return true;
      return (m.students?.full_name ?? "").toLowerCase().includes(q) || (m.guardians?.full_name ?? "").toLowerCase().includes(q);
    });
  }, [membros, busca, filtroGrupo, mostrarInativos]);

  const paraEditar: ParticipanteEditavel | null = editando
    ? { ...editando, studentName: editando.students?.full_name ?? "Aluno" }
    : null;

  return (
    <AppShell>
      <PageHeader
        title="Participantes"
        description="Alunos que já estão cadastrados no Progressive e entraram em um grupo. Nenhum cadastro novo é criado aqui."
        action={
          <Button onClick={() => setNovo(true)} disabled={!grupos?.length}>
            <Plus className="mr-2 h-4 w-4" /> Novo participante
          </Button>
        }
      />

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" placeholder="Buscar por aluno ou responsável" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        <select
          className="h-10 rounded-md border border-border bg-background px-3 text-base md:text-sm"
          value={filtroGrupo}
          onChange={(e) => setFiltroGrupo(e.target.value)}
        >
          <option value="">Todos os grupos</option>
          {grupos?.map((g) => (
            <option key={g.id} value={g.id}>
              {g.code} · {g.name}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={mostrarInativos} onChange={(e) => setMostrarInativos(e.target.checked)} />
          Mostrar desistentes e cancelados
        </label>
      </div>

      {isLoading ? (
        <Skeleton className="h-48" />
      ) : !grupos?.length ? (
        <EmptyState title="Crie um grupo primeiro" description="Os participantes entram dentro de um grupo. Vá em Grupos e crie o primeiro." />
      ) : !lista.length ? (
        <EmptyState
          title={membros?.length ? "Nada encontrado" : "Nenhum participante ainda"}
          description={membros?.length ? "Ajuste a busca ou os filtros." : "Adicione o primeiro aluno a um grupo."}
          action={
            !membros?.length ? (
              <Button onClick={() => setNovo(true)}>
                <Plus className="mr-2 h-4 w-4" /> Novo participante
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full min-w-[46rem] text-sm">
            <thead className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Cota</th>
                <th className="px-4 py-3">Aluno</th>
                <th className="px-4 py-3">Pagador</th>
                <th className="px-4 py-3">Grupo</th>
                <th className="px-4 py-3">Kimono</th>
                <th className="px-4 py-3">Adesão</th>
                <th className="px-4 py-3">Regulamento</th>
                <th className="px-4 py-3">Situação</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {lista.map((m) => {
                const pagador = m.guardians ?? m.students;
                return (
                  <tr key={m.id}>
                    <td className="num px-4 py-3 font-semibold">{m.quota_number}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{m.students?.full_name}</p>
                      {m.students?.phone && <p className="text-xs text-muted-foreground">{maskPhone(m.students.phone)}</p>}
                    </td>
                    <td className="px-4 py-3">
                      <p>{m.guardians ? m.guardians.full_name : "O próprio aluno"}</p>
                      {pagador?.cpf && <p className="text-xs text-muted-foreground">CPF {maskCPF(pagador.cpf)}</p>}
                    </td>
                    <td className="px-4 py-3">
                      <p className="num text-xs text-muted-foreground">{m.consortium_groups?.code}</p>
                      <p>{m.consortium_groups?.unit}</p>
                    </td>
                    <td className="px-4 py-3">
                      {[m.kimono_model, m.kimono_size, m.kimono_color].filter(Boolean).join(" · ") || "—"}
                    </td>
                    <td className="px-4 py-3">{dateBR(m.joined_at)}</td>
                    <td className="px-4 py-3 text-xs">{m.regulation_accepted_at ? `Aceito em ${dateBR(m.regulation_accepted_at.slice(0, 10))}` : "—"}</td>
                    <td className="px-4 py-3">
                      <StatusPill tone={TOM[m.status] ?? "muted"}>{ROTULO[m.status] ?? m.status}</StatusPill>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button variant="ghost" size="icon" aria-label="Editar participante" onClick={() => setEditando(m)}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                      {!INATIVO.includes(m.status) && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-destructive"
                          onClick={() =>
                            setDesistindo({
                              id: m.id,
                              quota_number: m.quota_number,
                              joined_at: m.joined_at,
                              group_id: m.group_id,
                              studentName: m.students?.full_name ?? "Aluno",
                            })
                          }
                        >
                          Desistência
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <DesistenciaDialog cota={desistindo} onFechar={() => setDesistindo(null)} />

      <ParticipanteDialog
        aberto={novo || !!editando}
        onFechar={() => {
          setNovo(false);
          setEditando(null);
        }}
        grupos={grupos ?? []}
        participante={paraEditar}
        grupoInicial={filtroGrupo || undefined}
      />
    </AppShell>
  );
}
