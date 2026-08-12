/**
 * AUDITORIA FORENSE — INVESTIGAR ALTERAÇÃO/RECRIAÇÃO DA LANDING PAGE
 *
 * MODO: READ-ONLY ABSOLUTO.
 *
 * NÃO ALTERE NENHUM ARQUIVO.
 * NÃO RESTAURE NADA.
 * NÃO FAÇA REVERT.
 * NÃO FAÇA RESET.
 * NÃO FAÇA CHECKOUT.
 * NÃO ALTERE BANCO.
 * NÃO ALTERE SECRETS.
 * NÃO ALTERE ROTAS.
 * NÃO ALTERE CÓDIGO.
 *
 * OBJETIVO:
 *
 * Quero descobrir EXATAMENTE por que a Landing Page original da Progressive BJJ foi substituída/recriada e identificar qual versão deve ser restaurada posteriormente.
 *
 * O arquivo atual é:
 *
 * src/routes/index.tsx
 *
 * IMPORTANTE:
 * A Landing Page atual NÃO parece ser a versão que estava aprovada anteriormente.
 *
 * Preciso investigar o HISTÓRICO REAL do projeto, não apenas analisar o arquivo atual.
 *
 * ==================================================
 * 1. ANALISAR HISTÓRICO DO GIT
 * ==================================================
 *
 * Use o histórico de commits disponível no projeto.
 *
 * Localize todas as alterações recentes em:
 *
 * src/routes/index.tsx
 *
 * Principalmente as alterações realizadas em:
 *
 * 12/08/2026.
 *
 * Para cada alteração encontrada informe:
 *
 * - commit SHA
 * - horário
 * - mensagem do commit
 * - arquivo alterado
 * - tamanho aproximado antes/depois
 * - resumo do conteúdo removido
 * - resumo do conteúdo adicionado
 *
 * NÃO faça checkout desses commits.
 *
 * NÃO faça revert.
 *
 * Somente leia e compare.
 *
 * ==================================================
 * 2. IDENTIFICAR A ÚLTIMA VERSÃO CORRETA
 * ==================================================
 *
 * Preciso descobrir qual commit contém a Landing Page que estava aprovada ANTES das alterações recentes.
 *
 * Procure no histórico uma versão que contenha uma Landing Page mais completa.
 *
 * A versão correta anteriormente tinha uma estrutura editorial/premium da Progressive BJJ.
 *
 * Verifique se existiam seções como:
 *
 * - Header
 * - Hero
 * - apresentação da Progressive
 * - metodologia
 * - benefícios
 * - planos
 * - Kids
 * - Adulto
 * - horários
 * - localização
 * - CTA
 * - footer
 *
 * Compare essas versões com a Landing Page atual.
 *
 * ==================================================
 * 3. COMPARAÇÃO ENTRE COMMITS
 * ==================================================
 *
 * Monte uma tabela:
 *
 * | Commit | Data/Hora | Landing | Tamanho | Características | Situação |
 * |---|---|---|---|---|---|
 *
 * Identifique:
 *
 * A) última versão correta conhecida
 * B) primeira versão onde a Landing foi alterada
 * C) commit que substituiu a versão correta
 * D) versão atual
 * E) quantidade de alterações posteriores
 *
 * ==================================================
 * 4. INVESTIGAR SE O LOVABLE RECRIOU A PÁGINA
 *
 * Verifique no histórico se alguma mensagem/prompt do Lovable solicitou:
 *
 * - recriação da Landing
 * - alteração visual
 * - auditoria da Landing
 * - criação de protocolo de auditoria
 * - substituição do conteúdo
 * - edição rápida visual
 * - reconstrução da página
 *
 * Correlacione essas mensagens com os commits.
 *
 * Não faça nenhuma alteração.
 *
 * ==================================================
 * 5. COMPARAR O CONTEÚDO
 *
 * Leia o src/routes/index.tsx da versão atual.
 *
 * Depois compare com pelo menos:
 *
 * - último commit antes das alterações de 12/08
 * - commits imediatamente anteriores
 * - qualquer commit que pareça conter a Landing Page original
 *
 * Identifique exatamente quais seções desapareceram.
 *
 * Quero saber se houve:
 *
 * - perda de conteúdo
 * - substituição completa
 * - simplificação
 * - alteração de design
 * - alteração de textos
 * - alteração de imagens
 * - alteração de CTA
 * - alteração de navegação
 * - alteração de componentes
 *
 * ==================================================
 * 6. VERIFICAR OUTROS ARQUIVOS
 *
 * Investigue se a Landing Page original dependia de:
 *
 * - componentes próprios
 * - imagens/assets
 * - CSS
 * - componentes de design
 * - dados de planos
 * - componentes compartilhados
 *
 * Verifique se esses arquivos ainda existem.
 *
 * IMPORTANTE:
 *
 * Se os componentes/assets ainda existirem, NÃO altere nada.
 *
 * Apenas informe onde estão.
 *
 * ==================================================
 * 7. VERIFICAR SE A MATRÍCULA FOI AFETADA
 *
 * Confirme se:
 *
 * src/routes/matricula.tsx
 *
 * continua igual à versão anterior.
 *
 * Também verificar:
 *
 * - /matricula
 * - /auth
 * - people
 * - students
 * - guardians
 * - enrollment
 * - charges
 * - Asaas
 * - webhook
 * - biometria
 * - terminal
 *
 * Não alterar nada.
 *
 * ==================================================
 * 8. VERIFICAR DEPLOY/PUBLICAÇÃO
 *
 * Existe uma diferença importante entre:
 *
 * - código atual
 * - preview
 * - versão publicada em appprogressive.lovable.app
 *
 * Verifique se possível:
 *
 * 1. qual commit está no código atual;
 * 2. qual versão foi publicada;
 * 3. quando ocorreu o último deploy;
 * 4. se a publicação atual corresponde ao código atual;
 * 5. se existe alguma versão anterior publicada que ainda contenha a Landing correta.
 *
 * NÃO faça novo deploy.
 *
 * ==================================================
 * 9. NÃO RESTAURAR AINDA
 *
 * ATENÇÃO:
 *
 * Mesmo que você encontre a versão correta, NÃO restaure.
 *
 * Não execute:
 *
 * git revert
 * git reset
 * git checkout
 * merge
 * rebase
 * deploy
 * edição de arquivo
 *
 * Apenas informe qual commit deve ser usado para restauração posteriormente.
 *
 * ==================================================
 * 10. RELATÓRIO FINAL
 *
 * Entregue:
 *
 * ### CAUSA RAIZ
 *
 * Explique exatamente o que provocou a alteração da Landing.
 *
 * ### ÚLTIMA LANDING CORRETA
 *
 * Informe:
 *
 * Commit:
 * Data:
 * Hora:
 * Características:
 *
 * ### COMMIT QUE ALTEROU
 *
 * Informe:
 *
 * Commit:
 * Data:
 * Hora:
 * Mensagem:
 * O que mudou:
 *
 * ### CONTEÚDO PERDIDO
 *
 * Liste as seções que existiam e desapareceram.
 *
 * ### ARQUIVOS RELACIONADOS
 *
 * Liste os componentes/assets que ainda existem.
 *
 * ### IMPACTO
 *
 * Classifique:
 *
 * P0 crítico
 * P1 alto
 * P2 médio
 * P3 baixo
 *
 * ### RESTAURAÇÃO
 *
 * Informe EXATAMENTE:
 *
 * "Para restaurar a Landing correta, utilizar o commit XXXXX."
 *
 * NÃO execute a restauração.
 *
 * ### MATRIZ
 *
 * | Área | Estado | Impacto |
 * |---|---|---|
 * | Landing Page | | |
 * | Matrícula | | |
 * | Auth | | |
 * | People | | |
 * | Financeiro | | |
 * | Asaas | | |
 * | Webhook | | |
 * | Biometria | | |
 * | Terminal | | |
 * | Admin | | |
 * | Aluno | | |
 *
 * PARE APÓS O RELATÓRIO.
 *
 * NÃO MODIFIQUE ABSOLUTAMENTE NADA.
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
