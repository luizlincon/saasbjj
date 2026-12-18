import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Mail, ScanFace, Search, Sparkles, UserPlus, X } from "lucide-react";
import { AppShell, PageHeader, EmptyState } from "@/components/layout/AppShell";
import { StatusPill } from "@/components/StatusPill";
import { supabase } from "@/integrations/supabase/client";
import { STUDENT_STATUS, BELTS, beltLabel, BELT_SWATCH, type StudentStatus } from "@/lib/checkmat";
import { hojeISO, initials, maskPhone } from "@/lib/format";
import {
  DIAS_RECENTES,
  FAIXAS_DE_IDADE,
  FILTROS_VAZIOS,
  ORDENS,
  contarBiometria,
  contarPorStatus,
  filtrarAlunos,
  haFiltroAtivo,
  idadeEm,
  ordenarAlunos,
  situacaoBiometria,
  type AlunoDaLista,
  type FiltroBiometria,
  type FaixaDeIdade,
  type Filtros,
  type OrdemDaLista,
} from "@/lib/alunos-filtros";
import { useAuth } from "@/hooks/useAuth";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/_staff/alunos/")({
  head: () => ({
    meta: [
      { title: "Alunos — FlowFight Academy" },
      { name: "description", content: "Lista de alunos matriculados na academia." },
      { property: "og:title", content: "Alunos — FlowFight Academy" },
      { property: "og:description", content: "Lista de alunos matriculados na academia." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AlunosPage,
});

/** Botões de status, na ordem de uso. Os de baixa frequência só aparecem quando há alguém naquele status. */
const STATUS_BOTOES: { valor: "todos" | StudentStatus; rotulo: string; sempre: boolean }[] = [
  { valor: "todos", rotulo: "Todos", sempre: true },
  { valor: "ativo", rotulo: "Ativos", sempre: true },
  { valor: "inativo", rotulo: "Inativos", sempre: true },
  { valor: "inadimplente", rotulo: "Inadimplentes", sempre: false },
  { valor: "suspenso", rotulo: "Suspensos", sempre: false },
  { valor: "cancelado", rotulo: "Cancelados", sempre: false },
];

const chip = (ativo: boolean) =>
  ativo
    ? "inline-flex items-center gap-1.5 rounded-full bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground"
    : "inline-flex items-center gap-1.5 rounded-full border border-border px-3.5 py-1.5 text-xs font-semibold text-muted-foreground hover:bg-muted";

function AlunosPage() {
  const { isAdmin } = useAuth();
  const hoje = hojeISO();
  const [filtros, setFiltros] = useState<Filtros>(FILTROS_VAZIOS);
  const [ordem, setOrdem] = useState<OrdemDaLista>("nome");
  const mudar = (parte: Partial<Filtros>) => setFiltros((f) => ({ ...f, ...parte }));

  const { data, isLoading } = useQuery({
    queryKey: ["students", isAdmin],
    queryFn: async (): Promise<AlunoDaLista[]> => {
      const colunas = "id, full_name, phone, birth_date, status, belt, degree, is_minor, photo_url, created_at";
      // O e-mail do aluno e o do responsável só são lidos pela administração (o aluno menor entra com o login dele).
      const { data, error } = await supabase
        .from("students")
        .select(isAdmin ? `${colunas}, email, guardian_students(is_payer, guardians(full_name, email))` : colunas)
        .order("full_name");
      if (error) throw error;
      // Leitor facial: uma linha por aluno que já passou pelo cadastro (quem nunca cadastrou não aparece na visão).
      const { data: perfis, error: eBio } = await supabase.from("student_facial_status").select("student_id, active, consent_given, status");
      if (eBio) throw eBio;
      const porAluno = new Map((perfis ?? []).map((p) => [p.student_id, p] as const));
      return ((data ?? []) as unknown as Array<Omit<AlunoDaLista, "responsaveis" | "biometria"> & { guardian_students?: Array<{ is_payer: boolean | null; guardians: { full_name: string; email: string | null } | null }> }>).map(({ guardian_students, ...a }) => ({
        ...a,
        email: a.email ?? null,
        biometria: situacaoBiometria(porAluno.get(a.id)),
        responsaveis: (guardian_students ?? []).flatMap((g) => (g.guardians ? [{ nome: g.guardians.full_name, email: g.guardians.email, pagador: g.is_payer === true }] : [])),
      }));
    },
  });

  const alunos = data ?? [];
  const contagem = useMemo(() => contarPorStatus(alunos), [alunos]);
  const bio = useMemo(() => contarBiometria(alunos), [alunos]);
  const faixasPresentes = useMemo(() => {
    const em = new Set(alunos.map((a) => a.belt));
    const ordenadas = BELTS.filter((b) => em.has(b.value)).map((b) => ({ valor: b.value as string, rotulo: b.label }));
    // Faixas que o catálogo não lista (valores antigos) continuam filtráveis.
    const extras = [...em].filter((b) => !BELTS.some((x) => x.value === b)).map((b) => ({ valor: b, rotulo: b }));
    return [...ordenadas, ...extras];
  }, [alunos]);

  const lista = useMemo(() => ordenarAlunos(filtrarAlunos(alunos, filtros, hoje), ordem, hoje), [alunos, filtros, ordem, hoje]);
  const novos = useMemo(() => filtrarAlunos(alunos, { ...FILTROS_VAZIOS, recentes: true }, hoje).length, [alunos, hoje]);

  const alternarFaixa = (valor: string) =>
    mudar({ faixas: filtros.faixas.includes(valor) ? filtros.faixas.filter((f) => f !== valor) : [...filtros.faixas, valor] });

  return (
    <AppShell>
      <PageHeader
        title="Alunos"
        description="Todo mundo que treina na FlowFight, em um só lugar."
        action={
          <Button asChild>
            <Link to="/matricula-nova">
              <UserPlus className="mr-2 h-4 w-4" />
              Nova matrícula
            </Link>
          </Button>
        }
      />

      <div className="mb-5 space-y-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={filtros.termo}
            onChange={(e) => mudar({ termo: e.target.value })}
            placeholder={isAdmin ? "Buscar por nome, telefone, e-mail ou responsável" : "Buscar por nome ou telefone"}
            className="pl-9"
            maxLength={80}
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {STATUS_BOTOES.filter((b) => b.sempre || (contagem[b.valor] ?? 0) > 0 || filtros.status === b.valor).map((b) => (
            <button key={b.valor} onClick={() => mudar({ status: b.valor })} className={chip(filtros.status === b.valor)} aria-pressed={filtros.status === b.valor}>
              {b.rotulo}
              <span className="num opacity-70">{contagem[b.valor] ?? 0}</span>
            </button>
          ))}
          <span className="mx-1 hidden h-5 w-px bg-border sm:block" aria-hidden />
          <button onClick={() => mudar({ recentes: !filtros.recentes })} className={chip(filtros.recentes)} aria-pressed={filtros.recentes} title={`Cadastrados nos últimos ${DIAS_RECENTES} dias`}>
            <Sparkles className="h-3.5 w-3.5" />
            Novos ({DIAS_RECENTES} dias)
            <span className="num opacity-70">{novos}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            Idade
            <select
              value={filtros.idade}
              onChange={(e) => mudar({ idade: e.target.value as FaixaDeIdade })}
              className="rounded-md border border-input bg-background px-2.5 py-1.5 text-sm text-foreground"
            >
              {FAIXAS_DE_IDADE.map((f) => (
                <option key={f.valor} value={f.valor}>
                  {f.rotulo}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            Ordenar
            <select value={ordem} onChange={(e) => setOrdem(e.target.value as OrdemDaLista)} className="rounded-md border border-input bg-background px-2.5 py-1.5 text-sm text-foreground">
              {ORDENS.map((o) => (
                <option key={o.valor} value={o.valor}>
                  {o.rotulo}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 inline-flex items-center gap-1 text-xs text-muted-foreground">
            <ScanFace className="h-3.5 w-3.5" /> Leitor facial
          </span>
          {(
            [
              ["todos", "Todos", alunos.length],
              ["com", "Cadastrado", bio.com],
              ["sem", "Não cadastrado", bio.sem],
            ] as [FiltroBiometria, string, number][]
          ).map(([valor, rotulo, n]) => (
            <button key={valor} onClick={() => mudar({ biometria: valor })} className={chip(filtros.biometria === valor)} aria-pressed={filtros.biometria === valor}>
              {rotulo}
              <span className="num opacity-70">{n}</span>
            </button>
          ))}
        </div>

        {faixasPresentes.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs text-muted-foreground">Faixa</span>
            {faixasPresentes.map((f) => {
              const marcada = filtros.faixas.includes(f.valor);
              return (
                <button key={f.valor} onClick={() => alternarFaixa(f.valor)} className={chip(marcada)} aria-pressed={marcada}>
                  <span className="h-3 w-3 rounded-full border border-border" style={{ background: BELT_SWATCH[f.valor as keyof typeof BELT_SWATCH] }} aria-hidden />
                  {f.rotulo}
                </button>
              );
            })}
          </div>
        )}

        <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
          <span>
            {isLoading ? "Carregando…" : `${lista.length} de ${alunos.length} aluno${alunos.length === 1 ? "" : "s"}`}
          </span>
          {haFiltroAtivo(filtros) && (
            <button onClick={() => setFiltros(FILTROS_VAZIOS)} className="inline-flex items-center gap-1 font-semibold text-foreground hover:underline">
              <X className="h-3.5 w-3.5" /> Limpar filtros
            </button>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-2">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      ) : lista.length ? (
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <ul className="divide-y divide-border">
            {lista.map((s) => {
              const info = STUDENT_STATUS[s.status as StudentStatus] ?? STUDENT_STATUS.inativo;
              const age = idadeEm(s.birth_date, hoje);
              const pagador = s.responsaveis.find((r) => r.pagador) ?? s.responsaveis[0];
              // Aluno menor entra com o login do responsável; o adulto, com o próprio.
              const emailDeLogin = s.is_minor ? (pagador?.email ?? null) : s.email;
              return (
                <li key={s.id}>
                  <Link to="/alunos/$id" params={{ id: s.id }} className="flex items-center gap-4 px-5 py-4 transition-colors hover:bg-muted/60">
                    {s.photo_url ? (
                      <img src={s.photo_url} alt="" loading="lazy" className="h-12 w-12 shrink-0 rounded-full border border-border object-cover" />
                    ) : (
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-sm font-semibold text-muted-foreground" aria-hidden>
                        {initials(s.full_name)}
                      </span>
                    )}
                    <span className="h-9 w-2 shrink-0 rounded-full border border-border" style={{ background: BELT_SWATCH[s.belt as keyof typeof BELT_SWATCH] }} aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{s.full_name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {beltLabel(s.belt as Parameters<typeof beltLabel>[0], s.degree ?? 0)}
                        {age !== null && ` · ${age} anos`}
                        {s.is_minor && " · menor"}
                        {s.phone && ` · ${maskPhone(s.phone)}`}
                      </p>
                      {isAdmin && (
                        <p className="mt-0.5 flex min-w-0 items-center gap-1 truncate text-xs text-muted-foreground">
                          <Mail className="h-3 w-3 shrink-0" />
                          {emailDeLogin ? (
                            <span className="truncate">
                              {s.is_minor && pagador ? `${pagador.nome.split(" ")[0]}: ` : ""}
                              {emailDeLogin}
                            </span>
                          ) : (
                            <span className="text-warning">sem e-mail de acesso</span>
                          )}
                        </p>
                      )}
                    </div>
                    <span
                      className={`hidden shrink-0 sm:inline-flex ${s.biometria === "cadastrada" ? "text-success" : "text-muted-foreground/40"}`}
                      title={s.biometria === "cadastrada" ? "Leitor facial cadastrado" : s.biometria === "desativada" ? "Leitor facial desativado" : s.biometria === "pendente" ? "Leitor facial: precisa recadastrar" : "Leitor facial não cadastrado"}
                    >
                      <ScanFace className="h-5 w-5" aria-label={s.biometria === "cadastrada" ? "Leitor facial cadastrado" : "Leitor facial não cadastrado"} />
                    </span>
                    <StatusPill tone={info.tone}>{info.label}</StatusPill>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <EmptyState
          title="Nenhum aluno encontrado"
          description={haFiltroAtivo(filtros) ? "Nenhum aluno combina com esses filtros. Tire algum para ver mais." : "Cadastre uma nova matrícula."}
        />
      )}
    </AppShell>
  );
}
