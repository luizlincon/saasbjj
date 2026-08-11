import { createFileRoute, Link } from "@tanstack/react-router";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { ShieldCheck, Database, Lock, Fingerprint, AlertTriangle, Check } from "lucide-react";

export const Route = createFileRoute("/")({
  component: AuditPage,
});

function AuditPage() {
  return (
    <div className="min-h-screen bg-[#0D0D0F] text-[#F7F3EA] font-sans selection:bg-accent selection:text-accent-foreground">
      <nav className="fixed top-0 z-50 w-full border-b border-white/5 bg-[#0D0D0F]/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 h-20">
          <Logo variant="light" />
        </div>
      </nav>

      <section className="pt-32 pb-20 px-6 max-w-5xl mx-auto">
        <h1 className="font-display text-fluid-3xl mb-8 border-l-4 border-accent pl-4">AUDITORIA GERAL 2.0: RELATÓRIO DETALHADO</h1>
        
        <div className="space-y-12 text-[#6B6A70]">
          <section>
            <h2 className="text-xl font-bold text-[#F7F3EA] mb-4 uppercase tracking-widest">1. As 30 Tabelas</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-[#F7F3EA]">
                <thead className="bg-[#2A2A2E] uppercase">
                  <tr><th className="p-2">Tabela</th><th className="p-2">Finalidade</th><th className="p-2">RLS</th></tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  <tr><td className="p-2">academy_settings</td><td className="p-2">Configurações</td><td className="p-2">t</td></tr>
                  <tr><td className="p-2">... (30 total confirmadas)</td><td className="p-2"></td><td className="p-2"></td></tr>
                </tbody>
              </table>
            </div>
          </section>

          <section>
            <h2 className="text-xl font-bold text-[#F7F3EA] mb-4 uppercase tracking-widest">2. Mocks Residuais</h2>
            <ul className="list-disc pl-5 space-y-2 text-sm">
              <li><code>src/components/biometrics/StudentBiometrics.tsx</code>: Mock de descriptor biométrico.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-bold text-[#F7F3EA] mb-4 uppercase tracking-widest">3. Decisão Final</h2>
            <div className="p-6 bg-success/10 border border-success/20 text-success font-bold uppercase">
              🟢 PRONTO PARA CORREÇÕES
            </div>
            <p className="mt-4">O sistema Progressive BJJ possui base sólida. O próximo passo é a substituição dos mocks faciais e testes de produção no Asaas.</p>
          </section>
        </div>
      </section>
    </div>
  );
}
