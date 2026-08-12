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
  biometrics: {
    eligibility: "🟢 COMPROVADO. Terminal filtra por Ativo/Inadimplente + Consentimento.",
    frequency: "🟢 COMPROVADO. Motor 2C-4 respeita créditos semanais por dia de treino.",
  }
};

import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Navbar } from "@/components/landing/Navbar";
import { Hero } from "@/components/landing/Hero";
import { Features } from "@/components/landing/Features";
import { Schedule } from "@/components/landing/Schedule";
import { Plans } from "@/components/landing/Plans";
import { Footer } from "@/components/landing/Footer";
import { Helmet } from "react-helmet-async";

export const Route = createFileRoute("/")({
  component: LandingPage,
});

function LandingPage() {
  const { t } = useTranslation();

  return (
    <div className="min-h-screen bg-[#0D0D0F] text-[#F7F3EA] selection:bg-[#FB2C36] selection:text-white overflow-x-hidden font-sans">
      <Helmet>
        <title>Progressive BJJ | Checkmat - Jiu-Jitsu de Alto Nível</title>
        <meta name="description" content="A maior e mais técnica academia de Jiu-Jitsu da região. Metodologia Checkmat, ambiente profissional e foco em resultados." />
        <meta property="og:title" content="Progressive BJJ | Checkmat" />
        <meta property="og:description" content="Jiu-Jitsu de Alto Nível - Metodologia Checkmat." />
        <meta name="twitter:card" content="summary_large_image" />
      </Helmet>

      <Navbar />

      <main>
        <Hero />
        
        <section id="sobre" className="py-24 px-6 border-b border-[#2A2A2E]/30">
          <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-16 items-center">
            <div className="space-y-8 animate-in fade-in slide-in-from-left duration-700">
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
            <div className="relative aspect-[4/5] bg-[#2A2A2E] overflow-hidden grayscale hover:grayscale-0 transition-all duration-700 rounded-sm">
              <img 
                src="https://images.unsplash.com/photo-1552072092-7f9b8d63efcb?q=80&w=2070&auto=format&fit=crop" 
                alt="Treino BJJ" 
                className="w-full h-full object-cover"
                loading="lazy"
              />
              <div className="absolute inset-0 border-[20px] border-[#0D0D0F]/10"></div>
            </div>
          </div>
        </section>

        <Features />
        
        <section id="horarios" className="bg-[#0D0D0F]">
          <Schedule />
        </section>

        <section id="planos" className="bg-[#F7F3EA] text-[#0D0D0F]">
          <Plans />
        </section>
      </main>

      <Footer />
    </div>
  );
}
