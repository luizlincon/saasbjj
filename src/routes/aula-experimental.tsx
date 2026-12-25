import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState, type FormEvent } from "react";
import { ArrowLeft, CalendarDays, Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { MarcaAcademia } from "@/components/brand/MarcaAcademia";
import { academiaAtualFn } from "@/services/academia.functions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Inbox } from "lucide-react";
import { PecasAdulto, PecaKids } from "@/components/matricula/EscolhaIcones";
import { cn } from "@/lib/utils";
import { maskPhone, onlyDigits } from "@/lib/format";
import { diaTexto, INSTRUCOES_ROUPA, type AulaDisponivel, type TipoPublico } from "@/lib/experimental";
import { agendarExperimentalFn, gradeExperimentalFn } from "@/services/experimental.functions";
import { dispararPixel, montarRastreio, novoIdDeEvento } from "@/lib/rastreio";

export const Route = createFileRoute("/aula-experimental")({
  loader: async () => ({ academia: await academiaAtualFn().catch(() => null) }),
  head: ({ loaderData }) => ({
    meta: [
      { title: `Agendar aula experimental — ${loaderData?.academia?.nome ?? "FlowFight Academy"}` },
      { name: "description", content: "Escolha o dia e o horário e venha fazer uma aula experimental na academia." },
      { property: "og:title", content: `Agendar aula experimental — ${loaderData?.academia?.nome ?? "FlowFight Academy"}` },
      { property: "og:description", content: "Escolha o dia e o horário da sua aula experimental de Jiu-Jitsu." },
    ],
  }),
  component: AulaExperimentalPage,
});

type Passo = "quem" | "grade" | "dados" | "pronto";

function AulaExperimentalPage() {
  const { academia } = Route.useLoaderData();
  const [passo, setPasso] = useState<Passo>("quem");
  const [tipo, setTipo] = useState<TipoPublico | null>(null);
  const [escolhida, setEscolhida] = useState<AulaDisponivel | null>(null);
  const [confirmacao, setConfirmacao] = useState<{ turma: string; quando: string; hora: string; avisos: boolean } | null>(null);

  return (
    <div className="relative min-h-dvh overflow-x-hidden bg-background text-foreground">
      <header className="relative z-10 mx-auto flex max-w-3xl items-center justify-between px-5 py-5">
        <Link to="/academia" aria-label="Voltar ao início">
          <MarcaAcademia marca={academia} />
        </Link>
        <Link to="/academia" className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
          Voltar ao site
        </Link>
      </header>

      <main className="relative z-10 mx-auto max-w-3xl px-5 pb-16">
        {passo === "quem" && (
          <section className="animate-in fade-in duration-500">
            <h1 className="font-display text-3xl md:text-4xl">Agende sua aula experimental</h1>
            <p className="mt-2 text-muted-foreground">Sem compromisso. Escolha quem vai treinar, depois o dia e o horário.</p>
            <div className="mt-8 grid gap-4 sm:grid-cols-2">
              <Escolha rotulo="ADULTO" texto="Eu vou treinar" peca={<PecasAdulto className="h-20 w-auto" />} onClick={() => { setTipo("adulto"); setPasso("grade"); }} />
              <Escolha rotulo="KIDS" texto="Meu filho vai treinar" peca={<PecaKids className="h-20 w-auto" />} onClick={() => { setTipo("kids"); setPasso("grade"); }} />
            </div>
          </section>
        )}

        {passo === "grade" && tipo && (
          <Grade
            tipo={tipo}
            onVoltar={() => setPasso("quem")}
            onEscolher={(a) => {
              setEscolhida(a);
              setPasso("dados");
            }}
          />
        )}

        {passo === "dados" && tipo && escolhida && (
          <Dados
            tipo={tipo}
            aula={escolhida}
            onVoltar={() => setPasso("grade")}
            onPronto={(r) => {
              setConfirmacao(r);
              setPasso("pronto");
            }}
          />
        )}

        {passo === "pronto" && confirmacao && (
          <section className="animate-in fade-in duration-500" aria-live="polite">
            <div className="mb-4 grid h-12 w-12 place-items-center rounded-full bg-primary text-primary-foreground">
              <Check className="h-6 w-6" aria-hidden />
            </div>
            <h1 className="font-display text-3xl md:text-4xl">Aula agendada!</h1>
            <p className="mt-2 text-lg">
              {confirmacao.turma}, <strong>{confirmacao.quando} às {confirmacao.hora}</strong>.
            </p>
            <p className="mt-2 text-muted-foreground">
              {confirmacao.avisos ? "Enviamos a confirmação para o seu WhatsApp e avisamos você 1 hora antes da aula." : "Sua aula está marcada. Se não receber a confirmação no WhatsApp, fale com a recepção."}
            </p>
            <div className="mt-6 rounded-xl border border-border bg-card p-5">
              <h2 className="font-display text-xl">O que vestir</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{INSTRUCOES_ROUPA}</p>
            </div>
            <Button asChild className="mt-8">
              <Link to="/">Voltar ao site</Link>
            </Button>
          </section>
        )}
      </main>
    </div>
  );
}

function Escolha({ rotulo, texto, peca, onClick }: { rotulo: string; texto: string; peca: React.ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-[44px] flex-col items-center gap-3 rounded-2xl border-2 border-border bg-card p-6 text-center transition-colors hover:border-primary hover:bg-primary/5"
    >
      {peca}
      <span className="font-display text-xl tracking-wider">{rotulo}</span>
      <span className="text-sm text-muted-foreground">{texto}</span>
    </button>
  );
}

function Grade({ tipo, onVoltar, onEscolher }: { tipo: TipoPublico; onVoltar: () => void; onEscolher: (a: AulaDisponivel) => void }) {
  const carregar = useServerFn(gradeExperimentalFn);
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["grade-experimental", tipo], queryFn: () => carregar({ data: { tipo } }), staleTime: 30_000 });

  const porDia = useMemo(() => {
    const mapa = new Map<string, AulaDisponivel[]>();
    for (const a of data ?? []) mapa.set(a.data, [...(mapa.get(a.data) ?? []), a]);
    return [...mapa.entries()];
  }, [data]);

  return (
    <section className="animate-in fade-in duration-500">
      <button type="button" onClick={onVoltar} className="mb-4 inline-flex min-h-[44px] items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Voltar
      </button>
      <h1 className="font-display text-3xl md:text-4xl">Escolha o horário</h1>
      <p className="mt-2 text-muted-foreground">Turmas {tipo === "kids" ? "Kids" : "Adulto"} das próximas duas semanas.</p>

      {isLoading && (
        <div className="mt-10 flex justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Carregando horários" />
        </div>
      )}
      {isError && (
        <div className="mt-8 rounded-xl border border-border bg-card p-5 text-sm" role="alert">
          Não foi possível carregar os horários agora.{" "}
          <button type="button" className="underline" onClick={() => void refetch()}>Tentar novamente</button>
        </div>
      )}
      {!isLoading && !isError && porDia.length === 0 && (
        <div className="mt-8 rounded-xl border border-dashed border-border bg-card p-8 text-center">
          <Inbox aria-hidden="true" className="mx-auto mb-3 h-9 w-9 text-muted-foreground/50" />
          <p className="font-display text-xl">Nenhum horário livre agora</p>
          <p className="mt-1 text-sm text-muted-foreground">Fale com a gente pelo WhatsApp que encaixamos a sua aula.</p>
        </div>
      )}

      <div className="mt-8 space-y-6">
        {porDia.map(([dia, aulas]) => (
          <div key={dia}>
            <h2 className="mb-2 flex items-center gap-2 font-display text-lg first-letter:uppercase">
              <CalendarDays className="h-4 w-4 text-muted-foreground" aria-hidden /> {diaTexto(dia)}
            </h2>
            <ul className="grid gap-2 sm:grid-cols-2">
              {aulas.map((a) => {
                const lotada = a.vagas <= 0;
                return (
                  <li key={`${a.classId}-${a.data}`}>
                    <button
                      type="button"
                      disabled={lotada}
                      onClick={() => onEscolher(a)}
                      className={cn(
                        "flex min-h-[56px] w-full items-center justify-between gap-3 rounded-lg border px-4 py-3 text-left transition-colors",
                        lotada ? "cursor-not-allowed border-border bg-muted/30 text-muted-foreground" : "border-border bg-card hover:border-primary hover:bg-primary/5",
                      )}
                    >
                      <span>
                        <span className="block text-base font-semibold">{a.inicio}{a.fim ? ` – ${a.fim}` : ""}</span>
                        <span className="block text-sm text-muted-foreground">{a.turma}</span>
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground">{lotada ? "Lotada" : a.vagas === 1 ? "1 vaga" : `${a.vagas} vagas`}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

function Dados({
  tipo,
  aula,
  onVoltar,
  onPronto,
}: {
  tipo: TipoPublico;
  aula: AulaDisponivel;
  onVoltar: () => void;
  onPronto: (r: { turma: string; quando: string; hora: string; avisos: boolean }) => void;
}) {
  const agendar = useServerFn(agendarExperimentalFn);
  const kids = tipo === "kids";
  const [alunoNome, setAlunoNome] = useState("");
  const [idade, setIdade] = useState("");
  const [contatoNome, setContatoNome] = useState("");
  const [telefone, setTelefone] = useState("");
  const [email, setEmail] = useState("");
  const [consentimento, setConsentimento] = useState(false);
  const [isca, setIsca] = useState("");
  const [enviando, setEnviando] = useState(false);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (alunoNome.trim().length < 3) return void toast.error(kids ? "Informe o nome completo da criança." : "Informe seu nome completo.");
    if (kids && !(Number(idade) >= 3 && Number(idade) <= 15)) return void toast.error("Informe a idade da criança (de 3 a 15 anos).");
    if (kids && contatoNome.trim().length < 3) return void toast.error("Informe o nome completo do responsável.");
    if (onlyDigits(telefone).length < 10) return void toast.error("Informe um WhatsApp válido, com DDD.");
    if (!consentimento) return void toast.error("É preciso autorizar o contato por WhatsApp para agendar.");
    setEnviando(true);
    try {
      const idLead = novoIdDeEvento("Lead");
      const r = await agendar({
        data: {
          classId: aula.classId,
          data: aula.data,
          tipo,
          alunoNome: alunoNome.trim(),
          ...(kids ? { idade: Number(idade) } : {}),
          contatoNome: (kids ? contatoNome : alunoNome).trim(),
          telefone,
          ...(email.trim() ? { email: email.trim() } : {}),
          consentimento: true,
          rastreio: montarRastreio(idLead),
          ...(isca ? { site: isca } : {}),
        },
      });
      if (!r.ok) return void toast.error(r.erro);
      dispararPixel("Lead", idLead, { content_name: "Aula experimental" }); // mesmo id do servidor: o Meta conta uma vez só
      onPronto({ turma: r.turma, quando: r.quando, hora: r.hora, avisos: r.avisos });
    } catch {
      toast.error("Não consegui agendar agora. Tente de novo em instantes.");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <section className="animate-in fade-in duration-500">
      <button type="button" onClick={onVoltar} className="mb-4 inline-flex min-h-[44px] items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Trocar horário
      </button>
      <h1 className="font-display text-3xl md:text-4xl">Seus dados</h1>
      <p className="mt-2 rounded-lg border border-border bg-card px-4 py-3 text-sm">
        <strong>{aula.turma}</strong> · {diaTexto(aula.data)} às {aula.inicio}
      </p>

      <form onSubmit={enviar} className="mt-6 space-y-4" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="aluno">{kids ? "Nome da criança" : "Seu nome completo"}</Label>
          <Input id="aluno" value={alunoNome} onChange={(e) => setAlunoNome(e.target.value)} autoComplete={kids ? "off" : "name"} maxLength={120} required />
        </div>
        {kids && (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="idade">Idade da criança</Label>
              <Input id="idade" inputMode="numeric" value={idade} onChange={(e) => setIdade(e.target.value.replace(/\D/g, "").slice(0, 2))} className="max-w-[8rem]" required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="contato">Nome do responsável</Label>
              <Input id="contato" value={contatoNome} onChange={(e) => setContatoNome(e.target.value)} autoComplete="name" maxLength={120} required />
            </div>
          </>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="tel">{kids ? "WhatsApp do responsável" : "Seu WhatsApp"}</Label>
          <Input id="tel" type="tel" inputMode="tel" value={telefone} onChange={(e) => setTelefone(maskPhone(e.target.value))} placeholder="(61) 99999-9999" autoComplete="tel" required />
          <p className="text-xs text-muted-foreground">A confirmação e o lembrete chegam por aqui.</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="email">E-mail (opcional)</Label>
          <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" maxLength={255} />
        </div>
        {/* Campo-isca: invisível para pessoas */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
          <label>
            Site
            <input tabIndex={-1} autoComplete="off" value={isca} onChange={(e) => setIsca(e.target.value)} />
          </label>
        </div>
        <label className="flex items-start gap-3 text-sm">
          <Checkbox checked={consentimento} onCheckedChange={(v) => setConsentimento(v === true)} className="mt-0.5" />
          <span>Autorizo a academia a falar comigo por WhatsApp sobre esta aula experimental.</span>
        </label>
        <Button type="submit" disabled={enviando} className="min-h-[48px] w-full sm:w-auto">
          {enviando ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Agendando…</> : "Confirmar aula experimental"}
        </Button>
      </form>
    </section>
  );
}
