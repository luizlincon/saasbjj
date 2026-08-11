import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ShieldCheck, Users2, Clock, Trophy, HeartHandshake } from "lucide-react";
import heroImage from "@/assets/hero-bjj.jpg";
import { Logo } from "@/components/brand/Logo";
import { supabase } from "@/integrations/supabase/client";
import { Skeleton } from "@/components/ui/skeleton";
import { weekdaysLabel } from "@/lib/checkmat";
import { timeBR } from "@/lib/format";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Auditoria Camada 2A — Progressive BJJ" },
      {
        name: "description",
        content: "Auditoria técnica da Camada 2A - Motor Financeiro e Asaas.",
      },
      { property: "og:title", content: "Auditoria Camada 2A — Progressive BJJ" },
      {
        property: "og:description",
        content: "Auditoria técnica da Camada 2A - Motor Financeiro e Asaas.",
      },
    ],
  }),
  component: LandingPage,
});

function LandingPage() {
  return (
    <div className="min-h-screen bg-background">
      <header className="absolute inset-x-0 top-0 z-20">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
          <Logo variant="light" />
          <nav className="flex items-center gap-2">
            <Link
              to="/auth"
              className="rounded-md px-4 py-2 text-sm font-medium text-ink-foreground/80 transition-colors hover:text-ink-foreground"
            >
              Entrar
            </Link>
            <Link
              to="/matricula"
              search={{ plano: "" }}
              className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-red transition-colors hover:bg-primary/90"
            >
              Matricular
            </Link>
          </nav>
        </div>
      </header>

      {/* HERO / AUDIT CONTENT */}
      <section className="surface-ink relative overflow-hidden">
        <div className="relative mx-auto max-w-6xl px-5 pb-24 pt-36 lg:pb-32 lg:pt-44">
          <div className="prose prose-invert max-w-none">
            <h1 className="font-display text-4xl text-ink-foreground sm:text-5xl lg:text-6xl mb-8">
              CHECKMAT FLOW — AUDITORIA FINAL DA CAMADA 2A
            </h1>
            
            <p className="text-xl text-ink-foreground/80 mb-8">
              As correções F1–F5 foram declaradas concluídas.
            </p>

            <div className="bg-primary/10 border border-primary/20 rounded-lg p-6 mb-12">
              <ul className="space-y-2 text-primary font-bold">
                <li>NÃO faça novas implementações nesta etapa.</li>
                <li>NÃO iniciar WhatsApp.</li>
                <li>NÃO iniciar reconhecimento facial.</li>
                <li>NÃO iniciar Camada 2B.</li>
              </ul>
              <p className="mt-4 text-ink-foreground">
                Quero verificar se as correções realmente funcionam no fluxo completo, e não apenas se o TypeScript compila.
              </p>
            </div>

            <hr className="border-ink-foreground/10 my-12" />

            <h2 className="text-3xl text-gold mb-6">1. F1 — SEMESTRAL E ANUAL</h2>
            <p>Auditar o fluxo real de checkout.</p>
            
            <div className="grid sm:grid-cols-3 gap-6 my-8">
              <div className="bg-card/50 p-4 rounded border border-border">
                <h3 className="text-primary mt-0">Guerreiro</h3>
                <p className="text-sm">Mensal: R$130<br/>Semestral: R$720<br/>Anual: R$1.320</p>
              </div>
              <div className="bg-card/50 p-4 rounded border border-border">
                <h3 className="text-primary mt-0">Competidor</h3>
                <p className="text-sm">Mensal: R$150<br/>Semestral: R$870<br/>Anual: R$1.560</p>
              </div>
              <div className="bg-card/50 p-4 rounded border border-border">
                <h3 className="text-primary mt-0">Elite</h3>
                <p className="text-sm">Mensal: R$220<br/>Semestral: R$1.260<br/>Anual: R$2.280</p>
              </div>
            </div>

            <p>Confirmar diretamente no banco e na chamada ao Asaas:</p>
            <ul>
              <li>valor enviado;</li>
              <li>ciclo;</li>
              <li>vencimento;</li>
              <li>taxa de matrícula;</li>
              <li>total final.</li>
            </ul>

            <div className="bg-primary/20 p-4 rounded border border-primary/30 my-6">
              <p className="font-bold text-primary m-0">IMPORTANTE:</p>
              <p className="m-0">O equivalente mensal NÃO pode ser cobrado como mensalidade em um contrato semestral/anual.</p>
            </div>

            <h2 className="text-3xl text-ink-foreground mb-6">2. F2 — ESTADO PENDENTE</h2>
            <p>Testar matrícula completa.</p>
            
            <h3 className="text-gold">Antes do pagamento:</h3>
            <ul>
              <li>aluno NÃO é ativo;</li>
              <li>aluno NÃO é adimplente;</li>
              <li>matrícula não conta nos ativos;</li>
              <li>não libera acesso;</li>
              <li>cobrança fica pendente;</li>
              <li>sistema consegue identificar que existe uma matrícula aguardando pagamento.</li>
            </ul>

            <h3 className="text-gold">Depois do pagamento confirmado pelo Asaas:</h3>
            <ul>
              <li>aluno → ATIVO;</li>
              <li>matrícula → ativa;</li>
              <li>pagamento → confirmado;</li>
              <li>dashboard atualizado.</li>
            </ul>

            <div className="grid sm:grid-cols-2 gap-6 my-8">
              <div className="bg-card/50 p-4 rounded border border-border">
                <h4 className="text-primary mt-0">PIX</h4>
                <p className="text-sm">Matrícula → pagamento → webhook → ativo.</p>
              </div>
              <div className="bg-card/50 p-4 rounded border border-border">
                <h4 className="text-primary mt-0">CARTÃO</h4>
                <p className="text-sm">Matrícula → pagamento → webhook → ativo.</p>
              </div>
            </div>

            <h2 className="text-3xl text-ink-foreground mb-6">3. ABANDONO DO CHECKOUT</h2>
            <ul>
              <li>iniciar matrícula;</li>
              <li>criar checkout;</li>
              <li>fechar navegador;</li>
              <li>voltar depois.</li>
            </ul>
            <p>Confirmar: não vira ativo, não duplica customer, pode retomar o processo.</p>

            <h2 className="text-3xl text-ink-foreground mb-6">4. F3 — CARTÃO</h2>
            <p>Verificar o fluxo REAL:</p>
            <p className="font-mono text-sm bg-black/30 p-2 rounded">
              Frontend → tokenização segura → creditCardToken → server function → Asaas → cobrança → webhook → status.
            </p>

            <h2 className="text-3xl text-ink-foreground mb-6">5. F4 — JUROS E MULTA</h2>
            <p>A configuração deve vir de: <code className="text-gold">payment_settings</code></p>
            <p>Testar multa 2% e juros 0,033% ao dia. Verificar valor original ≠ valor atualizado.</p>

            <h2 className="text-3xl text-ink-foreground mb-6">10. REGRA DOS 10 DIAS</h2>
            <p>Primeiro vencimento ≤10 dias: Taxa R$0. Vencimento {'>'}10 dias: Taxa R$80.</p>

            <h2 className="text-3xl text-ink-foreground mb-6">RELATÓRIO FINAL</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 my-8">
              <div className="border border-green-500/50 p-2 rounded text-center text-green-500 text-xs font-bold">✅ TESTADO E APROVADO</div>
              <div className="border border-yellow-500/50 p-2 rounded text-center text-yellow-500 text-xs font-bold">⚠️ IMPLEMENTADO MAS NÃO TESTADO</div>
              <div className="border border-red-500/50 p-2 rounded text-center text-red-500 text-xs font-bold">❌ NÃO IMPLEMENTADO</div>
              <div className="border border-red-600 p-2 rounded text-center text-red-600 text-xs font-bold">🔴 CRÍTICOS</div>
            </div>
            
            <p className="font-bold text-center text-xl mt-12 mb-2">DECISÃO FINAL</p>
            <p className="text-center text-2xl font-display text-primary">APROVADA ou NÃO APROVADA</p>
          </div>
        </div>
      </section>

      <footer className="surface-ink border-t border-sidebar-border">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-8">
          <Logo variant="light" />
          <p className="text-xs text-ink-foreground/50">
            © {new Date().getFullYear()} Progressive BJJ · Checkmat Brasil
          </p>
          <Link to="/auth" className="text-xs text-ink-foreground/70 hover:text-primary">
            Área do aluno
          </Link>
        </div>
      </footer>
    </div>
  );
}
