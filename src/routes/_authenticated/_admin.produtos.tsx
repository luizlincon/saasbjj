import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { Pencil, Plus, Receipt } from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { brtParts } from "@/lib/brt";
import { STUDENT_STATUS, type StudentStatus } from "@/lib/checkmat";
import { money } from "@/lib/format";
import {
  LIMITE_ALUNOS_POR_LOTE,
  dataBR,
  lerValor,
  rotuloStatusCobranca,
  totalDoLote,
  validarCobrancaEmMassa,
  type StatusCobrancaAluno,
} from "@/lib/produtos/lote";
import {
  alternarTodos,
  contarPorStatus,
  filtrarPorNome,
  lerTodasAsPaginas,
} from "@/lib/produtos/lista";
import { cobrarProdutoEmMassaFn } from "@/services/cobranca-avulsa.functions";

export const Route = createFileRoute("/_authenticated/_admin/produtos")({
  head: () => ({
    meta: [
      { title: "Produtos — Progressive BJJ" },
      { name: "description", content: "Catálogo de produtos e cobrança em massa." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ProdutosPage,
});

interface Produto {
  id: string;
  name: string;
  amount: number;
  description: string | null;
  active: boolean;
}

const TOM_STATUS: Record<StatusCobrancaAluno, Tone> = {
  cobrado: "success",
  ja_cobrado: "muted",
  sem_matricula_ativa: "warning",
  sem_cpf: "warning",
  erro: "danger",
};

function ProdutosPage() {
  const qc = useQueryClient();
  const [editando, setEditando] = useState<Produto | "novo" | null>(null);
  const [cobrando, setCobrando] = useState<Produto | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["produtos"],
    queryFn: async () => {
      const { data: linhas, error } = await supabase
        .from("products")
        .select("id, name, amount, description, active")
        .order("name");
      if (error) throw error;
      return (linhas ?? []).map((p) => ({ ...p, amount: Number(p.amount) })) as Produto[];
    },
  });

  const alternarAtivo = useMutation({
    mutationFn: async (p: Produto) => {
      const { error } = await supabase
        .from("products")
        .update({ active: !p.active })
        .eq("id", p.id);
      if (error) throw error;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["produtos"] }),
    onError: () => toast.error("Não foi possível alterar o produto."),
  });

  return (
    <AppShell>
      <PageHeader
        title="Produtos"
        description="Catálogo de itens avulsos (graduação, kimono, camiseta...) e cobrança em massa para os alunos."
        action={
          <Button onClick={() => setEditando("novo")}>
            <Plus className="mr-2 h-4 w-4" /> Novo produto
          </Button>
        }
      />

      {isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : data?.length ? (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-card text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Produto</th>
                <th className="px-4 py-3">Valor</th>
                <th className="px-4 py-3">Ativo</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.map((p) => (
                <tr key={p.id} className={p.active ? "" : "opacity-60"}>
                  <td className="px-4 py-3">
                    <p className="font-medium">{p.name}</p>
                    {p.description && (
                      <p className="text-xs text-muted-foreground">{p.description}</p>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">{money(p.amount)}</td>
                  <td className="px-4 py-3">
                    <Switch
                      aria-label={`${p.active ? "Desativar" : "Ativar"} ${p.name}`}
                      checked={p.active}
                      disabled={alternarAtivo.isPending}
                      onCheckedChange={() => alternarAtivo.mutate(p)}
                    />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="outline" onClick={() => setEditando(p)}>
                        <Pencil className="mr-1.5 h-3.5 w-3.5" /> Editar
                      </Button>
                      <Button size="sm" disabled={!p.active} onClick={() => setCobrando(p)}>
                        <Receipt className="mr-1.5 h-3.5 w-3.5" /> Cobrar em massa
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState
          title="Nenhum produto cadastrado"
          description='Cadastre o que a academia vende por fora da mensalidade, por exemplo "Graduação 2026", e cobre vários alunos de uma vez.'
          action={<Button onClick={() => setEditando("novo")}>Novo produto</Button>}
        />
      )}

      {editando && (
        <FormularioProduto
          produto={editando === "novo" ? null : editando}
          onClose={() => setEditando(null)}
          onSaved={() => {
            setEditando(null);
            void qc.invalidateQueries({ queryKey: ["produtos"] });
          }}
        />
      )}
      {cobrando && <CobrancaEmMassa produto={cobrando} onClose={() => setCobrando(null)} />}
    </AppShell>
  );
}

function FormularioProduto({
  produto,
  onClose,
  onSaved,
}: {
  produto: Produto | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [nome, setNome] = useState(produto?.name ?? "");
  const [valor, setValor] = useState(produto ? String(produto.amount).replace(".", ",") : "");
  const [descricao, setDescricao] = useState(produto?.description ?? "");

  const salvar = useMutation({
    mutationFn: async () => {
      const amount = lerValor(valor);
      if (!nome.trim()) throw new Error("Informe o nome do produto.");
      if (amount === null)
        throw new Error("Informe um valor válido, maior que zero (ex.: 150,00).");
      const campos = { name: nome.trim(), amount, description: descricao.trim() || null };
      const { error } = produto
        ? await supabase.from("products").update(campos).eq("id", produto.id)
        : await supabase.from("products").insert(campos);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Produto salvo.");
      onSaved();
    },
    onError: (e: Error) => toast.error(e.message || "Não foi possível salvar."),
  });

  return (
    <Dialog open onOpenChange={(aberto) => !aberto && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{produto ? "Editar produto" : "Novo produto"}</DialogTitle>
          <DialogDescription>
            Mudar o valor vale para as próximas cobranças; as já geradas não mudam.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <label className="block text-sm">
            <span className="eyebrow mb-1.5 block text-muted-foreground">Nome</span>
            <Input
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Graduação 2026"
            />
          </label>
          <label className="block text-sm">
            <span className="eyebrow mb-1.5 block text-muted-foreground">Valor (R$)</span>
            <Input
              inputMode="decimal"
              value={valor}
              onChange={(e) => setValor(e.target.value)}
              placeholder="150,00"
            />
          </label>
          <label className="block text-sm">
            <span className="eyebrow mb-1.5 block text-muted-foreground">Descrição (opcional)</span>
            <Textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} rows={3} />
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={() => salvar.mutate()} disabled={salvar.isPending}>
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface AlunoLista {
  id: string;
  full_name: string;
  status: StudentStatus;
}

function CobrancaEmMassa({ produto, onClose }: { produto: Produto; onClose: () => void }) {
  const qc = useQueryClient();
  const cobrarFn = useServerFn(cobrarProdutoEmMassaFn);
  const [etapa, setEtapa] = useState<"selecionar" | "confirmar" | "resultado">("selecionar");
  const [busca, setBusca] = useState("");
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [vencimento, setVencimento] = useState(() => brtParts(new Date()).todayISO);

  const alunos = useQuery({
    queryKey: ["alunos-para-cobranca"],
    queryFn: async () => {
      return lerTodasAsPaginas<AlunoLista>(
        (de, ate) =>
          supabase
            .from("students")
            .select("id, full_name, status")
            .in("status", ["ativo", "inadimplente"])
            .order("full_name")
            .order("id")
            .range(de, ate) as unknown as PromiseLike<{
            data: AlunoLista[] | null;
            error: unknown;
          }>,
      );
    },
  });

  const filtrados = useMemo(() => filtrarPorNome(alunos.data ?? [], busca), [alunos.data, busca]);
  const todosMarcados = filtrados.length > 0 && filtrados.every((a) => selecionados.has(a.id));
  const validacao = validarCobrancaEmMassa({ quantidade: selecionados.size, vencimento });

  const cobrar = useMutation({
    mutationFn: () =>
      cobrarFn({
        data: { productId: produto.id, studentIds: [...selecionados], dueDate: vencimento },
      }),
    onSuccess: () => {
      setEtapa("resultado");
      void qc.invalidateQueries({ queryKey: ["inadimplencia"] });
    },
    onError: (e: Error) => {
      toast.error(e.message || "Não foi possível cobrar.");
      setEtapa("selecionar");
    },
  });

  const resultados = cobrar.data?.resultados ?? [];
  const contagem = contarPorStatus(resultados);

  return (
    <Dialog open onOpenChange={(aberto) => !aberto && !cobrar.isPending && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            Cobrar em massa: {produto.name} ({money(produto.amount)})
          </DialogTitle>
          <DialogDescription>
            Gera uma cobrança PIX para cada aluno com matrícula ativa e avisa por WhatsApp e e-mail.
            Menores são cobrados no responsável pagador.
          </DialogDescription>
        </DialogHeader>

        {etapa === "selecionar" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-end gap-3">
              <Input
                aria-label="Buscar aluno"
                className="max-w-xs"
                placeholder="Buscar aluno"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
              />
              <label className="text-sm">
                <span className="eyebrow mb-1.5 block text-muted-foreground">Vencimento</span>
                <Input
                  type="date"
                  min={brtParts(new Date()).todayISO}
                  value={vencimento}
                  onChange={(e) => setVencimento(e.target.value)}
                />
              </label>
            </div>

            {alunos.isLoading ? (
              <Skeleton className="h-48 w-full" />
            ) : filtrados.length ? (
              <div className="max-h-72 overflow-y-auto rounded-lg border border-border">
                <label className="flex cursor-pointer items-center gap-3 border-b border-border bg-card px-4 py-2.5 text-sm font-medium">
                  <Checkbox
                    checked={todosMarcados}
                    onCheckedChange={(v) =>
                      setSelecionados((atual) =>
                        alternarTodos(
                          atual,
                          filtrados.map((a) => a.id),
                          v === true,
                        ),
                      )
                    }
                  />
                  Selecionar todos os filtrados ({filtrados.length})
                </label>
                <ul className="divide-y divide-border">
                  {filtrados.map((a) => (
                    <li key={a.id}>
                      <label className="flex cursor-pointer items-center gap-3 px-4 py-2.5 text-sm">
                        <Checkbox
                          checked={selecionados.has(a.id)}
                          onCheckedChange={(v) =>
                            setSelecionados((atual) => alternarTodos(atual, [a.id], v === true))
                          }
                        />
                        <span className="flex-1">{a.full_name}</span>
                        <StatusPill tone={STUDENT_STATUS[a.status].tone}>
                          {STUDENT_STATUS[a.status].label}
                        </StatusPill>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <EmptyState title="Nenhum aluno encontrado" description="Ajuste a busca." />
            )}

            <p className="text-sm text-muted-foreground">
              {selecionados.size} selecionado(s) (limite de {LIMITE_ALUNOS_POR_LOTE} por lote).
              {!validacao.ok && selecionados.size > 0 && (
                <span className="ml-2 text-destructive">{validacao.mensagem}</span>
              )}
            </p>
            <DialogFooter>
              <Button variant="outline" onClick={onClose}>
                Cancelar
              </Button>
              <Button disabled={!validacao.ok} onClick={() => setEtapa("confirmar")}>
                Continuar
              </Button>
            </DialogFooter>
          </div>
        )}

        {etapa === "confirmar" && (
          <div className="space-y-4">
            <div className="rounded-lg border border-border bg-card p-5">
              <p className="text-sm text-muted-foreground">Confirme a cobrança</p>
              <p className="mt-1 font-display text-2xl">
                {selecionados.size} {selecionados.size === 1 ? "aluno" : "alunos"} ×{" "}
                {money(produto.amount)} = {money(totalDoLote(selecionados.size, produto.amount))}
              </p>
              <p className="mt-2 text-sm text-muted-foreground">
                Produto: {produto.name} · Vencimento: {dataBR(vencimento)}. Quem já foi cobrado por
                este produto (e não cancelado) não é cobrado de novo. Isso cria cobranças reais no
                Asaas e envia avisos.
              </p>
            </div>
            <DialogFooter>
              <Button
                variant="outline"
                disabled={cobrar.isPending}
                onClick={() => setEtapa("selecionar")}
              >
                Voltar
              </Button>
              <Button disabled={cobrar.isPending} onClick={() => cobrar.mutate()}>
                {cobrar.isPending ? "Cobrando..." : "Confirmar e cobrar"}
              </Button>
            </DialogFooter>
          </div>
        )}

        {etapa === "resultado" && (
          <div className="space-y-4">
            <p className="text-sm">
              {Object.entries(contagem)
                .map(
                  ([status, n]) =>
                    `${n} ${rotuloStatusCobranca(status as StatusCobrancaAluno).toLowerCase()}`,
                )
                .join(" · ")}
            </p>
            <div className="max-h-80 overflow-auto rounded-lg border border-border">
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
                        <StatusPill tone={TOM_STATUS[r.status]}>
                          {rotuloStatusCobranca(r.status)}
                        </StatusPill>
                      </td>
                      <td className="px-4 py-2.5 text-muted-foreground">{r.erro ?? ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <DialogFooter>
              <Button onClick={onClose}>Fechar</Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
