import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { Award } from "lucide-react";
import { toast } from "sonner";
import { AppShell, EmptyState, PageHeader } from "@/components/layout/AppShell";
import { StatusPill, type Tone } from "@/components/StatusPill";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { brtParts } from "@/lib/brt";
import { BELTS, BELT_SWATCH, beltLabel, type Belt } from "@/lib/checkmat";
import {
  GRAU_MAXIMO,
  LIMITE_ALUNOS_GRADUACAO,
  avaliarLinha,
  linhasParaGravar,
  planejarLote,
  rotuloMotivo,
} from "@/lib/graduacao/lote";
import {
  alternarTodos,
  contarPorStatus,
  filtrarPorNome,
  lerTodasAsPaginas,
} from "@/lib/produtos/lista";
import { graduarEmLoteFn } from "@/services/graduacao-lote.functions";

export const Route = createFileRoute("/_authenticated/_admin/graduacao")({
  head: () => ({
    meta: [
      { title: "Graduação — FlowFight Academy" },
      { name: "description", content: "Graduação de vários alunos de uma vez." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: GraduacaoPage,
});

interface AlunoFaixa {
  id: string;
  full_name: string;
  belt: Belt;
  degree: number;
  photo_url: string | null;
}

/** Foto redonda do aluno; sem foto, as iniciais. */
function FotoDoAluno({ nome, foto }: { nome: string; foto: string | null }) {
  const iniciais = nome.split(/s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
  return (
    <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-muted/20 text-xs text-muted-foreground">
      {foto ? <img src={foto} alt="" loading="lazy" className="h-full w-full object-cover" /> : iniciais}
    </span>
  );
}

type Nova = { belt: Belt; degree: number };

const GRAUS = Array.from({ length: GRAU_MAXIMO + 1 }, (_, i) => i);
const TOM_STATUS: Record<"graduado" | "recusado" | "erro", Tone> = {
  graduado: "success",
  recusado: "warning",
  erro: "danger",
};
const ROTULO_STATUS = { graduado: "Graduado", recusado: "Recusado", erro: "Erro" } as const;
const TODAS = "todas";

const classeSelect = "h-9 rounded-md border border-border bg-background px-2 text-sm";

function GraduacaoPage() {
  const qc = useQueryClient();
  const graduarFn = useServerFn(graduarEmLoteFn);

  const [busca, setBusca] = useState("");
  const [faixaFiltro, setFaixaFiltro] = useState<string>(TODAS);
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [novas, setNovas] = useState<Record<string, Nova | undefined>>({});
  const [loteBelt, setLoteBelt] = useState<Belt>("azul");
  const [loteDegree, setLoteDegree] = useState(0);
  const [permitirRetrocesso, setPermitirRetrocesso] = useState(false);
  const [dataISO, setDataISO] = useState(() => brtParts(new Date()).todayISO);
  const [confirmando, setConfirmando] = useState(false);

  const alunos = useQuery({
    queryKey: ["alunos-graduacao"],
    queryFn: async () => {
      // Pagina com `range`: o PostgREST corta em 1000 linhas sem avisar. A ordem por id desempata nomes iguais.
      return lerTodasAsPaginas<AlunoFaixa>(
        (de, ate) =>
          supabase
            .from("students")
            .select("id, full_name, belt, degree, photo_url")
            .in("status", ["ativo", "inadimplente", "suspenso"])
            .order("full_name")
            .order("id")
            .range(de, ate) as unknown as PromiseLike<{
            data: AlunoFaixa[] | null;
            error: unknown;
          }>,
      );
    },
  });

  const filtrados = useMemo(() => {
    const porNome = filtrarPorNome(alunos.data ?? [], busca);
    return faixaFiltro === TODAS ? porNome : porNome.filter((a) => a.belt === faixaFiltro);
  }, [alunos.data, busca, faixaFiltro]);

  const todosMarcados = filtrados.length > 0 && filtrados.every((a) => selecionados.has(a.id));
  const linhas = useMemo(
    () => linhasParaGravar(alunos.data ?? [], selecionados, novas),
    [alunos.data, selecionados, novas],
  );
  const plano = useMemo(
    () => planejarLote(linhas, { permitirRetrocesso }),
    [linhas, permitirRetrocesso],
  );
  const semNova = selecionados.size - linhas.length;

  const graduar = useMutation({
    mutationFn: () =>
      graduarFn({
        data: {
          linhas: linhas.map((l) => ({
            studentId: l.studentId,
            belt: l.beltNova,
            degree: l.degreeNovo,
          })),
          dataISO,
          permitirRetrocesso,
        },
      }),
    onSuccess: (r) => {
      setConfirmando(false);
      const feitos = new Set(
        r.resultados.filter((x) => x.status === "graduado").map((x) => x.studentId),
      );
      setSelecionados((atual) => new Set([...atual].filter((id) => !feitos.has(id))));
      setNovas((atual) =>
        Object.fromEntries(Object.entries(atual).filter(([id]) => !feitos.has(id))),
      );
      void qc.invalidateQueries({ queryKey: ["alunos-graduacao"] });
    },
    onError: (e: Error) => {
      setConfirmando(false);
      toast.error(e.message || "Não foi possível graduar.");
    },
  });

  /** Marca/desmarca ids respeitando o teto de `LIMITE_ALUNOS_GRADUACAO` por gravação (o servidor recusa mais que isso). */ function selecionar(
    ids: string[],
    marcar: boolean,
  ) {
    const novo = alternarTodos(selecionados, ids, marcar, LIMITE_ALUNOS_GRADUACAO);
    if (marcar) {
      const pedidos = ids.filter((id) => !selecionados.has(id)).length;
      if (novo.size - selecionados.size < pedidos) {
        toast.warning(
          `Limite de ${LIMITE_ALUNOS_GRADUACAO} alunos por vez: os primeiros foram marcados. Grave este lote e selecione os demais.`,
        );
      }
    }
    setSelecionados(novo);
  }
  function definirNova(id: string, parcial: Partial<Nova>, atual: AlunoFaixa) {
    setNovas((n) => {
      const base = n[id] ?? { belt: atual.belt, degree: atual.degree };
      return { ...n, [id]: { ...base, ...parcial } };
    });
  }

  function aplicarAosSelecionados() {
    setNovas((n) => {
      const copia = { ...n };
      for (const id of selecionados) copia[id] = { belt: loteBelt, degree: loteDegree };
      return copia;
    });
  }

  const resultados = graduar.data?.resultados ?? [];
  const contagem = contarPorStatus(resultados);

  return (
    <AppShell>
      <PageHeader
        title="Graduação"
        description="Escolha a nova faixa e grau de vários alunos e grave tudo de uma vez. Cada aluno graduado recebe um aviso."
      />

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Input
          aria-label="Buscar aluno"
          className="max-w-xs"
          placeholder="Buscar aluno"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
        <select
          aria-label="Filtrar por faixa atual"
          className="h-10 rounded-md border border-border bg-background px-3 text-sm"
          value={faixaFiltro}
          onChange={(e) => setFaixaFiltro(e.target.value)}
        >
          <option value={TODAS}>Todas as faixas</option>
          {BELTS.map((b) => (
            <option key={b.value} value={b.value}>
              {b.label}
            </option>
          ))}
        </select>
        <label className="text-sm">
          <span className="eyebrow mb-1.5 block text-muted-foreground">Data da graduação</span>
          <Input type="date" value={dataISO} onChange={(e) => setDataISO(e.target.value)} />
        </label>
      </div>

      <div className="mb-4 flex flex-wrap items-end gap-3 rounded-lg border border-border bg-card px-4 py-3">
        <div>
          <p className="eyebrow mb-1.5 text-muted-foreground">Aplicar aos selecionados</p>
          <div className="flex gap-2">
            <select
              aria-label="Faixa para aplicar a todos"
              className={classeSelect}
              value={loteBelt}
              onChange={(e) => setLoteBelt(e.target.value as Belt)}
            >
              {BELTS.map((b) => (
                <option key={b.value} value={b.value}>
                  {b.label}
                </option>
              ))}
            </select>
            <select
              aria-label="Grau para aplicar a todos"
              className={classeSelect}
              value={loteDegree}
              onChange={(e) => setLoteDegree(Number(e.target.value))}
            >
              {GRAUS.map((g) => (
                <option key={g} value={g}>
                  {g}º grau
                </option>
              ))}
            </select>
            <Button
              variant="outline"
              disabled={selecionados.size === 0}
              onClick={aplicarAosSelecionados}
            >
              Aplicar
            </Button>
          </div>
        </div>
        <label className="ml-auto flex items-center gap-2 text-sm">
          <Switch checked={permitirRetrocesso} onCheckedChange={setPermitirRetrocesso} />
          Permitir retroceder faixa ou grau
        </label>
      </div>

      {alunos.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : filtrados.length ? (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-card text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="w-10 px-4 py-3">
                  <Checkbox
                    aria-label="Selecionar todos os filtrados"
                    checked={todosMarcados}
                    onCheckedChange={(v) =>
                      selecionar(
                        filtrados.map((a) => a.id),
                        v === true,
                      )
                    }
                  />
                </th>
                <th className="px-4 py-3">Aluno</th>
                <th className="px-4 py-3">Faixa atual</th>
                <th className="px-4 py-3">Nova faixa</th>
                <th className="px-4 py-3">Grau</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtrados.map((a) => {
                const nova = novas[a.id];
                const aval = nova
                  ? avaliarLinha(
                      {
                        beltAtual: a.belt,
                        degreeAtual: a.degree,
                        beltNova: nova.belt,
                        degreeNovo: nova.degree,
                      },
                      { permitirRetrocesso },
                    )
                  : null;
                return (
                  <tr key={a.id}>
                    <td className="px-4 py-2.5">
                      <Checkbox
                        aria-label={`Selecionar ${a.full_name}`}
                        checked={selecionados.has(a.id)}
                        onCheckedChange={(v) => selecionar([a.id], v === true)}
                      />
                    </td>
                    <td className="px-4 py-2.5 font-medium">
                      <span className="flex items-center gap-3">
                        <FotoDoAluno nome={a.full_name} foto={a.photo_url} />
                        {a.full_name}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="inline-flex items-center gap-2">
                        <span
                          aria-hidden
                          className="h-3 w-3 rounded-full border border-border"
                          style={{ background: BELT_SWATCH[a.belt] }}
                        />
                        {beltLabel(a.belt, a.degree)}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      <select
                        aria-label={`Nova faixa de ${a.full_name}`}
                        className={classeSelect}
                        value={nova?.belt ?? ""}
                        onChange={(e) => definirNova(a.id, { belt: e.target.value as Belt }, a)}
                      >
                        <option value="" disabled>
                          Escolher
                        </option>
                        {BELTS.map((b) => (
                          <option key={b.value} value={b.value}>
                            {b.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-2.5">
                      <select
                        aria-label={`Novo grau de ${a.full_name}`}
                        className={classeSelect}
                        disabled={!nova}
                        value={nova?.degree ?? 0}
                        onChange={(e) => definirNova(a.id, { degree: Number(e.target.value) }, a)}
                      >
                        {GRAUS.map((g) => (
                          <option key={g} value={g}>
                            {g}º
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-muted-foreground">
                      {aval && !aval.ok && rotuloMotivo(aval.motivo)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState
          title="Nenhum aluno encontrado"
          description="Ajuste a busca ou o filtro de faixa."
        />
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {selecionados.size} selecionado(s) (máximo de {LIMITE_ALUNOS_GRADUACAO} por vez) ·{" "}
          {plano.validas.length} para graduar · {plano.recusadas.length} recusado(s)
          {semNova > 0 && ` · ${semNova} sem nova faixa escolhida`}
        </p>
        <Button
          disabled={linhas.length === 0 || graduar.isPending}
          onClick={() => setConfirmando(true)}
        >
          <Award className="mr-2 h-4 w-4" /> Graduar selecionados
        </Button>
      </div>

      {resultados.length > 0 && (
        <section className="mt-8">
          <h2 className="font-display text-xl">Resultado</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {Object.entries(contagem)
              .map(
                ([status, n]) =>
                  `${n} ${ROTULO_STATUS[status as keyof typeof ROTULO_STATUS].toLowerCase()}`,
              )
              .join(" · ")}
          </p>
          <div className="mt-3 overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead className="bg-card text-left text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5">Aluno</th>
                  <th className="px-4 py-2.5">Resultado</th>
                  <th className="px-4 py-2.5">Detalhe</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {resultados.map((r) => (
                  <tr key={r.studentId}>
                    <td className="px-4 py-2.5">{r.nome}</td>
                    <td className="px-4 py-2.5">
                      <StatusPill tone={TOM_STATUS[r.status]}>{ROTULO_STATUS[r.status]}</StatusPill>
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      {r.status === "graduado" && `${r.de} → ${r.para}`}
                      {r.status === "recusado" && r.motivo && rotuloMotivo(r.motivo)}
                      {r.status === "erro" && r.erro}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {confirmando && (
        <Dialog
          open
          onOpenChange={(aberto) => !aberto && !graduar.isPending && setConfirmando(false)}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Confirmar graduação em massa</DialogTitle>
              <DialogDescription>
                Isso grava a graduação, atualiza a faixa de cada aluno e envia um aviso a cada um.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2 text-sm">
              <p>
                <strong>{plano.validas.length}</strong> aluno(s) serão graduados em{" "}
                {dataISO.split("-").reverse().join("/")}.
              </p>
              {plano.recusadas.length > 0 && (
                <p className="text-muted-foreground">
                  {plano.recusadas.length} serão recusados (igual, retrocesso sem a opção marcada ou
                  grau inválido).
                </p>
              )}
              {permitirRetrocesso && plano.validas.some((l) => avaliarLinhaRetrocede(l)) && (
                <p className="text-destructive">
                  Atenção: há alunos que vão retroceder de faixa ou grau.
                </p>
              )}
            </div>
            <DialogFooter>
              <Button
                variant="outline"
                disabled={graduar.isPending}
                onClick={() => setConfirmando(false)}
              >
                Cancelar
              </Button>
              <Button
                disabled={graduar.isPending || plano.validas.length === 0}
                onClick={() => graduar.mutate()}
              >
                {graduar.isPending ? "Gravando..." : "Confirmar e gravar"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </AppShell>
  );
}

/** `true` quando a linha só passa porque o retrocesso foi permitido. */
function avaliarLinhaRetrocede(l: Parameters<typeof avaliarLinha>[0]): boolean {
  const r = avaliarLinha(l, { permitirRetrocesso: false });
  return !r.ok && r.motivo === "retrocesso";
}
