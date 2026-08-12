/**
 * IMPLEMENTAÇÃO — CADASTRO DE BIOMETRIA FACIAL PELO ADMIN
 * PROGRESSIVE BJJ
 * 
 * IMPORTANTE:
 * NÃO ALTERAR O FLUXO DE MATRÍCULA.
 * 
 * A matrícula pública deve permanecer EXATAMENTE como está atualmente.
 * 
 * NÃO adicionar:
 * - câmera no Wizard;
 * - foto no cadastro público;
 * - consentimento biométrico no Wizard;
 * - novos passos na matrícula;
 * - campos adicionais no cadastro público;
 * - qualquer bloqueio relacionado à biometria durante a matrícula.
 * 
 * O aluno deve continuar podendo:
 * 
 * Cadastro
 * → escolha do plano
 * → escolha da turma
 * → aceite
 * → pagamento
 * → confirmação da matrícula
 * → acesso criado normalmente.
 * 
 * A biometria será cadastrada POSTERIORMENTE pelo ADMIN.
 * 
 * ==================================================
 * OBJETIVO
 * ==================================================
 * 
 * Criar uma funcionalidade na Área Administrativa para que o administrador possa abrir o cadastro de qualquer aluno e realizar o cadastro da biometria facial.
 * 
 * Fluxo:
 * 
 * Admin
 * → Área de Alunos
 * → abre cadastro do aluno
 * → seção "Biometria Facial"
 * → cadastrar biometria
 * → câmera do dispositivo
 * → captura do rosto
 * → consentimento
 * → processamento
 * → salvar facial_profile
 * → aluno pronto para reconhecimento facial.
 * 
 * ==================================================
 * DISPOSITIVO
 * ==================================================
 * 
 * A captura deve funcionar em:
 * 
 * 1. Webcam de computador/notebook.
 * 2. Câmera do celular do administrador.
 * 3. Tablet, se o navegador disponibilizar câmera.
 * 
 * Utilizar a API padrão do navegador:
 * 
 * navigator.mediaDevices.getUserMedia()
 * 
 * Solicitar somente a câmera necessária.
 * 
 * Não exigir upload de foto se a câmera estiver disponível.
 * 
 * A interface deve detectar automaticamente o dispositivo disponível.
 * 
 * ==================================================
 * INTERFACE ADMIN
 * ==================================================
 * 
 * Dentro do cadastro do aluno, criar uma seção:
 * 
 * "BIOMETRIA FACIAL"
 * 
 * Estados possíveis:
 * 
 * 1. Não cadastrada
 * 2. Aguardando consentimento
 * 3. Cadastrada
 * 4. Ativa
 * 5. Inativa
 * 6. Erro no cadastro
 * 
 * Exibir algo como:
 * 
 * BIOMETRIA FACIAL
 * Status: Não cadastrada
 * 
 * [CADASTRAR BIOMETRIA]
 * 
 * Ao clicar:
 * 
 * Abrir modal/página de captura.
 * 
 * ==================================================
 * CAPTURA
 * ==================================================
 * 
 * Tela:
 * 
 * "Cadastro de reconhecimento facial"
 * 
 * Exibir a câmera ao vivo.
 * 
 * Orientação:
 * 
 * "Posicione o rosto dentro da área indicada."
 * 
 * Validar:
 * 
 * - rosto detectado;
 * - exatamente um rosto;
 * - distância adequada;
 * - imagem suficientemente clara;
 * - enquadramento adequado.
 * 
 * Não permitir cadastro se:
 * 
 * - nenhum rosto for detectado;
 * - houver múltiplos rostos;
 * - a captura estiver inadequada.
 * 
 * Mensagem:
 * 
 * "Não foi possível identificar um rosto válido. Ajuste sua posição e tente novamente."
 * 
 * ==================================================
 * CONSENTIMENTO
 * ==================================================
 * 
 * O consentimento deve acontecer NO ADMIN, antes do cadastro biométrico.
 * 
 * Para adulto:
 * 
 * "O aluno autoriza o cadastro de sua biometria facial para controle de acesso e frequência?"
 * 
 * Para Kids:
 * 
 * "O responsável autoriza o cadastro da biometria facial da criança para controle de acesso e frequência?"
 * 
 * Não registrar biometria sem consentimento.
 * 
 * Utilizar a estrutura existente de:
 * 
 * facial_consents
 * 
 * Não criar uma segunda estrutura de consentimento se a atual já atender ao requisito.
 * 
 * Registrar, quando suportado pela estrutura existente:
 * 
 * - student_id
 * - consent_given
 * - IP
 * - user agent
 * - data/hora
 * - administrador responsável pelo procedimento
 * 
 * ==================================================
 * BIOMETRIA
 * ==================================================
 * 
 * REUTILIZAR A INFRAESTRUTURA BIOMÉTRICA EXISTENTE.
 * 
 * Antes de criar qualquer código novo, localizar e reutilizar:
 * 
 * - enrollFacialProfile
 * - enrollFacialProfileInternal
 * - facial_profiles
 * - facial_consents
 * - processor.ts
 * - TerminalCamera.tsx
 * - registerFacialAttendance
 * - getEligibleFacialProfiles
 * 
 * Não duplicar o motor de reconhecimento facial.
 * 
 * A captura administrativa deve alimentar o MESMO mecanismo biométrico utilizado pelo Terminal.
 * 
 * ==================================================
 * IDENTIDADE
 * ==================================================
 * 
 * A biometria pertence ao:
 * 
 * student_id
 * 
 * A cadeia continua:
 * 
 * people
 * ↓
 * students
 * ↓
 * facial_profiles
 * 
 * NÃO criar biometria vinculada diretamente ao guardian.
 * 
 * Para Kids:
 * 
 * guardian
 * ↓
 * guardian_students
 * ↓
 * student
 * ↓
 * facial_profile
 * 
 * A biometria é sempre da criança.
 * 
 * Para adulto:
 * 
 * student
 * ↓
 * facial_profile
 * 
 * ==================================================
 * REGRA CRÍTICA
 * ==================================================
 * 
 * NÃO criar um novo aluno para cadastrar biometria.
 * 
 * O Admin estará dentro do cadastro de um aluno existente.
 * 
 * Utilizar exatamente o student_id daquele cadastro.
 * 
 * Se já existir facial_profile para aquele student:
 * 
 * NÃO criar outro.
 * 
 * Mostrar:
 * 
 * "Este aluno já possui uma biometria facial cadastrada."
 * 
 * Oferecer:
 * 
 * [ATUALIZAR BIOMETRIA]
 * [DESATIVAR BIOMETRIA]
 * 
 * Atualizar deve substituir o perfil existente de maneira segura, preservando o histórico/auditoria conforme a estrutura atual.
 * 
 * ==================================================
 * FOTO X BIOMETRIA
 * ==================================================
 * 
 * Não confundir:
 * 
 * - foto cadastral;
 * - biometria facial.
 * 
 * A biometria continua sendo armazenada em facial_profiles.
 * 
 * Não alterar a arquitetura de people, students ou profiles apenas para implementar essa funcionalidade.
 * 
 * Se a infraestrutura atual já possui photo_url no facial_profiles, reutilizar.
 * 
 * Não criar avatar ou foto cadastral nova sem necessidade.
 * 
 * ==================================================
 * SEGURANÇA
 * ==================================================
 * 
 * Somente usuários autorizados da Área Admin podem cadastrar biometria.
 * 
 * Validar autorização NO SERVIDOR.
 * 
 * Não confiar somente no frontend.
 * 
 * O frontend envia o student_id.
 * 
 * O servidor deve validar:
 * 
 * 1. Usuário autenticado.
 * 2. Usuário possui permissão administrativa.
 * 3. Student existe.
 * 4. Student possui people_id válido.
 * 5. Student não foi excluído/cancelado de maneira incompatível.
 * 6. Consentimento foi registrado.
 * 7. Não existe outro facial_profile conflitante.
 * 
 * Nunca permitir que um Admin manipule livremente o people_id.
 * 
 * ==================================================
 * LGPD / DADOS BIOMÉTRICOS
 * ==================================================
 * 
 * Biometria é dado pessoal sensível.
 * 
 * Não exibir embeddings na interface.
 * 
 * Não colocar embeddings em:
 * 
 * - console.log;
 * - logs públicos;
 * - URL;
 * - parâmetros de query;
 * - localStorage desnecessariamente;
 * - respostas públicas da API.
 * 
 * Não expor dados biométricos para usuários comuns.
 * 
 * O acesso deve respeitar RLS e as permissões administrativas existentes.
 * 
 * ==================================================
 * ÁREA DO ALUNO
 * ==================================================
 * 
 * NÃO criar fluxo de cadastro biométrico para o aluno agora.
 * 
 * O objetivo desta implementação é exclusivamente:
 * 
 * ADMIN → CADASTRAR BIOMETRIA.
 * 
 * A área do aluno pode posteriormente mostrar:
 * 
 * "Reconhecimento facial: Ativo"
 * 
 * mas não permitir alteração/cadastro nesta etapa, salvo se já existir essa funcionalidade.
 * 
 * ==================================================
 * TERMINAL
 * ==================================================
 * 
 * NÃO alterar o funcionamento atual do Terminal.
 * 
 * Depois que o Admin cadastrar a biometria:
 * 
 * Terminal
 * → câmera
 * → reconhecimento existente
 * → student_id
 * → validação de matrícula
 * → validação de frequência
 * → attendance
 * 
 * O novo cadastro deve simplesmente tornar o aluno elegível para o mecanismo existente.
 * 
 * Não alterar as regras atuais de frequência.
 * 
 * ==================================================
 * ADULTO E KIDS
 * ==================================================
 * 
 * ADULTO:
 * 
 * Admin abre:
 * 
 * Aluno João
 * → Biometria Facial
 * → Cadastrar
 * → câmera
 * → consentimento do João
 * → processamento
 * → facial_profile vinculado ao student_id do João.
 * 
 * KIDS:
 * 
 * Admin abre:
 * 
 * Aluno Heitor
 * → Biometria Facial
 * → Cadastrar
 * → câmera
 * → consentimento do responsável
 * → processamento
 * → facial_profile vinculado ao student_id do Heitor.
 * 
 * NUNCA vincular a biometria do Kids ao guardian.
 * 
 * ==================================================
 * STATUS
 * ==================================================
 * 
 * Após cadastro bem-sucedido:
 * 
 * facial_profile = ativo
 * 
 * O aluno poderá ser reconhecido pelo Terminal conforme as regras existentes.
 * 
 * Se o cadastro falhar:
 * 
 * Não criar registro parcial inválido.
 * 
 * Mostrar erro amigável ao Admin.
 * 
 * ==================================================
 * AUDITORIA
 * ==================================================
 * 
 * Registrar quem realizou o cadastro biométrico.
 * 
 * Se a estrutura existente não possuir campo adequado para isso, analisar antes de criar qualquer migration.
 * 
 * Preferir utilizar estrutura de auditoria existente.
 * 
 * Não criar tabelas duplicadas sem necessidade.
 * 
 * ==================================================
 * RESPONSIVIDADE
 * ==================================================
 * 
 * A interface deve funcionar tanto em:
 * 
 * Desktop:
 * - webcam;
 * - notebook.
 * 
 * Mobile:
 * - câmera frontal/traseira disponível pelo navegador.
 * 
 * No celular do Admin, permitir:
 * 
 * "Usar câmera"
 * 
 * e solicitar a permissão normalmente pelo navegador.
 * 
 * Não exigir aplicativo nativo.
 * 
 * ==================================================
 * NÃO ALTERAR
 * ==================================================
 * 
 * Não alterar:
 * 
 * - Landing Page;
 * - Wizard de matrícula;
 * - Asaas;
 * - Webhook;
 * - planos;
 * - preços;
 * - checkout;
 * - login;
 * - provisionamento;
 * - identidade central;
 * - guardian_students;
 * - family_relationships;
 * - attendance;
 * - regras de frequência;
 * - Terminal;
 * - regras de inadimplência.
 * 
 * A única finalidade desta implementação é:
 * 
 * ADMIN CADASTRA BIOMETRIA FACIAL DE UM ALUNO EXISTENTE.
 * 
 * ==================================================
 * TESTES OBRIGATÓRIOS
 * ==================================================
 * 
 * Testar:
 * 
 * A. Admin cadastra biometria de adulto.
 * B. Admin cadastra biometria de Kids.
 * C. Kids utiliza student_id correto.
 * D. Guardian nunca recebe facial_profile.
 * E. Segundo cadastro do mesmo aluno não cria duplicidade.
 * F. Atualização de biometria funciona.
 * G. Usuário sem permissão não consegue cadastrar.
 * H. Consentimento é obrigatório.
 * I. Sem rosto detectado → bloqueia.
 * J. Dois rostos → bloqueia.
 * K. Webcam funciona.
 * L. Câmera do celular funciona.
 * M. Biometria cadastrada aparece no cadastro administrativo.
 * N. Terminal consegue utilizar o facial_profile posteriormente.
 * O. Attendance continua funcionando exatamente como antes.
 * P. Nenhuma alteração no Wizard público.
 * Q. Nenhuma alteração na Landing Page.
 * 
 * ==================================================
 * MODO DE EXECUÇÃO
 * ==================================================
 * 
 * Antes de alterar qualquer arquivo:
 * 
 * 1. Fazer uma auditoria READ-ONLY da infraestrutura biométrica existente.
 * 2. Identificar exatamente quais componentes e funções serão reutilizados.
 * 3. Verificar se existe necessidade real de migration.
 * 4. Verificar RLS atual.
 * 5. Verificar o fluxo existente de consentimento.
 * 
 * Depois implementar SOMENTE o necessário.
 * 
 * Ao final apresentar:
 * 
 * 1. Arquivos alterados.
 * 2. Arquivos não alterados.
 * 3. Migrations realizadas.
 * 4. Funções reutilizadas.
 * 5. Fluxo Admin → câmera → biometria.
 * 6. Fluxo Adulto.
 * 7. Fluxo Kids.
 * 8. Consentimento.
 * 9. Segurança.
 * 10. RLS.
 * 11. Integração com Terminal.
 * 12. Testes realizados.
 * 13. Problemas encontrados.
 * 14. P0/P1/P2/P3.
 * 15. Confirmação explícita de que o Wizard de matrícula NÃO foi alterado.
 * 16. Confirmação explícita de que a Landing Page NÃO foi alterada.
 * 
 * IMPORTANTE:
 * 
 * A matrícula continua exatamente como está.
 * 
 * A biometria é cadastrada posteriormente pelo Admin.
 * 
 * NÃO adicionar nenhuma etapa biométrica ao cadastro público.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { Check } from "lucide-react";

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
          <span className="eyebrow mb-6 inline-block text-muted">Checkmat Brasil</span>
          <h1 className="font-display text-fluid-hero tracking-tight leading-[0.85] text-foreground mb-8 text-balance">
            PROGRESSIVE
          </h1>
          <p className="mx-auto max-w-2xl text-fluid-lg text-muted-foreground leading-relaxed mb-12 text-balance px-4">
            Jiu-Jitsu para quem busca evolução. Treino. Disciplina. Técnica. Excelência editorial no tatame.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-6 px-4">
            <Button asChild size="lg" className="h-14 sm:h-16 rounded-none px-10 text-base font-bold w-full sm:w-auto min-w-[200px] min-h-[44px]">
              <Link to="/matricula" search={{ plano: "" }}>CONHEÇA A PROGRESSIVE</Link>
            </Button>
            <Button asChild variant="outline" size="lg" className="h-14 sm:h-16 rounded-none px-10 text-base font-bold border-muted text-foreground hover:bg-surface w-full sm:w-auto min-w-[200px] min-h-[44px]">
              <Link to="/matricula" search={{ plano: "" }}>QUERO ME MATRICULAR</Link>
            </Button>
          </div>
        </div>
        
        {/* Subtle decorative element */}
        <div className="absolute bottom-0 left-0 right-0 h-32 md:h-64 bg-gradient-to-t from-background to-transparent pointer-events-none" />
      </section>

      {/* Plans Section */}
      <section id="planos" className="bg-surface py-20 md:py-32 px-4 sm:px-6">
        <div className="mx-auto max-w-7xl">
          <div className="mb-16 md:mb-20 text-center px-4">
            <span className="eyebrow text-muted-foreground mb-4 inline-block">Nossos Planos</span>
            <h2 className="font-display text-fluid-3xl text-foreground text-balance">Escolha sua jornada</h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 lg:gap-6 xl:gap-8 items-stretch">
            {/* Guerreiro */}
            <div className="group border border-border/20 bg-background p-8 sm:p-10 transition-all hover:border-accent flex flex-col h-full">
              <h3 className="font-display text-fluid-xl mb-2 text-foreground">CHECKMAT GUERREIRO</h3>
              <p className="text-muted-foreground mb-6 uppercase tracking-widest text-[10px] sm:text-xs font-bold">2x por semana</p>
              <p className="text-muted-foreground text-fluid-sm leading-relaxed mb-8 flex-grow">
                Ideal para quem está começando sua jornada ou possui agenda limitada, mas não abre mão da excelência.
              </p>
              <ul className="space-y-4 mb-10 text-fluid-sm text-foreground">
                <li className="flex items-start gap-3"><Check size={16} className="text-accent mt-0.5 shrink-0" /> <span>Acesso a 2 aulas semanais</span></li>
                <li className="flex items-start gap-3"><Check size={16} className="text-accent mt-0.5 shrink-0" /> <span>App de acompanhamento</span></li>
                <li className="flex items-start gap-3"><Check size={16} className="text-accent mt-0.5 shrink-0" /> <span>Material didático</span></li>
              </ul>
              <Button asChild variant="outline" className="w-full rounded-none group-hover:bg-accent group-hover:text-accent-foreground border-border/20 transition-all min-h-[48px]">
                <Link to="/matricula" search={{ plano: "guerreiro" }}>Escolher Guerreiro</Link>
              </Button>
            </div>

            {/* Competidor - Destacado */}
            <div className="group border border-accent bg-accent p-8 sm:p-10 text-accent-foreground shadow-2xl relative z-10 flex flex-col h-full lg:scale-105">
              <div className="absolute top-0 right-0 p-4">
                <span className="text-[10px] font-bold uppercase tracking-widest">Mais Procurado</span>
              </div>
              <h3 className="font-display text-fluid-xl mb-2">CHECKMAT COMPETIDOR</h3>
              <p className="mb-6 uppercase tracking-widest text-[10px] sm:text-xs font-bold opacity-80">3x por semana</p>
              <p className="text-fluid-sm leading-relaxed mb-8 opacity-90 flex-grow">
                O equilíbrio perfeito entre volume de treino e recuperação. Focado em quem deseja resultados sólidos.
              </p>
              <ul className="space-y-4 mb-10 text-fluid-sm">
                <li className="flex items-start gap-3"><Check size={16} className="mt-0.5 shrink-0" /> <span>Acesso a 3 aulas semanais</span></li>
                <li className="flex items-start gap-3"><Check size={16} className="mt-0.5 shrink-0" /> <span>Preparação para campeonatos</span></li>
                <li className="flex items-start gap-3"><Check size={16} className="mt-0.5 shrink-0" /> <span>Suporte do time técnico</span></li>
              </ul>
              <Button asChild className="w-full rounded-none bg-foreground text-background hover:opacity-90 transition-all min-h-[48px]">
                <Link to="/matricula" search={{ plano: "competidor" }}>Escolher Competidor</Link>
              </Button>
            </div>

            {/* Elite */}
            <div className="group border border-border/20 bg-background p-8 sm:p-10 transition-all hover:border-accent flex flex-col h-full">
              <h3 className="font-display text-fluid-xl mb-2 text-foreground">CHECKMAT ELITE</h3>
              <p className="text-muted-foreground mb-6 uppercase tracking-widest text-[10px] sm:text-xs font-bold">Ilimitado</p>
              <p className="text-muted-foreground text-fluid-sm leading-relaxed mb-8 flex-grow">
                Para quem vive o estilo de vida do Jiu-Jitsu. Acesso total a todas as turmas e horários.
              </p>
              <ul className="space-y-4 mb-10 text-fluid-sm text-foreground">
                <li className="flex items-start gap-3"><Check size={16} className="text-accent mt-0.5 shrink-0" /> <span>Acesso ilimitado</span></li>
                <li className="flex items-start gap-3"><Check size={16} className="text-accent mt-0.5 shrink-0" /> <span>Seminários exclusivos</span></li>
                <li className="flex items-start gap-3"><Check size={16} className="text-accent mt-0.5 shrink-0" /> <span>Uma hora aula por mês privada com professor a sua escolha.</span></li>
              </ul>
              <Button asChild variant="outline" className="w-full rounded-none group-hover:bg-accent group-hover:text-accent-foreground border-border/20 transition-all min-h-[48px]">
                <Link to="/matricula" search={{ plano: "elite" }}>Escolher Elite</Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-background border-t border-border/10 py-20 px-6">
        <div className="mx-auto max-w-7xl flex flex-col md:flex-row justify-between items-center gap-12 text-center md:text-left">
          <Logo variant="light" />
          <div className="flex flex-wrap justify-center gap-8 sm:gap-12 text-xs sm:text-sm text-muted-foreground uppercase tracking-widest font-bold">
            <a href="#" className="hover:text-foreground transition-colors min-h-[44px] flex items-center">Instagram</a>
            <a href="#" className="hover:text-foreground transition-colors min-h-[44px] flex items-center">WhatsApp</a>
            <a href="#" className="hover:text-foreground transition-colors min-h-[44px] flex items-center">Localização</a>
          </div>
          <p className="text-[10px] sm:text-xs text-muted/50 max-w-[200px] md:max-w-none">© 2026 Progressive BJJ · Checkmat Brasil. Todos os direitos reservados.</p>
        </div>
      </footer>
    </div>
  );
}