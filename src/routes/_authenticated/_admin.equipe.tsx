import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell, PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/useAuth";
import { BELTS, type AppRole } from "@/lib/checkmat";
import { cadastrarProfessorFn } from "@/services/equipe.functions";
import { listUsers, setUserRole } from "@/services/roles";

export const Route = createFileRoute("/_authenticated/_admin/equipe")({
  head: () => ({
    meta: [
      { title: "Equipe — Progressive BJJ" },
      { name: "description", content: "Professores e acessos da equipe." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: EquipePage,
});

const ROTULO: Record<string, string> = {
  admin_master: "Admin master",
  admin: "Administrador",
  teacher: "Professor",
  student: "Aluno",
};

/** Papéis que a administração pode dar ou tirar por aqui. `student` vem do cadastro do aluno. */
const PAPEIS_EDITAVEIS: AppRole[] = ["teacher", "admin", "admin_master"];

function EquipePage() {
  const { user, isAdminMaster } = useAuth();
  const qc = useQueryClient();
  const cadastrar = useServerFn(cadastrarProfessorFn);

  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [telefone, setTelefone] = useState("");
  const [faixa, setFaixa] = useState("");
  const [senha, setSenha] = useState<{ email: string; valor: string } | null>(null);

  const usuarios = useQuery({ queryKey: ["admin", "usuarios"], queryFn: listUsers });

  const novo = useMutation({
    mutationFn: () =>
      cadastrar({
        data: {
          fullName: nome,
          email,
          ...(telefone ? { phone: telefone } : {}),
          ...(faixa ? { belt: faixa as (typeof BELTS)[number]["value"] } : {}),
        },
      }),
    onSuccess: (r) => {
      toast.success(r.jaExistia ? "Professor vinculado a uma conta que já existia." : "Professor cadastrado.");
      setSenha(r.senhaTemporaria ? { email, valor: r.senhaTemporaria } : null);
      setNome("");
      setEmail("");
      setTelefone("");
      setFaixa("");
      void qc.invalidateQueries({ queryKey: ["admin", "usuarios"] });
      void qc.invalidateQueries({ queryKey: ["teachers"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const papel = useMutation({
    mutationFn: (v: { userId: string; role: AppRole; enable: boolean }) => setUserRole(v.userId, v.role, v.enable),
    onSuccess: () => {
      toast.success("Papel atualizado.");
      void qc.invalidateQueries({ queryKey: ["admin", "usuarios"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <AppShell>
      <PageHeader title="Equipe" description="Cadastre professores e controle quem tem acesso de administração." />

      <section className="mb-8 rounded-lg border border-border bg-card p-5">
        <h2 className="mb-1 font-display text-xl">Novo professor</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          O acesso é criado na hora, com uma senha provisória que o professor troca no primeiro login.
        </p>
        <form
          className="grid gap-3 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            novo.mutate();
          }}
        >
          <Input placeholder="Nome completo" value={nome} onChange={(e) => setNome(e.target.value)} required />
          <Input type="email" placeholder="E-mail" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <Input placeholder="Telefone (opcional)" value={telefone} onChange={(e) => setTelefone(e.target.value)} />
          <select
            aria-label="Faixa"
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            value={faixa}
            onChange={(e) => setFaixa(e.target.value)}
          >
            <option value="">Faixa (opcional)</option>
            {BELTS.map((b) => (
              <option key={b.value} value={b.value}>
                {b.label}
              </option>
            ))}
          </select>
          <div className="sm:col-span-2">
            <Button type="submit" disabled={novo.isPending}>
              {novo.isPending ? "Cadastrando…" : "Cadastrar professor"}
            </Button>
          </div>
        </form>

        {senha && (
          <div role="status" className="mt-4 rounded-md border border-warning/40 bg-warning/10 p-4 text-sm">
            <p className="font-semibold">Senha provisória de {senha.email}</p>
            <p className="mt-1 font-mono text-base" data-testid="senha-provisoria">{senha.valor}</p>
            <p className="mt-2 text-muted-foreground">
              Aparece só agora. Repasse ao professor; no primeiro acesso o sistema pede uma senha nova.
            </p>
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-3 font-display text-xl">Quem tem acesso</h2>
        {usuarios.isLoading ? (
          <Skeleton className="h-40 w-full" />
        ) : usuarios.error ? (
          <p className="text-sm text-destructive">Não foi possível carregar: {(usuarios.error as Error).message}</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-left">
                <tr>
                  <th className="p-3">Nome</th>
                  <th className="p-3">E-mail</th>
                  <th className="p-3">Papéis</th>
                </tr>
              </thead>
              <tbody>
                {(usuarios.data ?? []).map((u) => {
                  const roles = (u.roles ?? []) as AppRole[];
                  const eu = u.user_id === user?.id;
                  return (
                    <tr key={u.user_id} className="border-t border-border">
                      <td className="p-3 font-medium">{u.full_name || "—"}</td>
                      <td className="p-3 text-muted-foreground">{u.email || "—"}</td>
                      <td className="p-3">
                        <div className="flex flex-wrap gap-2">
                          {roles.includes("student") && (
                            <span className="rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">
                              {ROTULO["student"]}
                            </span>
                          )}
                          {PAPEIS_EDITAVEIS.filter((r) => r !== "admin_master" || isAdminMaster).map((r) => {
                            const tem = roles.includes(r);
                            return (
                              <button
                                key={r}
                                type="button"
                                disabled={eu || papel.isPending}
                                title={eu ? "Você não pode alterar o próprio papel." : tem ? "Tirar este papel" : "Dar este papel"}
                                onClick={() => papel.mutate({ userId: u.user_id, role: r, enable: !tem })}
                                className={
                                  "rounded-full border px-2 py-0.5 text-xs transition-colors disabled:opacity-50 " +
                                  (tem
                                    ? "border-accent bg-accent/15 text-foreground"
                                    : "border-dashed border-border text-muted-foreground hover:text-foreground")
                                }
                              >
                                {tem ? "✓ " : "+ "}
                                {ROTULO[r]}
                              </button>
                            );
                          })}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </AppShell>
  );
}
