import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";
import { dateBR } from "@/lib/format";
import {
  ICONES_DE_MEDALHA,
  imagemSegura,
  PERFIS_DE_MEDALHA,
  RARIDADES,
  ROTULO_CRITERIO,
  textoDoCriterio,
  TIPOS_CRITERIO,
  type MedalhaDef,
} from "@/lib/quest-medalhas";
import { concederMedalhaFn } from "@/services/quest-medalhas.functions";
import { MedalhaEmblema } from "./MedalhaEmblema";
import { ROTULO_RARIDADE } from "@/lib/quest-medalhas";

// As tabelas do Quest ainda não estão em `types.ts` (gerado): a administração acessa pela regra de linha (RLS: só admin escreve).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as unknown as { from: (t: string) => any };

const campo =
  "h-9 w-full rounded-md border border-border bg-background px-3 text-sm outline-none focus:border-primary";
const ROTULO_PERFIL = { todos: "Todos", kids: "Só Kids", adulto: "Só adultos" } as const;

type Edicao = Omit<MedalhaDef, "id" | "codigo"> & { id?: string; codigo?: string };

const NOVA: Edicao = {
  nome: "",
  descricao: "",
  icone: "medal",
  imagem: null,
  raridade: "bronze",
  criterio_tipo: "presencas_total",
  criterio_valor: 10,
  perfil: "todos",
  gas_recompensa: 0,
  ativa: true,
  ordem: 100,
};

/** Código estável a partir do nome: sem acento, minúsculas e hífens. */
const codigoDoNome = (nome: string) =>
  nome
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);

interface Conquista {
  id: string;
  origem: string;
  conquistada_em: string;
  students: { full_name: string } | null;
  quest_medalhas: { nome: string } | null;
}

