import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import {
  AJUSTE_MAXIMO,
  MENSAGEM_DO_AJUSTE,
  MOTIVO_MAXIMO,
  MOTIVO_MINIMO,
} from "@/lib/quest-ajuste";
import { ajustarGasFn } from "@/services/quest-admin.functions";

/* eslint-disable @typescript-eslint/no-explicit-any */
const db = supabase as unknown as {
  from: (t: string) => any;
  rpc: (n: string, a?: Record<string, unknown>) => PromiseLike<{ data: any; error: any }>;
};
/* eslint-enable @typescript-eslint/no-explicit-any */

const campo =
  "h-9 w-full rounded-md border border-border bg-background px-3 text-sm outline-none focus:border-primary";
const quando = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  });

interface AjusteRecente {
  ocorreu_em: string;
  ator_nome: string | null;
  aluno_nome: string | null;
  resumo: string;
}

/**
 * Ajuste manual de GÁS: corrige um saldo (para mais ou para menos) com motivo obrigatório. Entra no extrato do aluno (origem "ajuste") e na
 * auditoria, com quem fez e por quê. Limite de 1000 por ajuste e o saldo nunca fica negativo.
 */
export function AjusteDeGasAdmin() {
  const qc = useQueryClient();
  const ajustar = useServerFn(ajustarGasFn);
  const [busca, setBusca] = useState("");
  const [aluno, setAluno] = useState<{ id: string; nome: string } | null>(null);
  const [quantidade, setQuantidade] = useState("");
  const [motivo, setMotivo] = useState("");

  const alunos = useQuery({
    queryKey: ["quest-admin", "ajuste-alunos", busca.trim()],
    enabled: busca.trim().length >= 2 && !aluno,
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

  const recentes = useQuery({
    queryKey: ["quest-admin", "ajustes-recentes"],
    queryFn: async () => {
      const { data, error } = await db.rpc("quest_auditoria_geral", {
        _limite: 10,
        _categoria: "ajuste_gas",
      });
      if (error) throw error;
      return ((data ?? []) as AjusteRecente[])
        .sort((a, b) => b.ocorreu_em.localeCompare(a.ocorreu_em))
        .slice(0, 10);
    },
  });

  const q = Number(quantidade);
  const quantidadeOk =
    quantidade.trim() !== "" && Number.isInteger(q) && q !== 0 && Math.abs(q) <= AJUSTE_MAXIMO;
  const motivoOk = motivo.trim().length >= MOTIVO_MINIMO;

  const enviar = useMutation({
    mutationFn: () =>
      ajustar({ data: { studentId: aluno!.id, quantidade: q, motivo: motivo.trim() } }),
    onSuccess: (r) => {
      if (r.ok) {
        toast.success(`Ajuste de ${q > 0 ? "+" : ""}${q} GÁS registrado para ${aluno!.nome}.`);
        setQuantidade("");
        setMotivo("");
        void qc.invalidateQueries({ queryKey: ["quest-admin", "ajustes-recentes"] });
        void qc.invalidateQueries({ queryKey: ["quest-admin", "auditoria"] });
      } else toast.error(MENSAGEM_DO_AJUSTE[r.motivo]);
    },
    onError: (e: Error) => toast.error(e.message || "Não foi possível ajustar agora."),
  });

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-border bg-card p-5">
        <h2 className="font-display text-xl">Ajustar GÁS de um aluno</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Use só para corrigir erros. O ajuste aparece no extrato do aluno e na auditoria, com o seu
          nome e o motivo. Limite de {AJUSTE_MAXIMO} por ajuste; o saldo nunca fica negativo.
        </p>

        <div className="mt-4 grid gap-3">
          <label className="text-sm">
            Aluno (digite 2 letras ou mais)
            <input
              className={campo}
              value={aluno ? aluno.nome : busca}
              onChange={(e) => {
                setAluno(null);
                setBusca(e.target.value);
              }}
              placeholder="Nome do aluno"
            />
          </label>
          {!aluno && busca.trim().length >= 2 && (
            <ul className="max-h-48 divide-y divide-border overflow-auto rounded-md border border-border">
              {alunos.isPending ? (
                <li className="p-2 text-sm text-muted-foreground">Buscando…</li>
              ) : (alunos.data ?? []).length === 0 ? (
                <li className="p-2 text-sm text-muted-foreground">Nenhum aluno encontrado.</li>
              ) : (
                (alunos.data ?? []).map((a) => (
                  <li key={a.id}>
                    <button
                      type="button"
                      className="w-full px-3 py-2 text-left text-sm hover:bg-muted"
                      onClick={() => setAluno({ id: a.id, nome: a.full_name })}
                    >
                      {a.full_name}
                    </button>
                  </li>
                ))
              )}
            </ul>
          )}

          <label className="text-sm">
            Quantidade (positiva soma, negativa tira)
            <input
              className={campo}
              type="number"
              inputMode="numeric"
              min={-AJUSTE_MAXIMO}
              max={AJUSTE_MAXIMO}
              value={quantidade}
              onChange={(e) => setQuantidade(e.target.value)}
              placeholder="Ex.: 20 ou -10"
            />
          </label>
          <label className="text-sm">
            Motivo (obrigatório, fica na auditoria)
            <textarea
              className={`${campo} h-20 py-2`}
              maxLength={MOTIVO_MAXIMO}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Ex.: presença do sábado não foi registrada pelo terminal"
            />
            <span className="text-[11px] text-muted-foreground">
              {motivo.trim().length}/{MOTIVO_MAXIMO} · mínimo {MOTIVO_MINIMO} letras
            </span>
          </label>
        </div>

        <Button
          className="mt-4"
          disabled={!aluno || !quantidadeOk || !motivoOk || enviar.isPending}
          onClick={() => enviar.mutate()}
        >
          {enviar.isPending ? "Ajustando..." : "Registrar ajuste"}
        </Button>
      </section>

      <section className="rounded-lg border border-border bg-card p-5">
        <h2 className="font-display text-xl">Ajustes recentes</h2>
        {recentes.isError ? (
          <p className="mt-2 text-sm text-muted-foreground">
            A consulta aparece depois que a migration 20261205160000_quest_admin for aplicada.
          </p>
        ) : (recentes.data ?? []).length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">Nenhum ajuste ainda.</p>
        ) : (
          <ul className="mt-3 divide-y divide-border">
            {(recentes.data ?? []).map((a, i) => (
              <li key={`${a.ocorreu_em}-${i}`} className="py-2 text-sm">
                <p>
                  <strong>{a.aluno_nome ?? "Aluno"}</strong>{" "}
                  <span className="text-muted-foreground">· {a.resumo}</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  {quando(a.ocorreu_em)} · por {a.ator_nome ?? "administração"}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
