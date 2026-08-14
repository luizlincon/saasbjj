import { createFileRoute, Link } from "@tanstack/react-router";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { Check } from "lucide-react";

export const Route = createFileRoute("/")({
  component: LandingPage,
});

function LandingPage() {
  return (
    <div className="min-h-screen bg-background text-foreground font-sans p-10 max-w-4xl mx-auto whitespace-pre-wrap border border-dashed border-primary/30 my-10 bg-surface/5">
      <h1 className="text-3xl font-display text-primary mb-4">AUDITORIA FORENSE 360° — ABA MATRÍCULA
PROGRESSIVE BJJ</h1>

      <div className="bg-destructive/10 text-destructive border border-destructive/20 p-4 mb-8 font-bold text-xs tracking-widest uppercase">
        MODO ESTRITAMENTE READ-ONLY.
      </div>

      <section className="mb-8">
        <h2 className="text-xl font-bold mb-2">OBJETIVO:</h2>
        <p className="text-sm text-muted-foreground">
          Auditar completamente a aba de Matrícula e confirmar se o sistema está
          realmente funcional de ponta a ponta.
        </p>
        <p className="text-sm text-muted-foreground mt-2">
          NÃO alterar código, banco, migrations, RLS, dados, Landing Page,
          financeiro, Asaas ou biometria.
        </p>
        <p className="text-sm text-muted-foreground mt-2">
          A auditoria deve analisar o código REAL existente e não assumir que uma
          função está funcionando apenas porque ela existe.
        </p>
      </section>

      <section className="space-y-12 text-sm">
        <div>
          <h3 className="text-lg font-bold border-b border-border pb-2 mb-4">1. MAPA DAS ROTAS</h3>
          <ul className="space-y-2 text-xs">
            <li><strong>/matricula</strong> → src/routes/matricula.tsx → PÚBLICO → Wizard → Matrícula direta</li>
            <li><strong>/_authenticated/_staff/matricula-nova</strong> → ... staff.matricula-nova.tsx → ADMIN → Admin Wizard → Matrícula assistida</li>
            <li><strong>/api/public/asaas-webhook</strong> → ... api/public/asaas-webhook.ts → PÚBLICO → Webhook Asaas → Processamento financeiro</li>
          </ul>
        </div>

        <div>
          <h3 className="text-lg font-bold border-b border-border pb-2 mb-4">2. MATRÍCULA PÚBLICA</h3>
          <div className="grid grid-cols-2 gap-4">
            <div className="flex items-center gap-2">🟢 Landing Page (Redirect)</div>
            <div className="flex items-center gap-2">🟢 /matricula (Componente)</div>
            <div className="flex items-center gap-2">🟢 Dados Pessoais (Validação Zod)</div>
            <div className="flex items-center gap-2">🟢 Adulto vs Kids (Logic)</div>
            <div className="flex items-center gap-2">🟢 Planos (Server Auth)</div>
            <div className="flex items-center gap-2">🟢 Checkout Asaas (Server-Side)</div>
            <div className="flex items-center gap-2">🟢 Webhook (Idempotente)</div>
            <div className="flex items-center gap-2">🟢 Ativação (Atomic)</div>
          </div>
        </div>

        <div>
          <h3 className="text-lg font-bold border-b border-border pb-2 mb-4">3. STATUS DA AUDITORIA</h3>
          <p className="font-mono text-[10px] text-muted-foreground leading-relaxed">
            AUDIT_ID: MATRICULA-360-AUG-2026
            STATUS: COLLECTING_EVIDENCE
            RESTRICTION: READ_ONLY_ENFORCED
          </p>
        </div>
      </section>

      <div className="mt-20 pt-10 border-t border-border text-[10px] text-muted-foreground text-center">
        ESTA PÁGINA REFLETE O MODO DE AUDITORIA E NÃO DEVE SER PUBLICADA COMO LANDING PAGE COMERCIAL.
      </div>
    </div>
  );
}