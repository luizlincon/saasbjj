import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ArrowRight, Store } from "lucide-react";
import { StatusPill } from "@/components/StatusPill";
import { CartaoEvolucao } from "@/components/frequencia/CartaoEvolucao";
import { BotaoCheckin } from "@/components/frequencia/BotaoCheckin";
import { STUDENT_STATUS, beltLabel } from "@/lib/checkmat";
import { dateBR, hojeISO, money } from "@/lib/format";
import { resumirParcelas, type ResumoParcelas, type SituacaoParcela } from "@/lib/parcelas";
import type { EvolucaoDoAluno } from "@/services/frequencia.server";

/**
 * "Minha conta" do aluno/responsável, um cartão por aluno. É a MESMA tela para o aluno de verdade e para a "Visão do aluno"
 * do Admin master (`somenteLeitura`): nesse modo nada leva a pagar, enviar foto ou marcar presença em nome de outra pessoa.
 */

export interface AlunoDoCartao {
  id: string;
  full_name: string;
  status: string;
  belt: string;
  degree: number;
  is_minor: boolean;
  photo_url: string | null;
  enrollments: Array<{ plans: { name: string } | null }>;
}

export interface CobrancaDoCartao {
  id: string;
  student_id: string;
  amount: number;
  due_date: string;
  status: string;
  description: string | null;
}

const ROTULO_PARCELA: Record<SituacaoParcela, { texto: string; classe: string }> = {
  paga: { texto: "Paga · mês em dia", classe: "text-emerald-500" },
  vencida: { texto: "Vencida", classe: "font-semibold text-destructive" },
  em_aberto: { texto: "Em aberto", classe: "text-muted-foreground" },
};

/** Cartão da mensalidade: clicável (vai à tela de pagamento do aluno) quando há cobrança em aberto e a tela não é só de leitura. */
function CartaoMensalidade({ aberto, alunoId, somenteLeitura, children }: { aberto: boolean; alunoId: string; somenteLeitura: boolean; children: ReactNode }) {
  if (!aberto || somenteLeitura) return <div className="rounded-md border border-border bg-muted/20 p-4">{children}</div>;
  return (
    <Link
      to="/regularizacao"
      hash={`aluno-${alunoId}`}
      className="group flex items-center justify-between gap-3 rounded-md border border-border bg-muted/20 p-4 transition-colors hover:border-primary/60 hover:bg-muted/40"
    >
      <div>{children}</div>
      <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-primary">
        Ver e pagar
        <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
      </span>
    </Link>
  );
}

/**
 * Cobranças do aluno como fatura de cartão: "parcela 1/12". Em aberto (dentro do prazo) é cor comum; vermelho só para
 * vencida (pendência de verdade); paga em verde.
 */
