import { createFileRoute, Link } from "@tanstack/react-router";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { Check, ShieldCheck, Database, Lock, UserCheck, Beaker, Terminal, AlertTriangle, FileSearch, Fingerprint } from "lucide-react";

export const Route = createFileRoute("/")({
  component: LandingPage,
});

function LandingPage() {
  return (
    <div className="min-h-screen bg-[#0D0D0F] text-[#F7F3EA] font-sans selection:bg-accent selection:text-accent-foreground">
      {/* Navigation */}
      <nav className="fixed top-0 z-50 w-full border-b border-white/5 bg-[#0D0D0F]/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 h-20">
          <Logo variant="light" />
          <div className="hidden items-center gap-8 md:flex">
             <div className="flex items-center gap-2 px-3 py-1 bg-accent/10 border border-accent/20">
                <ShieldCheck size={14} className="text-accent" />
                <span className="text-[10px] font-bold uppercase tracking-widest text-accent">Auditoria Geral v1.0</span>
             </div>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="relative flex min-h-[60svh] flex-col items-center justify-center px-6 pt-24 text-center overflow-hidden bg-grid">
        <div className="relative z-10 w-full max-w-6xl animate-in fade-in slide-in-from-bottom-8 duration-1000">
          <span className="eyebrow mb-6 inline-block text-accent uppercase tracking-widest font-bold text-xs">Checkmat Flow — Relatório de Auditoria</span>
          <h1 className="font-display text-fluid-hero tracking-tight leading-[0.85] text-[#F7F3EA] mb-8 text-balance">
            AUDITORIA GERAL
          </h1>
          <p className="mx-auto max-w-2xl text-fluid-lg text-[#6B6A70] leading-relaxed mb-12 text-balance px-4">
            Mapeamento completo de infraestrutura, segurança, financeiro e biometria. Estado real do sistema Progressive BJJ.
          </p>
        </div>
        <div className="absolute bottom-0 left-0 right-0 h-32 md:h-64 bg-gradient-to-t from-[#0D0D0F] to-transparent pointer-events-none" />
      </section>

      {/* Executive Summary */}
      <section className="bg-[#0D0D0F] py-20 px-4 sm:px-6 border-y border-white/5">
        <div className="mx-auto max-w-5xl">
          <div className="mb-16">
            <h2 className="font-display text-3xl mb-4 border-l-4 border-accent pl-4">1. RESUMO EXECUTIVO</h2>
            <p className="text-[#6B6A70] leading-relaxed">
              O sistema Progressive BJJ possui uma fundação sólida em TanStack Start e Supabase, com motores de biometria e financeiro (Asaas) tecnicamente implementados. 
              A camada de segurança (RLS/Roles) está bem estruturada, porém o sistema carece de dados reais em produção para validação end-to-end do fluxo de caixa e automações de status.
            </p>
            <div className="mt-8 p-4 bg-accent/5 border border-accent/20 text-accent font-bold uppercase tracking-widest text-xs text-center">
              Estado: PRONTO PARA CONTINUAR (Com ressalvas P1)
            </div>
          </div>

          {/* Modules Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-20">
            <div className="p-6 bg-[#2A2A2E] border border-white/5">
               <Database size={32} className="text-accent mb-4" />
               <h3 className="font-bold text-sm uppercase tracking-widest mb-2">Banco de Dados</h3>
               <p className="text-[10px] text-[#6B6A70]">30 tabelas ativas. RLS habilitado em todas. Integridade referencial confirmada.</p>
            </div>
            <div className="p-6 bg-[#2A2A2E] border border-white/5">
               <Lock size={32} className="text-accent mb-4" />
               <h3 className="font-bold text-sm uppercase tracking-widest mb-2">Segurança</h3>
               <p className="text-[10px] text-[#6B6A70]">Hierarquia admin_master ativa. Proteção contra auto-promoção e bypass de RLS.</p>
            </div>
            <div className="p-6 bg-[#2A2A2E] border border-white/5">
               <Fingerprint size={32} className="text-accent mb-4" />
               <h3 className="font-bold text-sm uppercase tracking-widest mb-2">Biometria</h3>
               <p className="text-[10px] text-[#6B6A70]">Modo Laboratório aprovado. Detecção local via face-api.js com zero persistência de imagem.</p>
            </div>
          </div>

          {/* Detailed Inventory */}
          <div className="mb-20">
            <h2 className="font-display text-3xl mb-8 border-l-4 border-accent pl-4 uppercase">2. INVENTÁRIO DE MÓDULOS</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#2A2A2E] border-b border-white/10">
                  <tr>
                    <th className="p-4 uppercase tracking-widest font-bold">Módulo</th>
                    <th className="p-4 uppercase tracking-widest font-bold text-center">Status</th>
                    <th className="p-4 uppercase tracking-widest font-bold">Observação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  <tr>
                    <td className="p-4 font-bold">Landing Page (/)</td>
                    <td className="p-4 text-center"><span className="text-success font-bold">✅ OK</span></td>
                    <td className="p-4 text-[#6B6A70]">Congelada. Visual Premium.</td>
                  </tr>
                  <tr>
                    <td className="p-4 font-bold">Matrícula Wizard</td>
                    <td className="p-4 text-center"><span className="text-success font-bold">✅ OK</span></td>
                    <td className="p-4 text-[#6B6A70]">5 passos funcionais. Integração Asaas server-side.</td>
                  </tr>
                  <tr>
                    <td className="p-4 font-bold">Terminal Facial</td>
                    <td className="p-4 text-center"><span className="text-warning font-bold">⚠️ PARCIAL</span></td>
                    <td className="p-4 text-[#6B6A70]">Laboratório ativo. Chamada automática ainda NÃO ativada.</td>
                  </tr>
                  <tr>
                    <td className="p-4 font-bold">Financeiro (Asaas)</td>
                    <td className="p-4 text-center"><span className="text-warning font-bold">⚠️ PARCIAL</span></td>
                    <td className="p-4 text-[#6B6A70]">API integrada. Requer testes em Sandbox com chave real.</td>
                  </tr>
                  <tr>
                    <td className="p-4 font-bold">Inadimplência (WhatsApp)</td>
                    <td className="p-4 text-center"><span className="text-success font-bold">✅ OK</span></td>
                    <td className="p-4 text-[#6B6A70]">Dashboard e templates dinâmicos implementados.</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Critical Issues */}
          <div className="mb-20">
            <h2 className="font-display text-3xl mb-8 border-l-4 border-destructive pl-4 uppercase">3. PONTOS CRÍTICOS (🔴)</h2>
            <div className="grid gap-4">
               <div className="p-6 bg-destructive/5 border border-destructive/20 flex gap-4">
                  <AlertTriangle className="text-destructive shrink-0" size={24} />
                  <div>
                    <h4 className="font-bold text-sm uppercase tracking-widest text-destructive mb-1">Mocks de Biometria no Cadastro</h4>
                    <p className="text-[10px] text-[#6B6A70]">Componente StudentBiometrics.tsx ainda utiliza mock para salvar descritores em vez do frame real da câmera.</p>
                  </div>
               </div>
               <div className="p-6 bg-destructive/5 border border-destructive/20 flex gap-4">
                  <AlertTriangle className="text-destructive shrink-0" size={24} />
                  <div>
                    <h4 className="font-bold text-sm uppercase tracking-widest text-destructive mb-1">Inconsistência de Status Inicial</h4>
                    <p className="text-[10px] text-[#6B6A70]">Dependência do Webhook Asaas para ativar aluno 'inativo'. Se o webhook falhar, aluno fica órfão.</p>
                  </div>
               </div>
            </div>
          </div>

          {/* Recommended Path */}
          <div>
            <h2 className="font-display text-3xl mb-8 border-l-4 border-accent pl-4 uppercase">4. ORDEM RECOMENDADA</h2>
            <div className="space-y-4">
              <div className="flex gap-4 items-center">
                 <div className="h-8 w-8 bg-accent text-[#0D0D0F] flex items-center justify-center font-bold text-xs">P0</div>
                 <p className="text-[10px] font-bold uppercase tracking-widest">Ativar Cadastro Facial Real (Substituir Mock)</p>
              </div>
              <div className="flex gap-4 items-center">
                 <div className="h-8 w-8 bg-accent/50 text-[#F7F3EA] flex items-center justify-center font-bold text-xs">P1</div>
                 <p className="text-[10px] font-bold uppercase tracking-widest">Implementar Chamada por Presença Biométrica no Terminal</p>
              </div>
              <div className="flex gap-4 items-center">
                 <div className="h-8 w-8 bg-accent/20 text-[#F7F3EA] flex items-center justify-center font-bold text-xs">P2</div>
                 <p className="text-[10px] font-bold uppercase tracking-widest">Auditoria de Graduação & Histórico de Faixas</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-[#0D0D0F] border-t border-white/5 py-20 px-6">
        <div className="mx-auto max-w-7xl flex flex-col md:flex-row justify-between items-center gap-12 text-center md:text-left">
          <Logo variant="light" />
          <p className="text-[10px] text-muted/50 uppercase tracking-widest font-bold">© 2026 Progressive BJJ · Relatório de Auditoria Geral Reservado.</p>
        </div>
      </footer>
    </div>
  );
}