import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";
import { dateBR } from "@/lib/format";
import {
  codigoDoNome,
  ICONES_DE_ITEM,
  ROTULO_SLOT,
  SLOTS,
  type CategoriaDeBau,
  type ItemDef,
} from "@/lib/quest-baus";
import { imagemSegura, RARIDADES, ROTULO_RARIDADE } from "@/lib/quest-medalhas";
import { concederBauFn } from "@/services/quest-baus.functions";
import { BauIcone } from "./BauIcone";
import { FrenzyPersonalizado } from "./FrenzyPersonalizado";
import { MedalhaEmblema } from "./MedalhaEmblema";

// As tabelas do Quest ainda não estão em `types.ts` (gerado): a administração acessa pela regra de linha (RLS: só admin escreve).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as unknown as { from: (t: string) => any };

const campo =
  "h-9 w-full rounded-md border border-border bg-background px-3 text-sm outline-none focus:border-primary";
const CHAVE = ["quest-admin", "baus"];

interface Abertura {
  id: string;
  aberto_em: string;
  gas_consolo: number;
  students: { full_name: string } | null;
  quest_bau_categorias: { nome: string } | null;
  quest_itens: { nome: string } | null;
}
interface Peso {
  categoria_id: string;
  item_id: string;
  peso: number;
}

type EdicaoCategoria = Omit<CategoriaDeBau, "id" | "codigo"> & { id?: string };
const NOVA_CATEGORIA: EdicaoCategoria = {
  nome: "",
  raridade: "bronze",
  intervalo_gas: 100,
  max_guardados: 5,
  gas_consolo: 10,
  ativa: true,
  ordem: 100,
};

