# Camada 2C-1: Cadastro Facial e Segurança Biométrica

Implementação da estrutura de base para biometria facial na Progressive BJJ, focada em privacidade, consentimento e segurança de dados sensíveis.

## Princípios de Segurança (Camada 2C-1)
- **Privacidade por Design:** Dados biométricos (templates) protegidos no servidor.
- **Transparência:** Registro granular de consentimento (LGPD-ready).
- **Segurança:** RLS rígido para impedir vazamento de templates biométricos.
- **Restrição:** Sem identificação em tempo real nesta etapa.

## Ações Técnicas

### 1. Refatoração do Banco de Dados (SQL)
- **Tabela `facial_consents`:** Criar tabela para histórico de consentimento (aluno, responsável, versão, timestamp).
- **Hardening `facial_profiles`:** 
    - Adicionar `version` (algoritmo).
    - Criar trigger para garantir que apenas um perfil ativo exista por aluno (recaptura).
    - Revogar permissões de `SELECT` no campo `descriptor` para usuários comuns via RLS ou View.
- **Tabela `biometric_audit_logs`:** Registrar ações administrativas (cadastro, exclusão, desativação).

### 2. Segurança e RLS
- Criar `view` pública para `facial_profiles` que omite o campo `descriptor`.
- Impedir que Alunos e Professores leiam a coluna `descriptor` bruta.
- Validar proteção contra `console.log` e persistência em `localStorage`.

### 3. Consentimento Digital
- **Wizard de Cadastro:** Nova tela de "Termo de Consentimento Biométrico" antes da captura.
- **Menores de Idade:** Lógica para exigir CPF/Aceite do responsável vinculado.

### 4. Interface Administrativa (Cadastro)
- **Ficha do Aluno:** Seção "Biometria" com status visual (Cadastrada, Pendente, etc.).
- **Fluxo de Captura:** Mock de captura facial (preparando para biblioteca futura) com geração de template server-side.
- **Ações:** "Cadastrar", "Recapturar" (desativa anterior), "Excluir".

### 5. Lógica de Negócio (Server Functions)
- `enrollFacialProfile`: Função segura que valida consentimento e salva o template.
- `deactivateBiometrics`: Gatilho automático ao cancelar matrícula (sync com financeiro).

## Critérios de Aceite
- [ ] Template biométrico não é retornado em queries padrão de alunos/professores.
- [ ] Consentimento registrado com histórico (não apenas booleano).
- [ ] Registro de auditoria para cada alteração biométrica.
- [ ] Único perfil ativo por aluno garantido por banco/trigger.
