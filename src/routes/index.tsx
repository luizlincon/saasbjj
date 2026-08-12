/**
 * AUDITORIA FORENSE — LANDING PAGE RECRIADA
 * PROGRESSIVE BJJ
 *
 * MODO ESTRITAMENTE READ-ONLY.
 *
 * ATENÇÃO:
 * A Landing Page estava anteriormente congelada e preservada.
 * Foi identificado que ela aparentemente foi recriada/modificada novamente.
 *
 * NÃO ALTERAR NADA.
 *
 * NÃO editar arquivos.
 * NÃO restaurar arquivos.
 * NÃO criar arquivos.
 * NÃO criar migration.
 * NÃO alterar banco.
 * NÃO alterar RLS.
 * NÃO alterar secrets.
 * NÃO alterar Asaas.
 * NÃO alterar webhook.
 * NÃO alterar matrícula.
 * NÃO alterar biometria.
 * NÃO alterar área Admin.
 * NÃO alterar área Aluno.
 *
 * OBJETIVO:
 *
 * Descobrir exatamente o que aconteceu com a Landing Page e se alguma parte do sistema foi afetada.
 *
 * 1. ARQUIVO PRINCIPAL
 *
 * Inspecionar:
 *
 * src/routes/index.tsx
 *
 * Informar:
 *
 * - arquivo existe?
 * - data/estado atual;
 * - tamanho;
 * - componentes utilizados;
 * - imports;
 * - chamadas de serviços;
 * - rotas utilizadas;
 * - alterações relevantes.
 *
 * 2. HISTÓRICO
 *
 * Se houver Git/histórico disponível, comparar o estado atual com os estados anteriores.
 *
 * Identificar:
 *
 * - quando a Landing Page foi modificada/recriada;
 * - quais arquivos foram alterados;
 * - quais linhas foram adicionadas;
 * - quais linhas foram removidas;
 * - quais componentes foram substituídos.
 *
 * NÃO fazer checkout.
 * NÃO fazer revert.
 * NÃO fazer reset.
 *
 * Somente leitura.
 *
 * 3. COMPARAÇÃO VISUAL/ESTRUTURAL
 *
 * Mapear a Landing Page atual:
 *
 * - Header
 * - Hero
 * - CTA
 * - planos
 * - benefícios
 * - metodologia
 * - Kids
 * - Adulto
 * - horários
 * - depoimentos
 * - localização
 * - FAQ
 * - footer
 * - links
 * - botões
 *
 * Comparar com o estado anteriormente aprovado, se houver evidência no histórico.
 *
 * 4. INTEGRIDADE DO WIZARD
 *
 * Confirmar se a Landing Page continua apontando corretamente para a matrícula.
 *
 * Verificar:
 *
 * Landing Page
 * ↓
 * CTA
 * ↓
 * Matrícula
 * ↓
 * Wizard
 *
 * Não alterar o fluxo.
 *
 * 5. IMPACTO NO SISTEMA
 *
 * Pesquisar se a recriação da Landing Page alterou ou afetou:
 *
 * - src/routes/matricula.tsx
 * - componentes compartilhados
 * - CSS global
 * - design system
 * - assets
 * - rotas
 * - auth
 * - people
 * - students
 * - guardians
 * - enrollment
 * - charges
 * - Asaas
 * - webhook
 * - biometria
 * - terminal
 * - área Admin
 * - área Aluno.
 *
 * 6. IMPORTS E DEPENDÊNCIAS
 *
 * Detectar:
 *
 * - componentes removidos;
 * - componentes renomeados;
 * - imports quebrados;
 * - assets inexistentes;
 * - rotas inexistentes;
 * - links incorretos;
 * - dependências que foram alteradas.
 *
 * 7. BANCO DE DADOS
 *
 * NÃO alterar banco.
 *
 * Somente verificar se alguma alteração da Landing Page possui efeitos indiretos sobre funções ou APIs.
 *
 * 8. RESULTADO
 *
 * Entregar uma tabela:
 *
 * | Item | Antes | Agora | Alterado? | Impacto |
 * |---|---|---|---|---|
 *
 * 9. CLASSIFICAÇÃO
 *
 * P0 = perda/alteração crítica do sistema
 * P1 = alteração importante
 * P2 = alteração moderada
 * P3 = alteração visual/documental
 *
 * 10. CONCLUSÃO
 *
 * Responder obrigatoriamente:
 *
 * A) Landing Page foi recriada?
 * B) O conteúdo anterior foi perdido?
 * C) O design anterior foi alterado?
 * D) O wizard de matrícula foi afetado?
 * E) Alguma área interna foi afetada?
 * F) Existem arquivos quebrados?
 * G) Existe algo que precisa ser restaurado?
 * H) O que NÃO deve ser alterado?
 *
 * IMPORTANTE:
 *
 * NÃO corrigir nada.
 *
 * NÃO restaurar nada.
 *
 * NÃO editar nada.
 *
 * NÃO executar migrations.
 *
 * NÃO alterar banco.
 *
 * NÃO alterar Landing Page.
 *
 * Somente AUDITAR e entregar o relatório.
 *
 * PARE APÓS O RELATÓRIO.
 */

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