function ResumoFinanceiroAluno({
  resumo,
  nome,
  alunoId,
  menor,
  somenteLeitura,
}: {
  resumo: ResumoParcelas;
  nome: string;
  alunoId: string;
  menor: boolean;
  somenteLeitura: boolean;
}) {
  if (resumo.total === 0) return null;
  const { proxima } = resumo;
  const emDia = resumo.vencidas === 0;
  return (
    <div className="space-y-3">
      {resumo.vencidas > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-destructive/40 bg-destructive/5 p-4">
          <div>
            <p className="text-sm font-semibold text-destructive">{menor ? "Pendência financeira do aluno" : "Você tem pendência financeira"}</p>
            <p className="text-xs text-muted-foreground">
              {resumo.vencidas} parcela(s) vencida(s){proxima ? ` · a mais antiga venceu em ${dateBR(proxima.vencimento)}` : ""}
            </p>
          </div>
          {/* Leva direto ao bloco deste aluno: cada um tem o próprio PIX. */}
          {!somenteLeitura && (
            <Link to="/regularizacao" hash={`aluno-${alunoId}`} className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">
              Regularizar {nome.split(" ")[0]}
            </Link>
          )}
        </div>
      )}
      {emDia && (
        // Com cobrança em aberto o cartão leva ao pagamento (PIX, cartão, segunda via); sem nada a pagar fica só o texto.
        <CartaoMensalidade aberto={!!proxima} alunoId={alunoId} somenteLeitura={somenteLeitura}>
          <p className="text-sm font-semibold">
            {resumo.pagas > 0 && <span className="text-emerald-500">Pagamento em dia · </span>}
            {resumo.parcelado ? `${resumo.pagas}/${resumo.total} parcelas pagas` : proxima ? "Mensalidade em aberto" : "Mensalidade paga"}
          </p>
          {proxima ? (
            <p className="text-xs text-muted-foreground">
              Próxima: {resumo.parcelado ? `parcela ${proxima.numero}/${resumo.total} · ` : ""}
              {money(proxima.valor)} · vence em {dateBR(proxima.vencimento)}
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">Nenhuma cobrança em aberto. Bom treino!</p>
          )}
        </CartaoMensalidade>
      )}
      {resumo.parcelado && (
        <details className="rounded-md border border-border">
          <summary className="cursor-pointer px-4 py-2.5 text-sm text-muted-foreground">Ver as {resumo.total} parcelas</summary>
          <ul className="divide-y divide-border border-t border-border text-sm">
            {resumo.parcelas.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-2">
                <span>
                  {p.numero}/{resumo.total} · {dateBR(p.vencimento)}
                </span>
                <span className="flex items-center gap-3">
                  <span>{money(p.valor)}</span>
                  <span className={ROTULO_PARCELA[p.situacao].classe}>{ROTULO_PARCELA[p.situacao].texto}</span>
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

export function CartoesDoAluno({
  alunos,
  cobrancas,
  evolucoes,
  somenteLeitura = false,
  onTrocarFoto,
}: {
  alunos: AlunoDoCartao[];
  cobrancas: CobrancaDoCartao[];
  evolucoes: EvolucaoDoAluno[] | undefined;
  somenteLeitura?: boolean;
  onTrocarFoto?: (alunoId: string) => void;
}) {
  const podeTrocarFoto = !somenteLeitura && !!onTrocarFoto;
  return (
    <div className="space-y-6">
      {!somenteLeitura && <BotaoCheckin alunos={alunos.map((s) => ({ id: s.id, nome: s.full_name }))} />}
      {alunos.map((s) => {
        const info = STUDENT_STATUS[s.status as keyof typeof STUDENT_STATUS] ?? { label: s.status, tone: "neutral" as const };
        const evolucao = evolucoes?.find((e) => e.studentId === s.id);
        const doAluno = cobrancas.filter((c) => c.student_id === s.id);
        const pending = doAluno.filter((c) => c.status === "vencido" || c.status === "pendente");
        const resumo = resumirParcelas(doAluno as never, hojeISO());
        return (
          <section key={s.id} className="rounded-lg border border-border bg-card">
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={!podeTrocarFoto}
                  onClick={() => onTrocarFoto?.(s.id)}
                  className="relative h-14 w-14 shrink-0 overflow-hidden rounded-full border border-border bg-muted/20"
                  aria-label={podeTrocarFoto ? `Alterar a foto de ${s.full_name}` : `Foto de ${s.full_name}`}
                  title={podeTrocarFoto ? "Alterar foto" : undefined}
                >
                  {s.photo_url ? (
                    <img src={s.photo_url} alt={s.full_name} className="h-full w-full object-cover" />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center text-[10px] uppercase tracking-wide text-muted-foreground">Foto</span>
                  )}
                </button>
                <div>
                  <h2 className="flex items-center gap-2 text-xl">
                    {s.full_name}
                    {s.is_minor && <StatusPill tone="gold">Kids</StatusPill>}
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    {beltLabel(s.belt as never, s.degree)} · {s.enrollments[0]?.plans?.name ?? "Sem plano ativo"}
                  </p>
                  {podeTrocarFoto && (
                    <button type="button" onClick={() => onTrocarFoto?.(s.id)} className="text-xs text-muted-foreground underline underline-offset-4">
                      {s.photo_url ? "Trocar foto" : "Enviar minha foto"}
                    </button>
                  )}
                </div>
              </div>
              <StatusPill tone={info.tone}>{info.label}</StatusPill>
            </header>
            <div className="space-y-4 px-5 py-4">
              {evolucao && (
                <CartaoEvolucao
                  titulo="Minha jornada de faixa"
                  belt={evolucao.belt}
                  degree={evolucao.degree}
                  evolucao={evolucao.evolucao}
                  presencasNoAno={evolucao.presencasNoAno}
                />
              )}
              <ResumoFinanceiroAluno resumo={resumo} nome={s.full_name} alunoId={s.id} menor={s.is_minor} somenteLeitura={somenteLeitura} />
              {resumo.proxima === null && resumo.total === 0 && pending.length === 0 && (
                <p className="text-sm text-muted-foreground">Nenhuma cobrança em aberto. Bom treino!</p>
              )}
            </div>
          </section>
        );
      })}
      {/* A loja é do aluno logado (carrinho dele): na visão do Admin master não entra. */}
      {!somenteLeitura && (
        <Link
          to="/loja"
          className="group flex items-center justify-between gap-4 rounded-3xl border border-border bg-card p-5 transition-shadow hover:shadow-elevate"
        >
          <div className="flex items-center gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <Store className="h-6 w-6" />
            </span>
            <div>
              <p className="eyebrow text-muted-foreground">+Progressive Shop</p>
              <p className="text-base font-semibold">Camisetas e kimonos da equipe</p>
              <p className="text-xs text-muted-foreground">Peça pelo celular, pague no PIX e retire na academia.</p>
            </div>
          </div>
          <ArrowRight className="h-5 w-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1" />
        </Link>
      )}
    </div>
  );
}
