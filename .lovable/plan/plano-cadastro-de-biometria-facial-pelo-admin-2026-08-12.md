# Plano: Cadastro de Biometria Facial pelo Admin

Implementar a funcionalidade de captura e registro de biometria facial diretamente na ficha do aluno dentro da área administrativa, permitindo que o administrador cadastre ou atualize a biometria de alunos ativos (adultos ou kids) sem alterar o fluxo público de matrícula.

## Etapa 1: Auditoria e Preparação (Concluída)
- Mapeada a infraestrutura de \`facial_profiles\`, \`facial_consents\` e \`biometric_audit_logs\`.
- Identificados componentes reutilizáveis: \`processor.ts\` (face-api.js), \`TerminalCamera.tsx\` (base para captura) e \`enrollFacialProfile\` (função de servidor).

## Etapa 2: Desenvolvimento de Componentes de Captura
- Criar \`src/components/biometrics/BiometricCapture.tsx\`:
  - Utilizar \`TerminalCamera\` como base ou componente filho.
  - Implementar lógica de detecção em tempo real para validar enquadramento, rosto único e qualidade.
  - Exibir orientações visuais para o administrador.
- Criar \`src/components/biometrics/BiometricConsent.tsx\`:
  - Exibir o termo de consentimento específico (Adulto vs Kids).
  - Registrar a aceitação antes de liberar a captura.

## Etapa 3: Integração na Ficha do Aluno
- Atualizar \`src/routes/_authenticated/_staff.alunos.$id.tsx\`:
  - Integrar a nova seção "Biometria Facial" na aba "Matrícula".
  - Exibir status atual (Não cadastrada, Ativa, etc.).
  - Implementar o modal de captura utilizando os novos componentes.

## Etapa 4: Lógica de Servidor e Segurança
- Reforçar \`src/services/biometrics/biometrics.server.ts\`:
  - Garantir que apenas admins possam realizar o cadastro.
  - Validar que o \`student_id\` é válido e possui \`people_id\`.
  - Implementar auditoria detalhada de quem realizou o cadastro.

## Detalhes Técnicos
- **Captura:** \`face-api.js\` local no browser do Admin.
- **Processamento:** Geração de descriptor (embedding) no client e envio seguro para o servidor.
- **Armazenamento:** \`facial_profiles\` (active, status, descriptor, photo_url).
- **Consentimento:** \`facial_consents\` (student_id, consent_given, ip, user_agent).
- **Audit:** \`biometric_audit_logs\` (performed_by: admin_id).

## User Review Required
- Nenhuma alteração no Wizard público ou na Landing Page.
- Fluxo estritamente administrativo.
