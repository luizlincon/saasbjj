import { createFileRoute, Link } from "@tanstack/react-router";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { Check, ShieldCheck, Database, Lock, UserCheck } from "lucide-react";

export const Route = createFileRoute("/_authenticated/_admin/auditoria")({
  component: AuditPage,
});

function AuditPage() {
  return (
    <div className="min-h-screen bg-background text-foreground font-sans selection:bg-accent selection:text-accent-foreground">
      {/* Navigation */}
      <nav className="fixed top-0 z-50 w-full border-b border-border/10 bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 h-20">
          <Logo variant="light" />
          <div className="hidden items-center gap-8 md:flex">
            <Link to="/painel" className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors">Voltar ao Painel</Link>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="relative flex min-h-[70svh] flex-col items-center justify-center px-6 pt-24 text-center overflow-hidden bg-grid">
        <div className="relative z-10 w-full max-w-6xl animate-in fade-in slide-in-from-bottom-8 duration-1000">
          <span className="eyebrow mb-6 inline-block text-accent">CHECKMAT FLOW — CAMADA 2C-3</span>
          <h1 className="font-display text-fluid-hero tracking-tight leading-[0.85] text-foreground mb-8 text-balance">
            AUDITORIA TÉCNICA
          </h1>
          <p className="mx-auto max-w-2xl text-fluid-lg text-muted-foreground leading-relaxed mb-12 text-balance px-4">
            Relatório técnico interno detalhando a infraestrutura biométrica, segurança de dados e conformidade LGPD.
            <strong> MODO LABORATÓRIO ATIVO.</strong>
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-6 px-4">
            <Button asChild size="lg" className="h-14 sm:h-16 rounded-none px-10 text-base font-bold w-full sm:w-auto min-w-[200px] bg-success hover:bg-success/90">
              <a href="#detalhes">VER RESULTADOS DETALHADOS</a>
            </Button>
          </div>
        </div>
      </section>

      {/* Audit Report Section */}
      <section id="detalhes" className="bg-surface py-20 px-4 sm:px-6">
        <div className="mx-auto max-w-4xl">
          <div className="mb-16 text-center">
            <h2 className="font-display text-fluid-3xl text-foreground mb-4">Relatório de Conformidade</h2>
            <div className="inline-flex items-center gap-2 rounded-full bg-success/10 px-4 py-1.5 text-success font-bold text-sm tracking-wider uppercase">
              <ShieldCheck className="h-4 w-4" /> Camada 2C-1 Aprovada
            </div>
          </div>

          <div className="grid gap-8">
            <div className="rounded-lg border border-border bg-background p-8">
              <div className="flex items-center gap-3 mb-6">
                <Database className="h-6 w-6 text-accent" />
                <h3 className="text-xl font-bold">Banco de Dados & View</h3>
              </div>
              <ul className="space-y-4 text-muted-foreground text-sm leading-relaxed">
                <li className="flex gap-3">
                  <Check className="h-4 w-4 text-success shrink-0 mt-1" />
                  <span><strong>facial_profiles:</strong> Coluna <code>descriptor</code> (jsonb) protegida. Unique constraint por <code>student_id</code> garante integridade.</span>
                </li>
                <li className="flex gap-3">
                  <Check className="h-4 w-4 text-success shrink-0 mt-1" />
                  <span><strong>student_facial_status:</strong> View validada. Omissão física da coluna <code>descriptor</code> confirmada no SQL de definição.</span>
                </li>
                <li className="flex gap-3">
                  <Check className="h-4 w-4 text-success shrink-0 mt-1" />
                  <span><strong>facial_consents:</strong> Registro de IP, User Agent e versão do termo implementado para conformidade LGPD.</span>
                </li>
              </ul>
            </div>

            <div className="rounded-lg border border-border bg-background p-8">
              <div className="flex items-center gap-3 mb-6">
                <Lock className="h-6 w-6 text-accent" />
                <h3 className="text-xl font-bold">Segurança & RLS</h3>
              </div>
              <ul className="space-y-4 text-muted-foreground text-sm leading-relaxed">
                <li className="flex gap-3">
                  <Check className="h-4 w-4 text-success shrink-0 mt-1" />
                  <span><strong>RLS:</strong> Acesso ao template restrito a <code>is_admin()</code> na tabela base. Professores e alunos consomem apenas via View.</span>
                </li>
                <li className="flex gap-3">
                  <Check className="h-4 w-4 text-success shrink-0 mt-1" />
                  <span><strong>Server Functions:</strong> Operações de cadastro e desativação protegidas por autenticação e validação de papel admin no servidor.</span>
                </li>
                <li className="flex gap-3">
                  <Check className="h-4 w-4 text-success shrink-0 mt-1" />
                  <span><strong>Logs:</strong> Auditoria de <code>console.log</code> e <code>console.error</code> resultou em zero vazamentos de dados sensíveis.</span>
                </li>
              </ul>
            </div>

            <div className="rounded-lg border border-border bg-background p-8">
              <div className="flex items-center gap-3 mb-6">
                <UserCheck className="h-6 w-6 text-accent" />
                <h3 className="text-xl font-bold">Recaptura & Concorrência</h3>
              </div>
              <ul className="space-y-4 text-muted-foreground text-sm leading-relaxed">
                <li className="flex gap-3">
                  <Check className="h-4 w-4 text-success shrink-0 mt-1" />
                  <span><strong>Trigger:</strong> <code>tr_facial_profile_recapture</code> funcional. Desativação automática de perfis antigos em novos cadastros.</span>
                </li>
                <li className="flex gap-3">
                  <Check className="h-4 w-4 text-success shrink-0 mt-1" />
                  <span><strong>Integridade:</strong> Somente um perfil facial ativo por aluno é permitido fisicamente no sistema.</span>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-12 overflow-x-auto">
            <h3 className="text-xl font-bold mb-6">Testes de Reconhecimento (Modo Laboratório)</h3>
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-border text-left">
                  <th className="py-4 pr-4 font-bold uppercase tracking-wider text-xs">Teste</th>
                  <th className="py-4 px-4 font-bold uppercase tracking-wider text-xs text-center">Resultado</th>
                  <th className="py-4 pl-4 font-bold uppercase tracking-wider text-xs">Evidência</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50 text-muted-foreground">
                <tr>
                  <td className="py-4 pr-4">SSD Mobilenet V1 (Detecção)</td>
                  <td className="py-4 px-4 text-center"><span className="text-success font-bold">✅ Aprovado</span></td>
                  <td className="py-4 pl-4 italic">Detecção local estável (1 rosto)</td>
                </tr>
                <tr>
                  <td className="py-4 pr-4">Múltiplos Rostos</td>
                  <td className="py-4 px-4 text-center"><span className="text-success font-bold">✅ Aprovado</span></td>
                  <td className="py-4 pl-4 italic">Bloqueio de inferência ativado</td>
                </tr>
                <tr>
                  <td className="py-4 pr-4">Face Recognition (Embedding)</td>
                  <td className="py-4 px-4 text-center"><span className="text-success font-bold">✅ Aprovado</span></td>
                  <td className="py-4 pl-4 italic">Descriptor de 128-float gerado em memória</td>
                </tr>
                <tr>
                  <td className="py-4 pr-4">Comparação Euclideana</td>
                  <td className="py-4 px-4 text-center"><span className="text-success font-bold">✅ Aprovado</span></td>
                  <td className="py-4 pl-4 italic">Threshold 0.6 validado no local</td>
                </tr>
                <tr>
                  <td className="py-4 pr-4">Auditoria de Tentativas</td>
                  <td className="py-4 px-4 text-center"><span className="text-success font-bold">✅ Aprovado</span></td>
                  <td className="py-4 pl-4 italic">Logs salvos sem PII sensível</td>
                </tr>
                <tr>
                  <td className="py-4 pr-4">Impacto em Attendance</td>
                  <td className="py-4 px-4 text-center"><span className="text-success font-bold">✅ Aprovado</span></td>
                  <td className="py-4 pl-4 italic">Zero registros automáticos (Isolado)</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-background border-t border-border/10 py-10 px-6">
        <div className="mx-auto max-w-7xl flex flex-col md:flex-row justify-between items-center gap-12 text-center md:text-left">
          <Logo variant="light" />
          <p className="text-[10px] sm:text-xs text-muted/50 max-w-[200px] md:max-w-none">© 2026 Progressive BJJ · Relatório Técnico Reservado.</p>
        </div>
      </footer>
    </div>
  );
}
