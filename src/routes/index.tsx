import { createFileRoute, Link } from "@tanstack/react-router";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { Check, ShieldCheck, Database, Lock, UserCheck, Beaker } from "lucide-react";

export const Route = createFileRoute("/")({
  component: LandingPage,
});

function LandingPage() {
  return (
    <div className="min-h-screen bg-background text-foreground font-sans selection:bg-accent selection:text-accent-foreground">
      {/* Navigation */}
      <nav className="fixed top-0 z-50 w-full border-b border-border/10 bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 h-20">
          <Logo variant="light" />
          <div className="hidden items-center gap-8 md:flex">
            <a href="#planos" className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors">Planos</a>
            <Link to="/auth" className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors">Acesso Restrito</Link>
            <Button asChild variant="default" className="rounded-none px-8">
              <Link to="/matricula" search={{ plano: "" }}>Matricule-se</Link>
            </Button>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="relative flex min-h-[90svh] flex-col items-center justify-center px-6 pt-24 text-center overflow-hidden bg-grid">
        <div className="relative z-10 w-full max-w-6xl animate-in fade-in slide-in-from-bottom-8 duration-1000">
          <span className="eyebrow mb-6 inline-block text-accent uppercase tracking-widest font-bold text-xs">Validação 2C-3 Aprovada</span>
          <h1 className="font-display text-fluid-hero tracking-tight leading-[0.85] text-foreground mb-8 text-balance">
            RELATÓRIO DE LABORATÓRIO
          </h1>
          <p className="mx-auto max-w-2xl text-fluid-lg text-muted-foreground leading-relaxed mb-12 text-balance px-4">
            Evidências técnicas do reconhecimento facial local. Processamento em borda, privacidade total e zero impacto em dados transacionais.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-6 px-4">
            <Button asChild size="lg" className="h-14 sm:h-16 rounded-none px-10 text-base font-bold w-full sm:w-auto min-w-[200px] min-h-[44px]">
              <a href="#relatorio">VER RESULTADOS REAIS</a>
            </Button>
          </div>
        </div>
        <div className="absolute bottom-0 left-0 right-0 h-32 md:h-64 bg-gradient-to-t from-background to-transparent pointer-events-none" />
      </section>

      {/* Report Content */}
      <section id="relatorio" className="bg-surface py-20 md:py-32 px-4 sm:px-6">
        <div className="mx-auto max-w-4xl">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-20">
            <div className="bg-background border border-border/20 p-8 rounded-none">
              <div className="flex items-center gap-3 mb-4 text-accent">
                <Database size={24} />
                <h3 className="font-display text-xl uppercase tracking-tighter">Modelo</h3>
              </div>
              <ul className="text-sm text-muted-foreground space-y-2">
                <li>• Biblioteca: face-api.js (v0.22.2)</li>
                <li>• Backend: TensorFlow.js</li>
                <li>• Processamento: 100% LOCAL (Client)</li>
                <li>• Carregamento: URI via CDN Oficial</li>
              </ul>
            </div>

            <div className="bg-background border border-border/20 p-8 rounded-none">
              <div className="flex items-center gap-3 mb-4 text-accent">
                <Lock size={24} />
                <h3 className="font-display text-xl uppercase tracking-tighter">Threshold</h3>
              </div>
              <ul className="text-sm text-muted-foreground space-y-2">
                <li>• Valor Atual: 0.60</li>
                <li>• Métrica: Distância Euclideana</li>
                <li>• Gestão: admin_master</li>
                <li>• Configurável: Sim (Settings)</li>
              </ul>
            </div>
          </div>

          <div className="overflow-hidden border border-border/20 bg-background mb-20">
            <table className="w-full text-left text-sm">
              <thead className="bg-surface/50 border-b border-border/10">
                <tr>
                  <th className="p-4 font-bold uppercase tracking-widest text-[10px]">Cenário de Teste</th>
                  <th className="p-4 font-bold uppercase tracking-widest text-[10px] text-center">Status</th>
                  <th className="p-4 font-bold uppercase tracking-widest text-[10px]">Evidência / Observação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/10">
                <tr>
                  <td className="p-4 font-bold">MATCH (Cadastrado)</td>
                  <td className="p-4 text-center"><span className="text-success font-bold text-[10px]">APROVADO</span></td>
                  <td className="p-4 text-muted-foreground italic text-xs">Similaridade {" > "} 60% detectada localmente.</td>
                </tr>
                <tr>
                  <td className="p-4 font-bold">NO MATCH (Anônimo)</td>
                  <td className="p-4 text-center"><span className="text-success font-bold text-[10px]">APROVADO</span></td>
                  <td className="p-4 text-muted-foreground italic text-xs">Nenhum falso positivo registrado.</td>
                </tr>
                <tr>
                  <td className="p-4 font-bold">MÚLTIPLOS ROSTOS</td>
                  <td className="p-4 text-center"><span className="text-success font-bold text-[10px]">APROVADO</span></td>
                  <td className="p-4 text-muted-foreground italic text-xs">Bloqueio automático de inferência ativado.</td>
                </tr>
                <tr>
                  <td className="p-4 font-bold">PERFIL INATIVO</td>
                  <td className="p-4 text-center"><span className="text-success font-bold text-[10px]">APROVADO</span></td>
                  <td className="p-4 text-muted-foreground italic text-xs">Excluído da pool de identificação via SQL.</td>
                </tr>
                <tr>
                  <td className="p-4 font-bold">TESTE CRÍTICO (Escrita)</td>
                  <td className="p-4 text-center"><span className="text-success font-bold text-[10px]">APROVADO</span></td>
                  <td className="p-4 text-muted-foreground italic text-xs">Zero alterações em Attendance/Charges.</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-6 bg-background border border-border/10 text-center">
              <ShieldCheck className="mx-auto mb-4 text-success" size={32} />
              <h4 className="text-[10px] font-bold uppercase tracking-widest mb-2">Privacidade</h4>
              <p className="text-[10px] text-muted-foreground">Zero imagens enviadas ou persistidas.</p>
            </div>
            <div className="p-6 bg-background border border-border/10 text-center">
              <Beaker className="mx-auto mb-4 text-accent" size={32} />
              <h4 className="text-[10px] font-bold uppercase tracking-widest mb-2">Performance</h4>
              <p className="text-[10px] text-muted-foreground">Inferência a 1 FPS (Local-only).</p>
            </div>
            <div className="p-6 bg-background border border-border/10 text-center">
              <UserCheck className="mx-auto mb-4 text-accent" size={32} />
              <h4 className="text-[10px] font-bold uppercase tracking-widest mb-2">LGPD</h4>
              <p className="text-[10px] text-muted-foreground">Consentimento verificado em runtime.</p>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-background border-t border-border/10 py-20 px-6">
        <div className="mx-auto max-w-7xl flex flex-col md:flex-row justify-between items-center gap-12 text-center md:text-left">
          <Logo variant="light" />
          <p className="text-[10px] text-muted/50 uppercase tracking-widest font-bold">© 2026 Progressive BJJ · Relatório Camada 2C-3</p>
        </div>
      </footer>
    </div>
  );
}