function CategoriasCard({ categorias }: { categorias: CategoriaDeBau[] }) {
  const qc = useQueryClient();
  const [editando, setEditando] = useState<EdicaoCategoria | null>(null);
  const invalidar = () => qc.invalidateQueries({ queryKey: CHAVE });

  const salvar = useMutation({
    mutationFn: async () => {
      if (!editando) return;
      const { id, ...resto } = editando;
      if (resto.intervalo_gas !== null && resto.intervalo_gas < 10)
        throw new Error(
          "O intervalo de GÁS precisa ser de pelo menos 10 (ou vazio para só a equipe conceder).",
        );
      const linha = { ...resto, nome: resto.nome.trim(), updated_at: new Date().toISOString() };
      if (id) {
        const { error } = await db.from("quest_bau_categorias").update(linha).eq("id", id);
        if (error) throw error;
      } else {
        const { error } = await db.from("quest_bau_categorias").insert({
          ...linha,
          codigo: codigoDoNome(linha.nome) || `bau-${Date.now().toString(36)}`,
        });
        if (error)
          throw new Error(
            error.code === "23505" ? "Já existe um baú com esse nome." : error.message,
          );
      }
    },
    onSuccess: () => {
      toast.success("Baú salvo.");
      setEditando(null);
      void invalidar();
    },
    onError: (e: Error) => toast.error(e.message || "Não foi possível salvar o baú."),
  });
  const ativar = useMutation({
    mutationFn: async (c: CategoriaDeBau) => {
      const { error } = await db
        .from("quest_bau_categorias")
        .update({ ativa: !c.ativa, updated_at: new Date().toISOString() })
        .eq("id", c.id);
      if (error) throw error;
    },
    onSuccess: () => void invalidar(),
    onError: (e: Error) => toast.error(e.message || "Não foi possível alterar."),
  });

  return (
    <section className="rounded-lg border border-border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-xl">Baús</h2>
        <Button size="sm" onClick={() => setEditando({ ...NOVA_CATEGORIA })}>
          Novo baú
        </Button>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        Baús são liberados por marcos de GÁS acumulado e não gastam GÁS. Intervalo vazio = só a
        equipe concede.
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
              Raridade (cor do baú)
              <select
                className={campo}
                value={editando.raridade}
                onChange={(e) =>
                  setEditando({
                    ...editando,
                    raridade: e.target.value as CategoriaDeBau["raridade"],
                  })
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
          <div className="grid gap-3 sm:grid-cols-4">
            <label className="text-sm">
              GÁS entre baús
              <input
                className={campo}
                type="number"
                min={10}
                max={100000}
                placeholder="só equipe"
                value={editando.intervalo_gas ?? ""}
                onChange={(e) =>
                  setEditando({
                    ...editando,
                    intervalo_gas: e.target.value === "" ? null : Number(e.target.value),
                  })
                }
              />
            </label>
            <label className="text-sm">
              Máx. guardados
              <input
                className={campo}
                type="number"
                min={1}
                max={50}
                value={editando.max_guardados}
                onChange={(e) =>
                  setEditando({ ...editando, max_guardados: Math.max(1, Number(e.target.value)) })
                }
              />
            </label>
            <label className="text-sm">
              Bônus se já tem tudo
              <input
                className={campo}
                type="number"
                min={0}
                max={1000}
                value={editando.gas_consolo}
                onChange={(e) =>
                  setEditando({ ...editando, gas_consolo: Math.max(0, Number(e.target.value)) })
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
          <div className="flex gap-2">
            <Button type="submit" disabled={salvar.isPending}>
              {salvar.isPending ? "Salvando..." : "Salvar baú"}
            </Button>
            <Button type="button" variant="outline" onClick={() => setEditando(null)}>
              Cancelar
            </Button>
          </div>
        </form>
      )}

      <ul className="mt-4 divide-y divide-border">
        {categorias.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-3 py-3">
            <BauIcone
              raridade={c.raridade}
              className={`h-10 w-12 ${c.ativa ? "" : "opacity-40 grayscale"}`}
            />
            <div className="min-w-0 flex-1">
              <p
                className={`text-sm font-medium ${c.ativa ? "" : "text-muted-foreground line-through"}`}
              >
                {c.nome}
              </p>
              <p className="text-xs text-muted-foreground">
                {c.intervalo_gas ? `a cada ${c.intervalo_gas} GÁS` : "só a equipe concede"} · até{" "}
                {c.max_guardados} guardados · bônus {c.gas_consolo} GÁS
              </p>
            </div>
            <Button size="sm" variant="outline" onClick={() => setEditando({ ...c })}>
              Editar
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={ativar.isPending}
              onClick={() => ativar.mutate(c)}
            >
              {c.ativa ? "Desativar" : "Ativar"}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

type EdicaoItem = Omit<ItemDef, "id" | "codigo"> & { id?: string; codigo?: string };
const NOVO_ITEM: EdicaoItem = {
  nome: "",
  slot: "chapeu",
  raridade: "bronze",
  icone: "star",
  imagem: null,
  camada_imagem: null,
  ativo: true,
  ordem: 100,
};

function ItensCard({ itens }: { itens: ItemDef[] }) {
  const qc = useQueryClient();
  const [editando, setEditando] = useState<EdicaoItem | null>(null);
  const invalidar = () => qc.invalidateQueries({ queryKey: CHAVE });

  const salvar = useMutation({
    mutationFn: async () => {
      if (!editando) return;
      const { id, codigo: _codigo, ...resto } = editando;
      const imagem = resto.imagem ? imagemSegura(resto.imagem) : null;
      if (resto.imagem && !imagem)
        throw new Error("A imagem precisa começar com https:// ou com /.");
      const camada = resto.camada_imagem ? imagemSegura(resto.camada_imagem) : null;
      if (resto.camada_imagem && !camada)
        throw new Error("A imagem da camada precisa começar com https:// ou com /.");
      const linha = {
        ...resto,
        nome: resto.nome.trim(),
        imagem,
        camada_imagem: camada,
        updated_at: new Date().toISOString(),
      };
      if (id) {
        const { error } = await db.from("quest_itens").update(linha).eq("id", id);
        if (error) throw error;
      } else {
        const { error } = await db.from("quest_itens").insert({
          ...linha,
          codigo: codigoDoNome(linha.nome) || `item-${Date.now().toString(36)}`,
        });
        if (error)
          throw new Error(
            error.code === "23505" ? "Já existe um item com esse nome." : error.message,
          );
      }
    },
    onSuccess: () => {
      toast.success("Item salvo. Lembre de colocá-lo nos baús em “Quem sai de cada baú”.");
      setEditando(null);
      void invalidar();
    },
    onError: (e: Error) => toast.error(e.message || "Não foi possível salvar o item."),
  });
  const ativar = useMutation({
    mutationFn: async (i: ItemDef) => {
      const { error } = await db
        .from("quest_itens")
        .update({ ativo: !i.ativo, updated_at: new Date().toISOString() })
        .eq("id", i.id);
      if (error) throw error;
    },
    onSuccess: () => void invalidar(),
    onError: (e: Error) => toast.error(e.message || "Não foi possível alterar."),
  });

  return (
    <section className="rounded-lg border border-border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-xl">Itens da coleção</h2>
        <Button size="sm" onClick={() => setEditando({ ...NOVO_ITEM })}>
          Novo item
        </Button>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        Itens são enfeites do Flowzinho e nunca mudam faixa, grau ou graduação.
      </p>

      {editando && (
        <form
          className="mt-4 grid gap-3 rounded-md border border-border p-4"
          onSubmit={(e) => {
            e.preventDefault();
            salvar.mutate();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-sm sm:col-span-1">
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
              Tipo
              <select
                className={campo}
                value={editando.slot}
                onChange={(e) =>
                  setEditando({ ...editando, slot: e.target.value as ItemDef["slot"] })
                }
              >
                {SLOTS.map((s) => (
                  <option key={s} value={s}>
                    {ROTULO_SLOT[s]}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              Raridade
              <select
                className={campo}
                value={editando.raridade}
                onChange={(e) =>
                  setEditando({ ...editando, raridade: e.target.value as ItemDef["raridade"] })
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
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-sm">
              Ícone
              <select
                className={campo}
                value={editando.icone}
                onChange={(e) => setEditando({ ...editando, icone: e.target.value })}
              >
                {ICONES_DE_ITEM.map((i) => (
                  <option key={i} value={i}>
                    {i}
                  </option>
                ))}
              </select>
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
            <label className="text-sm">
              Imagem própria (opcional)
              <input
                className={campo}
                placeholder="https://… ou /caminho"
                value={editando.imagem ?? ""}
                onChange={(e) => setEditando({ ...editando, imagem: e.target.value || null })}
              />
            </label>
          </div>
          <label className="text-sm">
            Imagem da camada no Flowzinho (opcional): PNG transparente de 441×720, no mesmo quadro do
            Flowzinho. Sem ela, o item usa o desenho do aplicativo.
            <input
              className={campo}
              placeholder="https://… ou /caminho"
              value={editando.camada_imagem ?? ""}
              onChange={(e) => setEditando({ ...editando, camada_imagem: e.target.value || null })}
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
            <div className="w-24 shrink-0" aria-label="Prévia do item no Flowzinho">
              <FrenzyPersonalizado
                faixa="azul"
                grau={1}
                itens={[
                  {
                    id: "previa",
                    codigo: editando.codigo ?? codigoDoNome(editando.nome),
                    slot: editando.slot,
                    camada: imagemSegura(editando.camada_imagem),
                    raridade: editando.raridade,
                  },
                ]}
              />
            </div>
            <div className="flex gap-2">
              <Button type="submit" disabled={salvar.isPending}>
                {salvar.isPending ? "Salvando..." : "Salvar item"}
              </Button>
              <Button type="button" variant="outline" onClick={() => setEditando(null)}>
                Cancelar
              </Button>
            </div>
          </div>
        </form>
      )}

      <ul className="mt-4 divide-y divide-border">
        {itens.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center gap-3 py-2.5">
            <MedalhaEmblema
              icone={i.icone}
              imagem={imagemSegura(i.imagem)}
              raridade={i.raridade}
              conquistada={i.ativo}
              tamanho="sm"
            />
            <div className="min-w-0 flex-1">
              <p
                className={`text-sm font-medium ${i.ativo ? "" : "text-muted-foreground line-through"}`}
              >
                {i.nome}
              </p>
              <p className="text-xs text-muted-foreground">
                {ROTULO_SLOT[i.slot]} · {ROTULO_RARIDADE[i.raridade]}
              </p>
            </div>
            <Button size="sm" variant="outline" onClick={() => setEditando({ ...i })}>
              Editar
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={ativar.isPending}
              onClick={() => ativar.mutate(i)}
            >
              {i.ativo ? "Desativar" : "Ativar"}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function PesosCard({
  categorias,
  itens,
  pesos,
}: {
  categorias: CategoriaDeBau[];
  itens: ItemDef[];
  pesos: Peso[];
}) {
  const qc = useQueryClient();
  const [catId, setCatId] = useState("");
  const [valores, setValores] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!catId) return;
    setValores(
      Object.fromEntries(
        pesos.filter((p) => p.categoria_id === catId).map((p) => [p.item_id, p.peso]),
      ),
    );
  }, [catId, pesos]);

  const salvar = useMutation({
    mutationFn: async () => {
      const linhas = itens.map((i) => ({
        categoria_id: catId,
        item_id: i.id,
        peso: Math.max(0, Math.min(1000, Math.floor(valores[i.id] ?? 0))),
      }));
      const { error } = await db
        .from("quest_bau_itens")
        .upsert(linhas, { onConflict: "categoria_id,item_id" });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Chances salvas.");
      void qc.invalidateQueries({ queryKey: CHAVE });
    },
    onError: (e: Error) => toast.error(e.message || "Não foi possível salvar."),
  });

  const total = itens.filter((i) => i.ativo).reduce((s, i) => s + (valores[i.id] ?? 0), 0);
  return (
    <section className="rounded-lg border border-border bg-card p-5">
      <h2 className="font-display text-xl">Quem sai de cada baú</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Peso maior = mais chance. Peso 0 tira o item do baú. O aluno nunca recebe o mesmo item duas
        vezes.
      </p>
      <label className="mt-3 block text-sm">
        Baú
        <select className={campo} value={catId} onChange={(e) => setCatId(e.target.value)}>
          <option value="">Escolha…</option>
          {categorias.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
        </select>
      </label>
      {catId && (
        <>
          <ul className="mt-3 divide-y divide-border">
            {itens.map((i) => {
              const peso = valores[i.id] ?? 0;
              return (
                <li key={i.id} className="flex items-center gap-3 py-2 text-sm">
                  <span
                    className={`min-w-0 flex-1 truncate ${i.ativo ? "" : "text-muted-foreground line-through"}`}
                  >
                    {i.nome}{" "}
                    <span className="text-xs text-muted-foreground">
                      · {ROTULO_RARIDADE[i.raridade]}
                    </span>
                  </span>
                  <span className="num w-12 shrink-0 text-right text-xs text-muted-foreground">
                    {i.ativo && total > 0 ? `${Math.round((peso / total) * 100)}%` : "—"}
                  </span>
                  <input
                    aria-label={`Peso de ${i.nome}`}
                    className="h-9 w-20 rounded-md border border-border bg-background px-2 text-sm"
                    type="number"
                    min={0}
                    max={1000}
                    value={peso}
                    onChange={(e) => setValores({ ...valores, [i.id]: Number(e.target.value) })}
                  />
                </li>
              );
            })}
          </ul>
          <Button className="mt-4" disabled={salvar.isPending} onClick={() => salvar.mutate()}>
            {salvar.isPending ? "Salvando..." : "Salvar chances"}
          </Button>
        </>
      )}
    </section>
  );
}

function ConcederCard({ categorias }: { categorias: CategoriaDeBau[] }) {
  const qc = useQueryClient();
  const conceder = useServerFn(concederBauFn);
  const [busca, setBusca] = useState("");
  const [alunoId, setAlunoId] = useState("");
  const [catId, setCatId] = useState("");

  const alunos = useQuery({
    queryKey: ["quest-admin", "baus-alunos", busca.trim()],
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
    mutationFn: () => conceder({ data: { studentId: alunoId, categoriaId: catId } }),
    onSuccess: (r) => {
      if (r.ok) toast.success(`${r.categoria} concedido.`);
      else
        toast.error(
          r.motivo === "categoria_inativa"
            ? "Esse baú está desativado."
            : "Não encontrei o aluno ou o baú.",
        );
      void qc.invalidateQueries({ queryKey: CHAVE });
    },
    onError: (e: Error) => toast.error(e.message || "Não foi possível conceder."),
  });

  return (
    <section className="rounded-lg border border-border bg-card p-5">
      <h2 className="font-display text-xl">Conceder baú</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Cada clique concede UM baú (ex.: Baú Especial de um evento). Fica registrado quem concedeu.
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-sm">
          Baú
          <select className={campo} value={catId} onChange={(e) => setCatId(e.target.value)}>
            <option value="">Escolha…</option>
            {categorias
              .filter((c) => c.ativa)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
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
        disabled={!alunoId || !catId || enviar.isPending}
        onClick={() => enviar.mutate()}
      >
        {enviar.isPending ? "Concedendo..." : "Conceder baú"}
      </Button>
    </section>
  );
}

/** Baús do Quest na administração: categorias, itens, chances de cada baú, concessão manual e as aberturas recentes. */
export function BausAdmin() {
  const { data, isPending, isError } = useQuery({
    queryKey: CHAVE,
    queryFn: async () => {
      const [cats, itens, pesos, aberturas] = await Promise.all([
        db.from("quest_bau_categorias").select("*").order("ordem"),
        db.from("quest_itens").select("*").order("ordem"),
        db.from("quest_bau_itens").select("categoria_id, item_id, peso"),
        db
          .from("quest_baus")
          .select(
            "id, aberto_em, gas_consolo, students(full_name), quest_bau_categorias(nome), quest_itens(nome)",
          )
          .not("aberto_em", "is", null)
          .order("aberto_em", { ascending: false })
          .limit(40),
      ]);
      for (const r of [cats, itens, pesos, aberturas]) if (r.error) throw r.error;
      return {
        categorias: (cats.data ?? []) as CategoriaDeBau[],
        itens: (itens.data ?? []) as ItemDef[],
        pesos: (pesos.data ?? []) as Peso[],
        aberturas: (aberturas.data ?? []) as Abertura[],
      };
    },
  });

  if (isPending && !isError) return <Skeleton className="h-48 w-full" />;
  if (isError || !data) {
    return (
      <section className="rounded-lg border border-dashed border-border bg-card p-5">
        <h2 className="font-display text-xl">Baús</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Os baús ainda não foram ativados. Aplique a migration 20261205130000_quest_baus no banco
          para liberar esta área.
        </p>
      </section>
    );
  }
  return (
    <>
      <CategoriasCard categorias={data.categorias} />
      <ItensCard itens={data.itens} />
      <PesosCard categorias={data.categorias} itens={data.itens} pesos={data.pesos} />
      <ConcederCard categorias={data.categorias} />
      <section className="rounded-lg border border-border bg-card p-5">
        <h2 className="font-display text-xl">Baús abertos recentemente</h2>
        {data.aberturas.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">Nenhum baú aberto ainda.</p>
        ) : (
          <ul className="mt-3 divide-y divide-border">
            {data.aberturas.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="min-w-0 truncate">
                  {a.students?.full_name ?? "Aluno"}{" "}
                  <span className="text-muted-foreground">
                    · {a.quest_bau_categorias?.nome ?? "Baú"}
                  </span>
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {a.quest_itens?.nome ?? `+${a.gas_consolo} GÁS de bônus`}
                </span>
                <span className="num shrink-0 text-xs text-muted-foreground">
                  {dateBR(a.aberto_em.slice(0, 10))}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
