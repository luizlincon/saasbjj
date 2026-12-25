import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/AppShell";
import { SeuTetoCalculadora } from "@/components/SeuTetoCalculadora";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/_admin/seu-teto")({
  head: () => ({
    meta: [
      { title: "Seu Teto — FlowFight Academy" },
      {
        name: "description",
        content: "Quanto o seu tatame comporta e quanto ele pode faturar lotado.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SeuTetoPage,
});

/**
 * Pré-preenche com os números reais DA ACADEMIA DO USUÁRIO: filtra por
 * academia_id explicitamente (a RLS sozinha somaria tudo para o dono do SaaS).
 * Mensalidade = soma das matrículas ativas ÷ alunos contados, para o
 * "fatura hoje" não superestimar. Se a leitura falhar, abre com exemplos
 * rotulados como exemplo na tela — nada é inventado como real.
 */
function SeuTetoPage() {
  const { data } = useQuery({
    queryKey: ["seu-teto-iniciais"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) throw new Error("sem sessão");
      // Mesma regra de academia_atual() no banco: vínculo mais antigo.
      const { data: papel, error: erroPapel } = await supabase
        .from("academia_membros" as never)
        .select("academia_id")
        .eq("user_id", userData.user.id)
        .order("criado_em", { ascending: true })
        .limit(1)
        .maybeSingle();
      if (erroPapel) throw erroPapel;
      const academiaId = (papel as { academia_id?: string } | null)?.academia_id;
      if (!academiaId) throw new Error("sem academia");
      const [alunos, matriculas] = await Promise.all([
        supabase
          .from("students")
          .select("id", { count: "exact", head: true })
          .eq("academia_id", academiaId)
          .in("status", ["ativo", "inadimplente"]),
        supabase
          .from("enrollments")
          .select("monthly_amount")
          .eq("academia_id", academiaId)
          .eq("status", "ativa")
          .order("id")
          .limit(1000),
      ]);
      if (alunos.error) throw alunos.error;
      if (matriculas.error) throw matriculas.error;
      const totalAlunos = alunos.count ?? 0;
      const soma = (matriculas.data ?? []).reduce((acc, m) => {
        const v = Number(m.monthly_amount);
        return acc + (Number.isFinite(v) && v > 0 ? v : 0);
      }, 0);
      const ticket =
        totalAlunos > 0 && soma > 0 ? Math.round(soma / totalAlunos / 10) * 10 : undefined;
      return {
        alunos: totalAlunos,
        mensalidade: ticket && ticket >= 50 ? ticket : undefined,
      };
    },
  });

  return (
    <AppShell>
      <div className="mx-auto max-w-3xl">
        <h1 className="page-title font-display text-fluid-3xl font-extrabold tracking-tight text-[#0E3A5D]">
          Seu Teto
        </h1>
        <p className="mt-3 max-w-xl text-muted-foreground">
          Descubra quantos alunos o seu tatame comporta, quanto ele fatura lotado e qual é o próximo
          passo: encher, subir o ticket ou abrir horário.
          {data?.alunos != null && data?.mensalidade != null
            ? " Já começamos com os seus alunos e a sua mensalidade média reais — ajuste o tamanho do tatame."
            : " Os valores iniciais são de exemplo: ajuste as barras para os números da sua academia."}
        </p>
        <div className="mt-8">
          <SeuTetoCalculadora iniciais={data} />
        </div>
      </div>
    </AppShell>
  );
}
