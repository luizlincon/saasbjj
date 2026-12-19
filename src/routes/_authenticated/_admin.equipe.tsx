import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { AppShell, PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { BELTS, type AppRole } from "@/lib/checkmat";
import { filtrarColaboradores, PERMISSOES, SOBRE_PERMISSAO, type FiltroColaborador, type Permissao } from "@/lib/permissoes";
import { cadastrarProfessorFn } from "@/services/equipe.functions";
import { listUsers, setUserRole } from "@/services/roles";

export const Route = createFileRoute("/_authenticated/_admin/equipe")({
  head: () => ({
    meta: [
      { title: "Colaboradores — FlowFight Academy" },
      { name: "description", content: "Professores, administração e o que cada um pode fazer no sistema." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ColaboradoresPage,
});

const ROTULO: Record<string, string> = {
  admin_master: "Admin master",
  admin: "Administrador",
  teacher: "Professor",
  student: "Aluno",
};

const ROTULO_FILTRO: Record<FiltroColaborador, string> = { professores: "Professores", administracao: "Administração", todos: "Todos" };

/** Papéis que se dão ou tiram por aqui. Administração só o Admin master mexe (o banco também recusa). */
const PAPEIS_EDITAVEIS: AppRole[] = ["teacher", "admin", "admin_master"];

// A tabela de permissões ainda não está nos tipos gerados do Supabase.
const tabelaPermissoes = () => (supabase as unknown as { from: (t: string) => any }).from("colaborador_permissoes");

function ColaboradoresPage() {
  const { user, isAdminMaster } = useAuth();
  const qc = useQueryClient();
  const cadastrar = useServerFn(cadastrarProfessorFn);

  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [telefone, setTelefone] = useState("");
  const [faixa, setFaixa] = useState("");
  const [senha, setSenha] = useState<{ email: string; valor: string } | null>(null);
  const [filtro, setFiltro] = useState<FiltroColaborador>("professores");
  const [busca, setBusca] = useState("");

  const usuarios = useQuery({ queryKey: ["admin", "usuarios"], queryFn: listUsers });
  const pessoas = (usuarios.data ?? []).map((u) => ({ ...u, roles: (u.roles ?? []) as string[] }));
  const lista = filtrarColaboradores(pessoas, filtro, busca);
  const contagem: Record<FiltroColaborador, number> = {
    professores: filtrarColaboradores(pessoas, "professores", "").length,
    administracao: filtrarColaboradores(pessoas, "administracao", "").length,
    todos: filtrarColaboradores(pessoas, "todos", "").length,
  };

  // Permissões de todos os colaboradores (a regra do banco só deixa a administração ler todas).
  const perms = useQuery({
    queryKey: ["admin", "colaborador-permissoes"],
    queryFn: async () => {
      const { data, error } = await tabelaPermissoes().select("user_id, permissao");
      if (error) throw error;
      return (data ?? []) as Array<{ user_id: string; permissao: string }>;
    },
  });
  const permissoesPor = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const r of perms.data ?? []) m.set(r.user_id, (m.get(r.user_id) ?? new Set<string>()).add(r.permissao));
    return m;
  }, [perms.data]);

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
      void qc.invalidateQueries({ queryKey: ["admin", "colaborador-permissoes"] });
      void qc.invalidateQueries({ queryKey: ["teachers"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const papel = useMutation({
    mutationFn: (v: { userId: string; role: AppRole; enable: boolean }) => setUserRole(v.userId, v.role, v.enable),
    onSuccess: () => {
      toast.success("Papel atualizado.");
      void qc.invalidateQueries({ queryKey: ["admin", "usuarios"] });
      void qc.invalidateQueries({ queryKey: ["admin", "colaborador-permissoes"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const permissao = useMutation({
    mutationFn: async (v: { userId: string; permissao: Permissao; ligar: boolean }) => {
      const { error } = v.ligar
        ? await tabelaPermissoes().insert({ user_id: v.userId, permissao: v.permissao })
        : await tabelaPermissoes().delete().eq("user_id", v.userId).eq("permissao", v.permissao);
      if (error) throw error;
    },
    onSuccess: (_r, v) => {
      toast.success(`${SOBRE_PERMISSAO[v.permissao].rotulo}: ${v.ligar ? "liberado" : "retirado"}.`);
      void qc.invalidateQueries({ queryKey: ["admin", "colaborador-permissoes"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <AppShell>
      <PageHeader title="Colaboradores" description="Cadastre professores e escolha o que cada colaborador pode ver e fazer no sistema." />

      <section className="mb-8 rounded-lg border border-border bg-card p-5">
        <h2 className="mb-1 font-display text-xl">Novo professor</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          O acesso é criado na hora, com uma senha provisória que o professor troca no primeiro login. Ele já começa podendo ver
          alunos, fazer chamada, usar o terminal facial e graduar; o cadastro facial você libera abaixo.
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
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-xl">Colaboradores</h2>
          <Input className="max-w-xs" placeholder="Buscar por nome ou e-mail" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar colaborador" />
        </div>
        <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filtrar colaboradores">
          {(Object.keys(ROTULO_FILTRO) as FiltroColaborador[]).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filtro === f}
              onClick={() => setFiltro(f)}
              className={
                "rounded-full border px-3 py-1 text-sm " +
                (filtro === f ? "border-foreground bg-foreground text-background" : "border-border text-muted-foreground hover:text-foreground")
              }
            >
              {ROTULO_FILTRO[f]} ({contagem[f]})
            </button>
          ))}
        </div>

        {perms.isError && (
          <p role="alert" className="mb-3 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            Não consegui ler as permissões dos colaboradores ({(perms.error as { message?: string } | null)?.message || "erro desconhecido"}). Se a migration de permissões
            (20261125110000) ainda não foi aplicada no banco, aplique-a para liberar esta tela.
          </p>
        )}
        {usuarios.isLoading ? (
          <Skeleton className="h-40 w-full" />
        ) : usuarios.error ? (
          <p className="text-sm text-destructive">Não foi possível carregar: {(usuarios.error as Error).message}</p>
        ) : lista.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Ninguém neste filtro.</p>
        ) : (
          <ul className="grid gap-3">
            {lista.map((u) => {
              const roles = u.roles as AppRole[];
              const eu = u.user_id === user?.id;
              const adm = roles.includes("admin") || roles.includes("admin_master");
              const prof = roles.includes("teacher");
              const ligadas = permissoesPor.get(u.user_id) ?? new Set<string>();
              return (
                <li key={u.user_id} className="rounded-lg border border-border bg-card p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium">
                        {u.full_name || "—"}
                        {eu ? " (você)" : ""}
                      </p>
                      <p className="text-sm text-muted-foreground">{u.email || "—"}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {PAPEIS_EDITAVEIS.filter((r) => r === "teacher" || isAdminMaster).map((r) => {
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
                              (tem ? "border-accent bg-accent/15 text-foreground" : "border-dashed border-border text-muted-foreground hover:text-foreground")
                            }
                          >
                            {tem ? "✓ " : "+ "}
                            {ROTULO[r]}
                          </button>
                        );
                      })}
                      {!isAdminMaster && adm && (
                        <span className="rounded-full border border-border px-2 py-0.5 text-xs">
                          {ROTULO[roles.includes("admin_master") ? "admin_master" : "admin"]}
                        </span>
                      )}
                    </div>
                  </div>

                  {adm ? (
                    <p className="mt-3 text-xs text-muted-foreground">Administração: acesso a tudo.</p>
                  ) : prof ? (
                    <fieldset className="mt-3 border-t border-border pt-3">
                      <legend className="sr-only">Permissões de {u.full_name}</legend>
                      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                        {PERMISSOES.map((p) => {
                          const id = `perm-${u.user_id}-${p}`;
                          return (
                            <label key={p} htmlFor={id} className="flex items-start gap-2 rounded-md p-1.5 text-sm hover:bg-muted/30">
                              <Switch
                                id={id}
                                checked={ligadas.has(p)}
                                disabled={permissao.isPending || perms.isLoading}
                                onCheckedChange={(v) => permissao.mutate({ userId: u.user_id, permissao: p, ligar: v })}
                              />
                              <span>
                                <span className="font-medium">{SOBRE_PERMISSAO[p].rotulo}</span>
                                <span className="block text-xs text-muted-foreground">{SOBRE_PERMISSAO[p].descricao}</span>
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </fieldset>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-4 text-xs text-muted-foreground">
          Financeiro, matrícula, loja, Clube do Kimono e configurações são só da administração. Dar ou tirar o acesso de administração é só com o Admin master.
        </p>
      </section>
    </AppShell>
  );
}
