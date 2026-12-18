import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Loader2, Save, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { AppShell, PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";
import { BELTS, BELT_SWATCH, beltLabel, type Belt } from "@/lib/checkmat";
import { proximaFaixa } from "@/lib/frequencia/evolucao";
import { lerRegraGraduacao } from "@/lib/frequencia/formularios";

export const Route = createFileRoute("/_authenticated/_admin/regras-graduacao")({
  head: () => ({
    meta: [
      { title: "Regras de faixa — Progressive BJJ" },
      {
        name: "description",
        content: "Aulas e tempo mínimo para o aluno ficar pronto para a próxima faixa.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: RegrasGraduacaoPage,
});

type Campos = Record<Belt, { aulas: string; meses: string }>;

const VAZIO = BELTS.reduce((acc, b) => {
  acc[b.value] = { aulas: "0", meses: "0" };
  return acc;
}, {} as Campos);

function RegrasGraduacaoPage() {
  const qc = useQueryClient();
  const [campos, setCampos] = useState<Campos>(VAZIO);

  const { data, isLoading } = useQuery({
    queryKey: ["graduation-rules"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("graduation_rules")
        .select("belt, aulas_para_proxima, meses_minimos");
      if (error) throw error;
      return data ?? [];
    },
  });

  useEffect(() => {
    if (!data) return;
    const proximo = { ...VAZIO };
    for (const r of data) {
      proximo[r.belt] = { aulas: String(r.aulas_para_proxima), meses: String(r.meses_minimos) };
    }
    setCampos(proximo);
  }, [data]);

  const salvar = useMutation({
    mutationFn: async () => {
      const linhas: Array<{ belt: Belt; aulas_para_proxima: number; meses_minimos: number }> = [];
      for (const { value: belt, label } of BELTS) {
        const lido = lerRegraGraduacao(campos[belt]);
        if (!lido.ok) throw new Error(`Faixa ${label.toLowerCase()}: ${lido.erro}`);
        linhas.push({ belt, ...lido.valor });
      }
      const { error } = await supabase
        .from("graduation_rules")
        .upsert(linhas, { onConflict: "academia_id,belt" });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Regras salvas.");
      void qc.invalidateQueries({ queryKey: ["graduation-rules"] });
      void qc.invalidateQueries({ queryKey: ["minha-evolucao"] });
      void qc.invalidateQueries({ queryKey: ["student"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const atualizar = (belt: Belt, campo: "aulas" | "meses", valor: string) =>
    setCampos((atual) => ({ ...atual, [belt]: { ...atual[belt], [campo]: valor } }));

  return (
    <AppShell>
      <PageHeader
        title="Regras de faixa"
        description="Quantas aulas, a partir da última graduação, e quantos meses mínimos o aluno precisa para ficar pronto para a próxima faixa."
      />

      <div className="mb-6 flex items-start gap-3 rounded-lg border border-warning/30 bg-warning/10 p-4 text-sm">
        <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
        <p>
          Os valores iniciais são <strong>provisórios</strong>: foram colocados só para a barra de
          progresso funcionar. Ajuste para o currículo da Progressive. Com <strong>0 aulas</strong>{" "}
          a faixa fica sem meta e o aluno vê apenas as presenças.
        </p>
      </div>

      {isLoading ? (
        <Skeleton className="h-96 w-full" />
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            salvar.mutate();
          }}
        >
          <div className="overflow-x-auto rounded-lg border border-border bg-card">
            <table className="w-full min-w-[34rem] text-sm">
              <thead>
                <tr className="border-b border-border text-left">
                  <th className="eyebrow px-4 py-3 text-muted-foreground">Faixa atual</th>
                  <th className="eyebrow px-4 py-3 text-muted-foreground">Próxima faixa</th>
                  <th className="eyebrow px-4 py-3 text-muted-foreground">Aulas para a próxima</th>
                  <th className="eyebrow px-4 py-3 text-muted-foreground">Meses mínimos</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {BELTS.map(({ value: belt, label }) => {
                  const proxima = proximaFaixa(belt);
                  return (
                    <tr key={belt}>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-2 font-medium">
                          <span
                            className="h-5 w-2 rounded-full border border-border"
                            style={{ background: BELT_SWATCH[belt] }}
                            aria-hidden
                          />
                          {label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {proxima ? beltLabel(proxima) : "Última faixa"}
                      </td>
                      <td className="px-4 py-3">
                        <Input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          step={1}
                          className="w-28"
                          aria-label={`Aulas para a próxima faixa, faixa ${label.toLowerCase()}`}
                          value={campos[belt].aulas}
                          disabled={!proxima}
                          onChange={(e) => atualizar(belt, "aulas", e.target.value)}
                        />
                      </td>
                      <td className="px-4 py-3">
                        <Input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          step={1}
                          className="w-28"
                          aria-label={`Meses mínimos, faixa ${label.toLowerCase()}`}
                          value={campos[belt].meses}
                          disabled={!proxima}
                          onChange={(e) => atualizar(belt, "meses", e.target.value)}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-5">
            <Button type="submit" disabled={salvar.isPending}>
              {salvar.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Save className="mr-2 h-4 w-4" />
              )}
              Salvar regras
            </Button>
          </div>
        </form>
      )}
    </AppShell>
  );
}