function ConcederCard({ medalhas }: { medalhas: MedalhaDef[] }) {
  const qc = useQueryClient();
  const conceder = useServerFn(concederMedalhaFn);
  const [busca, setBusca] = useState("");
  const [alunoId, setAlunoId] = useState("");
  const [medalhaId, setMedalhaId] = useState("");

  const alunos = useQuery({
    queryKey: ["quest-admin", "alunos", busca.trim()],
    enabled: busca.trim().length >= 2,
    queryFn: async () => {
      // `%` e `,` têm sentido no filtro do PostgREST: o termo vai sem eles.
      const termo = busca.trim().replace(/[%,()*]/g, " ");
      const { data, error } = await db
        .from("students")
        .select("id, full_name")
        .ilike("full_name", `%${termo}%`)
        .order("full_name")
        .limit(20);
      if (error) throw error;
      return (data ?? []) as Array<{ id: string; full_name: string }>;
    },
  });

  const enviar = useMutation({
    mutationFn: () => conceder({ data: { studentId: alunoId, medalhaId } }),
    onSuccess: (r) => {
      if (r.ok)
        toast.success(
          r.jaTinha ? "Esse aluno já tinha essa medalha." : `Medalha "${r.medalha}" concedida.`,
        );
      else
        toast.error(
          r.motivo === "medalha_inativa"
            ? "Essa medalha está desativada."
            : "Não encontrei o aluno ou a medalha.",
        );
      void qc.invalidateQueries({ queryKey: ["quest-admin", "medalhas"] });
    },
    onError: (e: Error) => toast.error(e.message || "Não foi possível conceder."),
  });

  const ativas = medalhas.filter((m) => m.ativa);
  return (
    <section className="rounded-lg border border-border bg-card p-5">
      <h2 className="font-display text-xl">Conceder medalha</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Para o que não se mede sozinho, como a participação em um evento. Fica registrado quem
        concedeu.
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-sm">
          Medalha
          <select
            className={campo}
            value={medalhaId}
            onChange={(e) => setMedalhaId(e.target.value)}
          >
            <option value="">Escolha…</option>
            {ativas.map((m) => (
              <option key={m.id} value={m.id}>
                {m.nome}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          Aluno (digite 2 letras ou mais)
          <input
            className={campo}
            value={busca}
            onChange={(e) => {
              setBusca(e.target.value);
              setAlunoId("");
            }}
            placeholder="Nome do aluno"
          />
        </label>
      </div>
      {busca.trim().length >= 2 && (
        <ul className="mt-2 max-h-48 divide-y divide-border overflow-auto rounded-md border border-border">
          {alunos.isPending ? (
            <li className="p-2 text-sm text-muted-foreground">Buscando…</li>
          ) : (alunos.data ?? []).length === 0 ? (
            <li className="p-2 text-sm text-muted-foreground">Nenhum aluno encontrado.</li>
          ) : (
            (alunos.data ?? []).map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  onClick={() => setAlunoId(a.id)}
                  aria-pressed={alunoId === a.id}
                  className={`w-full px-3 py-2 text-left text-sm ${alunoId === a.id ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
                >
                  {a.full_name}
                </button>
              </li>
            ))
          )}
        </ul>
      )}
      <Button
        className="mt-4"
        disabled={!alunoId || !medalhaId || enviar.isPending}
        onClick={() => enviar.mutate()}
      >
        {enviar.isPending ? "Concedendo..." : "Conceder medalha"}
      </Button>
    </section>
  );
}

function CatalogoCard({ medalhas }: { medalhas: MedalhaDef[] }) {
  const qc = useQueryClient();
  const [editando, setEditando] = useState<Edicao | null>(null);
  const invalidar = () => qc.invalidateQueries({ queryKey: ["quest-admin", "medalhas"] });

  const salvar = useMutation({
    mutationFn: async () => {
      if (!editando) return;
      const { id, codigo, ...resto } = editando;
      const imagem = resto.imagem ? imagemSegura(resto.imagem) : null;
      if (resto.imagem && !imagem)
        throw new Error("A imagem precisa começar com https:// ou com /.");
      const linha = {
        ...resto,
        nome: resto.nome.trim(),
        descricao: resto.descricao.trim(),
        imagem,
        updated_at: new Date().toISOString(),
      };
      if (id) {
        const { error } = await db.from("quest_medalhas").update(linha).eq("id", id);
        if (error) throw error;
      } else {
        const novoCodigo = codigoDoNome(linha.nome) || `medalha-${Date.now().toString(36)}`;
        const { error } = await db
          .from("quest_medalhas")
          .insert({ ...linha, codigo: codigo ?? novoCodigo });
        if (error)
          throw new Error(
            error.code === "23505" ? "Já existe uma medalha com esse nome." : error.message,
          );
      }
    },
    onSuccess: () => {
      toast.success("Medalha salva.");
      setEditando(null);
      void invalidar();
    },
    onError: (e: Error) => toast.error(e.message || "Não foi possível salvar a medalha."),
  });
  const ativar = useMutation({
    mutationFn: async (m: MedalhaDef) => {
      const { error } = await db
        .from("quest_medalhas")
        .update({ ativa: !m.ativa, updated_at: new Date().toISOString() })
        .eq("id", m.id);
      if (error) throw error;
    },
    onSuccess: () => void invalidar(),
    onError: (e: Error) => toast.error(e.message || "Não foi possível alterar."),
  });

  const manual = editando?.criterio_tipo === "manual";
  return (
    <section className="rounded-lg border border-border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-xl">Medalhas</h2>
        <Button size="sm" onClick={() => setEditando({ ...NOVA })}>
          Nova medalha
        </Button>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        Medalha é reconhecimento e nunca muda faixa ou grau. O GÁS de recompensa começa em 0 (os
        baús virão na próxima fase).
      </p>

      {editando && (
        <form
          className="mt-4 grid gap-3 rounded-md border border-border p-4"
          onSubmit={(e) => {
            e.preventDefault();
            salvar.mutate();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">
              Nome
              <input
                className={campo}
                required
                minLength={2}
                maxLength={60}
                value={editando.nome}
                onChange={(e) => setEditando({ ...editando, nome: e.target.value })}
              />
            </label>
            <label className="text-sm">
              Raridade
              <select
                className={campo}
                value={editando.raridade}
                onChange={(e) =>
                  setEditando({ ...editando, raridade: e.target.value as MedalhaDef["raridade"] })
                }
              >
                {RARIDADES.map((r) => (
                  <option key={r} value={r}>
                    {ROTULO_RARIDADE[r]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="text-sm">
            Descrição (aparece quando a medalha é conquistada)
            <textarea
              className={`${campo} h-20 py-2`}
              required
              minLength={2}
              maxLength={200}
              value={editando.descricao}
              onChange={(e) => setEditando({ ...editando, descricao: e.target.value })}
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-sm">
              Critério
              <select
                className={campo}
                value={editando.criterio_tipo}
                onChange={(e) =>
                  setEditando({
                    ...editando,
                    criterio_tipo: e.target.value as MedalhaDef["criterio_tipo"],
                  })
                }
              >
                {TIPOS_CRITERIO.map((t) => (
                  <option key={t} value={t}>
                    {ROTULO_CRITERIO[t]}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              Quantidade
              <input
                className={campo}
                type="number"
                min={1}
                max={100000}
                disabled={manual}
                value={editando.criterio_valor}
                onChange={(e) =>
                  setEditando({ ...editando, criterio_valor: Math.max(1, Number(e.target.value)) })
                }
              />
            </label>
            <label className="text-sm">
              Para quem
              <select
                className={campo}
                value={editando.perfil}
                onChange={(e) =>
                  setEditando({ ...editando, perfil: e.target.value as MedalhaDef["perfil"] })
                }
              >
                {PERFIS_DE_MEDALHA.map((p) => (
                  <option key={p} value={p}>
                    {ROTULO_PERFIL[p]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-sm">
              Ícone
              <select
                className={campo}
                value={editando.icone}
                onChange={(e) => setEditando({ ...editando, icone: e.target.value })}
              >
                {ICONES_DE_MEDALHA.map((i) => (
                  <option key={i} value={i}>
                    {i}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              GÁS de recompensa
              <input
                className={campo}
                type="number"
                min={0}
                max={1000}
                value={editando.gas_recompensa}
                onChange={(e) =>
                  setEditando({ ...editando, gas_recompensa: Math.max(0, Number(e.target.value)) })
                }
              />
            </label>
            <label className="text-sm">
              Ordem
              <input
                className={campo}
                type="number"
                min={0}
                max={10000}
                value={editando.ordem}
                onChange={(e) => setEditando({ ...editando, ordem: Number(e.target.value) })}
              />
            </label>
          </div>
          <label className="text-sm">
            Imagem própria (opcional: https://… ou /caminho). Sem ela, o emblema padrão é desenhado.
            <input
              className={campo}
              value={editando.imagem ?? ""}
              onChange={(e) => setEditando({ ...editando, imagem: e.target.value || null })}
              placeholder="https://"
            />
          </label>
          <div className="flex items-center gap-3">
            <MedalhaEmblema
              icone={editando.icone}
              imagem={imagemSegura(editando.imagem)}
              raridade={editando.raridade}
              conquistada
              tamanho="md"
            />
            <p className="text-xs text-muted-foreground">
              {textoDoCriterio(editando.criterio_tipo, editando.criterio_valor)}
            </p>
          </div>
          <div className="flex gap-2">
            <Button type="submit" disabled={salvar.isPending}>
              {salvar.isPending ? "Salvando..." : "Salvar medalha"}
            </Button>
            <Button type="button" variant="outline" onClick={() => setEditando(null)}>
              Cancelar
            </Button>
          </div>
        </form>
      )}

      <ul className="mt-4 divide-y divide-border">
        {medalhas.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center gap-3 py-3">
            <MedalhaEmblema
              icone={m.icone}
              imagem={imagemSegura(m.imagem)}
              raridade={m.raridade}
              conquistada={m.ativa}
              tamanho="sm"
            />
            <div className="min-w-0 flex-1">
              <p
                className={`text-sm font-medium ${m.ativa ? "" : "text-muted-foreground line-through"}`}
              >
                {m.nome}
              </p>
              <p className="text-xs text-muted-foreground">
                {textoDoCriterio(m.criterio_tipo, m.criterio_valor)} · {ROTULO_RARIDADE[m.raridade]}{" "}
                · {ROTULO_PERFIL[m.perfil]} ·{" "}
                {m.gas_recompensa > 0 ? `${m.gas_recompensa} GÁS` : "sem GÁS"}
              </p>
            </div>
            <Button size="sm" variant="outline" onClick={() => setEditando({ ...m })}>
              Editar
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={ativar.isPending}
              onClick={() => ativar.mutate(m)}
            >
              {m.ativa ? "Desativar" : "Ativar"}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Medalhas do Quest na administração: catálogo, concessão manual e as conquistas mais recentes. Some com aviso se a migration não foi aplicada. */
export function MedalhasAdmin() {
  const { data, isPending, isError } = useQuery({
    queryKey: ["quest-admin", "medalhas"],
    queryFn: async () => {
      const [medalhas, conquistas] = await Promise.all([
        db.from("quest_medalhas").select("*").order("ordem").order("nome"),
        db
          .from("quest_conquistas")
          .select("id, origem, conquistada_em, students(full_name), quest_medalhas(nome)")
          .order("conquistada_em", { ascending: false })
          .limit(40),
      ]);
      for (const r of [medalhas, conquistas]) if (r.error) throw r.error;
      return {
        medalhas: (medalhas.data ?? []) as MedalhaDef[],
        conquistas: (conquistas.data ?? []) as Conquista[],
      };
    },
  });

  if (isPending && !isError) return <Skeleton className="h-48 w-full" />;
  if (isError || !data) {
    return (
      <section className="rounded-lg border border-dashed border-border bg-card p-5">
        <h2 className="font-display text-xl">Medalhas</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          As medalhas ainda não foram ativadas. Aplique a migration 20261205120000_quest_medalhas no
          banco para liberar esta área.
        </p>
      </section>
    );
  }
  return (
    <>
      <CatalogoCard medalhas={data.medalhas} />
      <ConcederCard medalhas={data.medalhas} />
      <section className="rounded-lg border border-border bg-card p-5">
        <h2 className="font-display text-xl">Conquistas recentes</h2>
        {data.conquistas.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">Nenhuma medalha conquistada ainda.</p>
        ) : (
          <ul className="mt-3 divide-y divide-border">
            {data.conquistas.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="min-w-0 truncate">
                  {c.students?.full_name ?? "Aluno"}{" "}
                  <span className="text-muted-foreground">
                    · {c.quest_medalhas?.nome ?? "Medalha"}
                  </span>
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {c.origem === "manual" ? "concedida pela equipe" : "automática"}
                </span>
                <span className="num shrink-0 text-xs text-muted-foreground">
                  {dateBR(c.conquistada_em.slice(0, 10))}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
