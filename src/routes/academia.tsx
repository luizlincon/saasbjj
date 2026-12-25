import { createFileRoute, Link } from "@tanstack/react-router";
import { ContatoAcademia, MarcaAcademia, estiloDestaque } from "@/components/brand/MarcaAcademia";
import { GradeHoraria } from "@/components/landing/GradeHoraria";
import { Button } from "@/components/ui/button";
import { academiaAtualFn } from "@/services/academia.functions";
import { carregarGradePublicaFn } from "@/services/grade-publica.functions";

/** Página pública de UMA academia (o endereço dela vem do link `?a=<slug>`): grade, matrícula, aula experimental e loja. */
export const Route = createFileRoute("/academia")({
  loader: async () => {
    const [academia, turmas] = await Promise.all([academiaAtualFn().catch(() => null), carregarGradePublicaFn()]);
    return { academia, turmas };
  },
  head: ({ loaderData }) => ({
    meta: [{ title: `${loaderData?.academia?.nome ?? "Academia"} — FlowFight Academy` }],
  }),
  component: PaginaDaAcademia,
});

function PaginaDaAcademia() {
  const { academia, turmas } = Route.useLoaderData();
  const nome = academia?.nome ?? "Nossa academia";
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="mx-auto flex h-20 max-w-6xl items-center justify-between px-6">
        <MarcaAcademia marca={academia} />
        <Link to="/auth" className="text-sm font-semibold hover:underline">
          Já sou aluno
        </Link>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-6 pb-20 pt-16 md:pb-28 md:pt-24">
          <h1 className="max-w-3xl font-display text-[clamp(2.25rem,8.5vw,4.75rem)] font-extrabold leading-[0.98] tracking-tight text-balance">{nome}</h1>
          <p className="mt-6 max-w-xl text-fluid-lg text-muted-foreground">Veja os horários, agende uma aula experimental ou faça a sua matrícula online.</p>
          <div className="mt-10 flex flex-col gap-3 sm:flex-row">
            <Button asChild size="lg" className="h-14 px-8 text-base font-bold" style={estiloDestaque(academia)}>
              <Link to="/matricula" search={{ plano: "" }}>
                Quero me matricular
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="h-14 px-8 text-base font-bold">
              <Link to="/aula-experimental">Agendar aula experimental</Link>
            </Button>
          </div>
        </section>

        {turmas.length > 0 && (
          <section id="grade" className="bg-surface py-20 md:py-28">
            <div className="mx-auto max-w-6xl px-6">
              <h2 className="font-display text-fluid-3xl font-extrabold tracking-tight">Grade de horários</h2>
              <GradeHoraria turmas={turmas} />
            </div>
          </section>
        )}

        <section className="mx-auto max-w-6xl px-6 py-20 md:py-28">
          <h2 className="font-display text-fluid-3xl font-extrabold tracking-tight">Loja da academia</h2>
          <p className="mt-4 max-w-xl text-fluid-base text-muted-foreground">Camisetas, kimonos e acessórios. Pague com PIX.</p>
          <Button asChild size="lg" variant="outline" className="mt-8 h-12 px-8 font-bold">
            <Link to="/loja">Entrar na loja</Link>
          </Button>
        </section>
      </main>

      <footer className="bg-sidebar py-10 text-sidebar-foreground">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 text-sm">
          <span className="flex flex-col gap-1"><span>{nome}</span><ContatoAcademia marca={academia} /></span>
          <div className="flex gap-6">
            <Link to="/segunda-via" className="hover:underline">2ª via do pagamento</Link>
            <Link to="/cronometro" className="hover:underline">Cronômetro</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
