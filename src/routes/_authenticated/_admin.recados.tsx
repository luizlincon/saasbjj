import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";
import { Plus, X } from "lucide-react";
import { toast } from "sonner";
import { AppShell, EmptyState, PageHeader } from "@/components/layout/AppShell";
import { StatusPill, type Tone } from "@/components/StatusPill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { dataHoraLocalParaIso, isoParaDataHoraLocal } from "@/lib/recados/datas";
import type { EscopoRecado } from "@/lib/recados/regras";
import { rotuloSituacao, situacaoRecado, type TomSituacao } from "@/lib/recados/situacao";
import { LIMITES, validarNovoRecado } from "@/lib/recados/validar";
import { criarRecado, desativarRecado } from "@/services/recados.functions";

export const Route = createFileRoute("/_authenticated/_admin/recados")({
  head: () => ({
    meta: [
      { title: "Recados — FlowFight Academy" },
      {
        name: "description",
        content: "Recados temporários que aparecem em um modal ao entrar no sistema.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: RecadosPage,
});

const TOM_PILL: Record<TomSituacao, Tone> = { ok: "success", aviso: "warning", neutro: "muted" };
const DIA_MS = 86_400_000;
const LIMITE_LISTA = 100;

interface LinhaRecado {
  id: string;
  titulo: string;
  mensagem: string;
  escopo: EscopoRecado;
  inicio: string;
  fim: string;
  uma_vez: boolean;
  ativo: boolean;
  recado_alunos: Array<{ count: number }> | null;
}

interface AlunoBusca {
  id: string;
  full_name: string;
}

const formatarData = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  });

function RecadosPage() {
  const criarFn = useServerFn(criarRecado);
  const desativarFn = useServerFn(desativarRecado);

  const lista = useQuery({
    queryKey: ["recados-admin"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("recados")
        .select("id, titulo, mensagem, escopo, inicio, fim, uma_vez, ativo, recado_alunos(count)")
        .order("created_at", { ascending: false })
        .limit(LIMITE_LISTA);
      if (error) throw error;
      return (data ?? []) as unknown as LinhaRecado[];
    },
  });

  const [titulo, setTitulo] = useState("");
  const [mensagem, setMensagem] = useState("");
  const [inicio, setInicio] = useState(() => isoParaDataHoraLocal(new Date()));
  const [fim, setFim] = useState(() => isoParaDataHoraLocal(new Date(Date.now() + 7 * DIA_MS)));
  const [escopo, setEscopo] = useState<EscopoRecado>("todos");
  const [umaVez, setUmaVez] = useState(true);
  const [escolhidos, setEscolhidos] = useState<Map<string, string>>(new Map());
  const [busca, setBusca] = useState("");
  const [salvando, setSalvando] = useState(false);

  const termo = busca.trim();
  const resultados = useQuery({
    queryKey: ["recados-busca-aluno", termo],
    enabled: escopo === "alunos" && termo.length >= 2,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("students")
        .select("id, full_name")
        .ilike("full_name", `%${termo}%`)
        .order("full_name")
        .limit(20);
      if (error) throw error;
      return (data ?? []) as AlunoBusca[];
    },
  });

  function alternarAluno(aluno: AlunoBusca) {
    setEscolhidos((atual) => {
      const novo = new Map(atual);
      if (novo.has(aluno.id)) novo.delete(aluno.id);
      else novo.set(aluno.id, aluno.full_name);
      return novo;
    });
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    const inicioIso = dataHoraLocalParaIso(inicio);
    const fimIso = dataHoraLocalParaIso(fim);
    if (!inicioIso || !fimIso) {
      toast.error("Informe início e fim do recado.");
      return;
    }
    const entrada = {
      titulo,
      mensagem,
      inicio: inicioIso,
      fim: fimIso,
      escopo,
      umaVez,
      studentIds: [...escolhidos.keys()],
    };
    try {
      validarNovoRecado(entrada);
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Confira os campos do recado.");
      return;
    }
    setSalvando(true);
    try {
      await criarFn({ data: entrada });
      toast.success("Recado criado.");
      setTitulo("");
      setMensagem("");
      setEscolhidos(new Map());
      setBusca("");
      void lista.refetch();
    } catch (erro) {
      console.error("[recados] falha ao criar", erro);
      toast.error(
        erro instanceof Error && erro.message ? erro.message : "Não foi possível criar o recado.",
      );
    } finally {
      setSalvando(false);
    }
  }

  async function desativar(id: string) {
    try {
      await desativarFn({ data: { recadoId: id } });
      toast.success("Recado desativado.");
      void lista.refetch();
    } catch (erro) {
      console.error("[recados] falha ao desativar", erro);
      toast.error("Não foi possível desativar o recado.");
    }
  }

  const agora = new Date();

  return (
    <AppShell>
      <PageHeader
        title="Recados"
        description="Recado temporário que abre em um modal quando a pessoa entra no sistema: para todos ou só para alunos escolhidos (o responsável de um aluno escolhido também vê)."
      />

      <form
        onSubmit={(e) => void salvar(e)}
        className="mb-8 space-y-4 rounded-lg border border-border bg-card p-5"
      >
        <h2 className="font-display text-lg">Novo recado</h2>

        <div className="space-y-1.5">
          <Label htmlFor="recado-titulo">Título</Label>
          <Input
            id="recado-titulo"
            value={titulo}
            maxLength={LIMITES.titulo}
            onChange={(e) => setTitulo(e.target.value)}
            placeholder="Ex.: Reunião de pais no sábado"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="recado-mensagem">Mensagem</Label>
          <Textarea
            id="recado-mensagem"
            rows={4}
            value={mensagem}
            maxLength={LIMITES.mensagem}
            onChange={(e) => setMensagem(e.target.value)}
            placeholder="Texto simples; as quebras de linha são mantidas."
          />
          <p className="text-xs text-muted-foreground">
            {mensagem.length} / {LIMITES.mensagem}
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="recado-inicio">Início (horário de Brasília)</Label>
            <Input
              id="recado-inicio"
              type="datetime-local"
              value={inicio}
              onChange={(e) => setInicio(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="recado-fim">Fim (horário de Brasília)</Label>
            <Input
              id="recado-fim"
              type="datetime-local"
              value={fim}
              onChange={(e) => setFim(e.target.value)}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="recado-alvo">Para quem</Label>
          <select
            id="recado-alvo"
            className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm sm:max-w-xs"
            value={escopo}
            onChange={(e) => setEscopo(e.target.value as EscopoRecado)}
          >
            <option value="todos">Todos</option>
            <option value="alunos">Alunos escolhidos</option>
          </select>
        </div>

        {escopo === "alunos" && (
          <div className="space-y-3 rounded-md border border-border p-4">
            <Input
              aria-label="Buscar aluno"
              placeholder="Buscar aluno pelo nome (mín. 2 letras)"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
            {termo.length >= 2 && (
              <div className="max-h-56 divide-y divide-border overflow-y-auto rounded-md border border-border text-sm">
                {resultados.isLoading ? (
                  <p className="px-3 py-2 text-muted-foreground">Buscando…</p>
                ) : resultados.data?.length ? (
                  resultados.data.map((a) => {
                    const marcado = escolhidos.has(a.id);
                    return (
                      <button
                        type="button"
                        key={a.id}
                        onClick={() => alternarAluno(a)}
                        className="flex w-full items-center justify-between px-3 py-2 text-left hover:bg-muted/10"
                      >
                        <span>{a.full_name}</span>
                        <span className="text-xs text-muted-foreground">
                          {marcado ? "Selecionado" : "Selecionar"}
                        </span>
                      </button>
                    );
                  })
                ) : (
                  <p className="px-3 py-2 text-muted-foreground">Nenhum aluno encontrado.</p>
                )}
              </div>
            )}
            <div>
              <p className="mb-2 text-xs text-muted-foreground">
                {escolhidos.size} de no máximo {LIMITES.alunos} alunos selecionados
              </p>
              <div className="flex flex-wrap gap-2">
                {[...escolhidos].map(([id, nome]) => (
                  <span
                    key={id}
                    className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2.5 py-1 text-xs"
                  >
                    {nome}
                    <button
                      type="button"
                      aria-label={`Remover ${nome}`}
                      onClick={() =>
                        setEscolhidos((a) => new Map([...a].filter(([k]) => k !== id)))
                      }
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="flex items-center gap-3">
          <Switch id="recado-uma-vez" checked={umaVez} onCheckedChange={setUmaVez} />
          <Label htmlFor="recado-uma-vez">
            Mostrar uma única vez
            <span className="block text-xs font-normal text-muted-foreground">
              {umaVez
                ? "Cada pessoa vê uma vez e não volta mais."
                : "Aparece uma vez por acesso (sessão do navegador) enquanto o período valer."}
            </span>
          </Label>
        </div>

        <Button type="submit" disabled={salvando}>
          <Plus className="mr-1.5 h-4 w-4" /> {salvando ? "Criando…" : "Criar recado"}
        </Button>
      </form>

      {lista.isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : lista.data?.length ? (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-card text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Recado</th>
                <th className="px-4 py-3">Para</th>
                <th className="px-4 py-3">Período</th>
                <th className="px-4 py-3">Frequência</th>
                <th className="px-4 py-3">Situação</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {lista.data.map((r) => {
                const situacao = situacaoRecado(
                  { ativo: r.ativo, inicio: r.inicio, fim: r.fim },
                  agora,
                );
                const rotulo = rotuloSituacao(situacao);
                const alvos = r.recado_alunos?.[0]?.count ?? 0;
                return (
                  <tr key={r.id}>
                    <td className="max-w-xs px-4 py-3">
                      <p className="font-medium">{r.titulo}</p>
                      <p className="line-clamp-2 whitespace-pre-line text-xs text-muted-foreground">
                        {r.mensagem}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {r.escopo === "todos"
                        ? "Todos"
                        : `${alvos} ${alvos === 1 ? "aluno" : "alunos"}`}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {formatarData(r.inicio)} até {formatarData(r.fim)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {r.uma_vez ? "Uma única vez" : "A cada acesso"}
                    </td>
                    <td className="px-4 py-3">
                      <StatusPill tone={TOM_PILL[rotulo.tom]}>{rotulo.texto}</StatusPill>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {r.ativo && situacao !== "encerrado" && (
                        <Button size="sm" variant="outline" onClick={() => void desativar(r.id)}>
                          Desativar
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
          title="Nenhum recado ainda"
          description="Crie um recado acima: ele aparece em um modal para quem for alvo, durante o período escolhido."
        />
      )}
      {lista.data && lista.data.length >= LIMITE_LISTA && (
        <p className="mt-3 text-xs text-muted-foreground">
          Mostrando os {LIMITE_LISTA} recados mais recentes.
        </p>
      )}
    </AppShell>
  );
}
