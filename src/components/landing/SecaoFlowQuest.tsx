import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Aparece } from "@/components/landing/Aparece";

const ITENS = [
  { t: "GÁS a cada treino", d: "Cada presença confirmada rende GÁS. O saldo vira nível e mostra a evolução do aluno aula a aula." },
  { t: "Medalhas e baús", d: "Conquistas e baús de recompensa trazem itens para vestir no Flowzinho: chapéu, óculos, broche e mais." },
  { t: "Desafios para os Kids", d: "A criança recebe o desafio do dia e o responsável aprova. Treino vira jogo, com a família junto." },
  { t: "Ranking que anima a turma", d: "Kids e adultos em listas separadas. A criança só aparece com a autorização do responsável." },
] as const;

/** O Flowzinho em destaque: o FlowQuest é o jogo que vive dentro do sistema e dá ao aluno um motivo a mais para voltar. */
export function SecaoFlowQuest({ cta, texto }: { cta: string; texto: string }) {
  return (
    <section id="flowquest" className="overflow-hidden bg-sidebar text-sidebar-foreground">
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-6 py-24 md:py-32 lg:grid-cols-[0.9fr_1.1fr] lg:gap-20">
        <Aparece className="relative mx-auto w-full max-w-[22rem] lg:max-w-none">
          <div aria-hidden className="absolute inset-x-6 bottom-0 top-1/4 rounded-[2.5rem] bg-[#FF7A1A]" />
          <div className="relative flutuar-leve">
            <img
              src="/checkmat-quest/frenzy.webp"
              alt="Flowzinho, o gorila mascote do FlowQuest, de kimono branco"
              width={441}
              height={720}
              loading="lazy"
              className="mx-auto h-auto w-[78%] max-w-sm drop-shadow-[0_24px_30px_rgba(0,0,0,0.35)]"
            />
            <p className="absolute right-0 top-[8%] max-w-[9.5rem] rounded-2xl rounded-bl-sm bg-background px-4 py-3 text-sm font-bold text-foreground shadow-xl sm:right-[4%] sm:max-w-[11rem]">
              Hoje tem treino?
            </p>
          </div>
        </Aparece>

        <div>
          <Aparece>
            <h2 className="font-display text-fluid-3xl font-extrabold leading-[1.02] tracking-tight text-white text-balance">Seu aluno treina. O Flowzinho evolui.</h2>
            <p className="mt-5 max-w-xl text-fluid-base leading-relaxed text-sidebar-foreground/80">
              Conheça o FlowQuest, o jogo que vive dentro do FlowFight. Quem quer ver o mascote crescer tem um motivo a mais para voltar ao tatame.
            </p>
          </Aparece>
          <ul className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2">
            {ITENS.map((i, n) => (
              <Aparece como="li" key={i.t} atraso={n * 110}>
                <h3 className="font-display text-fluid-lg font-extrabold leading-tight text-white">{i.t}</h3>
                <p className="mt-2 leading-relaxed text-sidebar-foreground/75">{i.d}</p>
              </Aparece>
            ))}
          </ul>
          <Aparece atraso={300}>
            <Button asChild size="lg" className="mt-10 h-14 px-8 text-base font-bold transition-transform hover:-translate-y-0.5">
              <Link to={cta}>{texto}</Link>
            </Button>
          </Aparece>
        </div>
      </div>
    </section>
  );
}
