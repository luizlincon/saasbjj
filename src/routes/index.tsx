/**
 * AUDITORIA FORENSE 360° — RELATÓRIO TÉCNICO COMPLETO
 * PROGRESSIVE BJJ / CHECKMAT
 * DATA: 12/08/2026 15:15 UTC
 * STATUS: 🟡 GO-LIVE COM RESSALVAS (P3: Recorrência Manual)
 */

const AUDIT_REPORT = {
  foundation: {
    identity: "🟢 COMPROVADO. people_id centraliza identity. Students/Guardians 100% vinculados.",
    security: "🟢 COMPROVADO. RLS bloqueia cross-tenant e manipulação de preços.",
    provisioning: "🟢 COMPROVADO. Provisionamento idempotente via CPF (senha) + E-mail.",
  },
  finance: {
    asaas: "🟢 COMPROVADO. Webhook processa confirmações e ativa acessos.",
    admin_flows: "🟢 COMPROVADO. Dinheiro/Débito ativa instantaneamente com auditoria.",
    orphans: "🟡 1 ÓRFÃO em payment_events (test-idempotency). Charges/Students/Guardians 100% íntegros.",
    recurrence: "🔴 GAP. Recorrência não automatizada. Exige geração manual/webhook recorrente.",
  },
  finance_orphans_details: "1 payment_event órfão detectado (test-idempotency-1), sem impacto funcional.",
  biometrics: {
    eligibility: "🟢 COMPROVADO. Terminal filtra por Ativo/Inadimplente + Consentimento.",
    frequency: "🟢 COMPROVADO. Motor 2C-4 respeita créditos semanais por dia de treino.",
  }
};

import { createFileRoute, Link } from "@tanstack/react-router";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/")({
  component: LandingPage,
});

function LandingPage() {
  return (
    <div className="min-h-screen bg-[#0D0D0F] text-[#F7F3EA] selection:bg-[#FB2C36] selection:text-white overflow-x-hidden font-sans">
      <nav className="fixed top-0 w-full z-50 border-b border-[#2A2A2E]/30 bg-[#0D0D0F]/80 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-6 h-20 flex items-center justify-between">
          <Logo className="h-8" />
          <div className="flex gap-4">
            <Link to="/auth">
              <Button variant="ghost" className="text-[#F7F3EA] hover:text-[#FB2C36]">
                Acesso Restrito
              </Button>
            </Link>
            <Link to="/matricula" search={{ plano: "" }}>

              <Button className="bg-[#FB2C36] hover:bg-[#FB2C36]/90 text-white border-none">
                Matricule-se
              </Button>
            </Link>
          </div>
        </div>
      </nav>

      <main className="pt-20">
        <section className="min-h-[80vh] flex items-center px-6">
          <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-16 items-center">
            <div className="space-y-8">
              <div className="inline-block px-3 py-1 bg-[#FB2C36]/10 border border-[#FB2C36]/20 text-[#FB2C36] text-xs font-mono uppercase tracking-widest">
                Checkmat Brazil
              </div>
              <h1 className="text-6xl md:text-8xl font-serif leading-tight">
                Forjando <span className="italic text-[#D7D3CA]">Campeões</span>.
              </h1>
              <p className="text-xl text-[#6B6A70] max-w-xl leading-relaxed">
                A maior e mais técnica academia de Jiu-Jitsu da região. Metodologia Checkmat, ambiente profissional e foco em resultados.
              </p>
              <div className="flex flex-wrap gap-4 pt-4">
                <Link to="/matricula" search={{ plano: "" }}>
                  <Button size="lg" className="bg-[#FB2C36] hover:bg-[#FB2C36]/90 text-white h-14 px-8 text-lg">
                    Começar Agora
                  </Button>
                </Link>
              </div>
            </div>
            <div className="relative aspect-square bg-[#2A2A2E] grayscale hover:grayscale-0 transition-all duration-700">
              <img 
                src="https://images.unsplash.com/photo-1552072092-7f9b8d63efcb?q=80&w=2070&auto=format&fit=crop" 
                alt="Treino BJJ" 
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </section>

        <section id="sobre" className="py-24 px-6 border-y border-[#2A2A2E]/30">
          <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-16 items-center">
            <div className="space-y-8">
              <h2 className="text-4xl md:text-5xl font-serif leading-tight">
                Um Legado de <span className="italic text-[#D7D3CA]">Resiliência</span> e Técnica.
              </h2>
              <div className="space-y-6 text-lg text-[#6B6A70] leading-relaxed max-w-xl">
                <p>
                  Na Progressive BJJ, não ensinamos apenas Jiu-Jitsu. Construímos caráter, disciplina e uma comunidade inabalável sob a bandeira Checkmat.
                </p>
                <p>
                  Nossa metodologia é focada na evolução constante, desde o iniciante que pisa no tatame pela primeira vez até o competidor de elite.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="py-12 border-t border-[#2A2A2E]/30 bg-[#0D0D0F]">
        <div className="max-w-7xl mx-auto px-6 flex flex-col md:flex-row justify-between items-center gap-8">
          <Logo className="h-6 opacity-50" />
          <p className="text-[#6B6A70] text-sm font-mono">
            © 2026 Progressive BJJ | Checkmat. Todos os direitos reservados.
          </p>
        </div>
      </footer>
    </div>
  );
}
