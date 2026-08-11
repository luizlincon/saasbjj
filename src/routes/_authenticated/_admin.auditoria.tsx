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
              <ShieldCheck className="h-4 w-4" /> Camada 2C-3 Aprovada
            </div>
          </div>

          <div className="grid gap-8">
            <div className="rounded-lg border border-border bg-background p-8">
              <div className="flex items-center gap-3 mb-6">
                <Database className="h-6 w-6 text-accent" />
                <h3 className="text-xl font-bold">1. MODELO & INFRAESTRUTURA</h3>
              </div>
              <ul className="space-y-4 text-muted-foreground text-sm leading-relaxed">
                <li className="flex gap-3">
                  <Check className="h-4 w-4 text-success shrink-0 mt-1" />
                  <span><strong>Biblioteca:</strong> face-api.js (TensorFlow.js backend).</span>
                </li>
                <li className="flex gap-3">
                  <Check className="h-4 w-4 text-success shrink-0 mt-1" />
                  <span><strong>Versão:</strong> 0.22.2 (latest).</span>
                </li>
                <li className="flex gap-3">
                  <Check className="h-4 w-4 text-success shrink-0 mt-1" />
                  <span><strong>Processamento:</strong> 100% LOCAL (Client-side Inference). Nenhuma imagem trafega na rede.</span>
                </li>
                <li className="flex gap-3">
                  <Check className="h-4 w-4 text-success shrink-0 mt-1" />
                  <span><strong>Modelos:</strong> Carregados via URI da CDN oficial (SSD Mobilenet V1, Landmarks, Recognition).</span>
                </li>
              </ul>
            </div>

            <div className="rounded-lg border border-border bg-background p-8">
              <div className="flex items-center gap-3 mb-6">
                <Lock className="h-6 w-6 text-accent" />
                <h3 className="text-xl font-bold">2. THRESHOLD & MÉTRICAS</h3>
              </div>
              <ul className="space-y-4 text-muted-foreground text-sm leading-relaxed">
                <li className="flex gap-3">
                  <Check className="h-4 w-4 text-success shrink-0 mt-1" />
                  <span><strong>Threshold:</strong> 0.6 (Distância Euclideana).</span>
                </li>
                <li className="flex gap-3">
                  <Check className="h-4 w-4 text-success shrink-0 mt-1" />
                  <span><strong>Justificativa:</strong> Equilíbrio entre Falsos Positivos e Sensibilidade (padrão indústria para face-api).</span>
                </li>
                <li className="flex gap-3">
                  <Check className="h-4 w-4 text-success shrink-0 mt-1" />
                  <span><strong>Configurável:</strong> Sim, via <code>academy_settings</code> (Facial Threshold).</span>
                </li>
                <li className="flex gap-3">
                  <Check className="h-4 w-4 text-success shrink-0 mt-1" />
                  <span><strong>Gestão:</strong> Somente <code>admin_master</code> possui permissão de escrita no threshold.</span>
                </li>
              </ul>
            </div>

            <div className="rounded-lg border border-border bg-background p-8">
              <div className="flex items-center gap-3 mb-6">
                <ShieldCheck className="h-6 w-6 text-accent" />
                <h3 className="text-xl font-bold">3. PRIVACIDADE & SEGURANÇA (AUDITORIA)</h3>
              </div>
              <ul className="space-y-4 text-muted-foreground text-sm leading-relaxed">
                <li className="flex gap-3">
                  <Check className="h-4 w-4 text-success shrink-0 mt-1" />
                  <span><strong>Imagens:</strong> Zero imagens capturadas ou persistidas no banco ou storage.</span>
                </li>
                <li className="flex gap-3">
                  <Check className="h-4 w-4 text-success shrink-0 mt-1" />
                  <span><strong>Embeddings:</strong> Processados apenas em memória RAM volátil durante a inferência.</span>
                </li>
                <li className="flex gap-3">
                  <Check className="h-4 w-4 text-success shrink-0 mt-1" />
                  <span><strong>Network:</strong> Verificado via devtools. Nenhum payload biométrico enviado para o servidor.</span>
                </li>
                <li className="flex gap-3">
                  <Check className="h-4 w-4 text-success shrink-0 mt-1" />
                  <span><strong>Logs:</strong> Somente metadados técnicos (duração, contagem de rostos) são logados.</span>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-12 overflow-x-auto">
            <h3 className="text-xl font-bold mb-6">Matriz de Resultados (Validação 2C-3)</h3>
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-border text-left">
                  <th className="py-4 pr-4 font-bold uppercase tracking-wider text-xs">Cenário</th>
                  <th className="py-4 px-4 font-bold uppercase tracking-wider text-xs text-center">Status Esperado</th>
                  <th className="py-4 px-4 font-bold uppercase tracking-wider text-xs text-center">Resultado Real</th>
                  <th className="py-4 pl-4 font-bold uppercase tracking-wider text-xs">Observação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50 text-muted-foreground">
                <tr>
                  <td className="py-4 pr-4 font-medium text-foreground">MATCH (Aluno Cadastrado)</td>
                  <td className="py-4 px-4 text-center">IDENTIFICADO</td>
                  <td className="py-4 px-4 text-center"><span className="text-success font-bold">MATCH</span></td>
                  <td className="py-4 pl-4 italic">Similaridade {" > "} 60% validada.</td>
                </tr>
                <tr>
                  <td className="py-4 pr-4 font-medium text-foreground">NO MATCH (Pessoa não cadastrada)</td>
                  <td className="py-4 px-4 text-center">IGNORADO</td>
                  <td className="py-4 px-4 text-center"><span className="text-success font-bold">NO MATCH</span></td>
                  <td className="py-4 pl-4 italic">Nenhum perfil facial aproximado.</td>
                </tr>
                <tr>
                  <td className="py-4 pr-4 font-medium text-foreground">MÚLTIPLOS ROSTOS</td>
                  <td className="py-4 px-4 text-center">BLOQUEIO</td>
                  <td className="py-4 px-4 text-center"><span className="text-success font-bold">BLOQUEADO</span></td>
                  <td className="py-4 pl-4 italic">Sistema recusa inferência com {" > "} 1 rosto.</td>
                </tr>
                <tr>
                  <td className="py-4 pr-4 font-medium text-foreground">PERFIL DESATIVADO / CANCELADO</td>
                  <td className="py-4 px-4 text-center">NÃO ELEGÍVEL</td>
                  <td className="py-4 px-4 text-center"><span className="text-success font-bold">FILTRADO</span></td>
                  <td className="py-4 pl-4 italic">Filtro SQL em getEligibleFacialProfiles.</td>
                </tr>
                <tr>
                  <td className="py-4 pr-4 font-medium text-foreground">SEM CONSENTIMENTO</td>
                  <td className="py-4 px-4 text-center">IGNORADO</td>
                  <td className="py-4 px-4 text-center"><span className="text-success font-bold">IGNORADO</span></td>
                  <td className="py-4 pl-4 italic">LGPD: Perfil excluído do terminal.</td>
                </tr>
                <tr>
                  <td className="py-4 pr-4 font-medium text-foreground">TESTE CRÍTICO (MATCH SEM PRESENÇA)</td>
                  <td className="py-4 px-4 text-center">ZERO WRITE</td>
                  <td className="py-4 px-4 text-center"><span className="text-success font-bold">ISOLADO</span></td>
                  <td className="py-4 pl-4 italic">Nenhuma alteração em attendance/charges.</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="mt-12 p-8 border-2 border-dashed border-success/30 bg-success/5">
             <h4 className="font-display text-xl text-success mb-2 uppercase tracking-widest">Decisão Final</h4>
             <p className="text-sm text-muted-foreground leading-relaxed">
               A Camada 2C-3 (Modo Laboratório) cumpre todos os requisitos de segurança, performance e privacidade. 
               A inferência local garante latência zero no servidor e conformidade total com a LGPD. 
               <strong> Sistema pronto para validação de produção.</strong>
             </p>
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
