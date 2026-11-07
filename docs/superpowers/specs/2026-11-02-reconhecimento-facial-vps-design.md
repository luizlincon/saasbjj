# Reconhecimento facial na VPS — substitui a biometria atual do site

Data: 2026-11-02. Status: rascunho para aprovação do Luis.

Legenda: **[Luis]** = decidido pelo Luis. **[Minha escolha]** = decisão do redator, revisável.

## 1. Intenção e porquê

O site (Checkmat Hub) hoje reconhece rostos no navegador com `face-api.js`. O Luis tem
um sistema próprio de verificação facial, o **totem** (`C:\Users\darkp\Documents\totem\totem-presenca-facial`):
ArcFace (InsightFace `buffalo_l`), três travas contra falso positivo (limiar, margem sobre o
2º colocado, voto de 5 frames) e fila de envio idempotente. **[Luis]** O totem **substitui** a
biometria atual do site, e o reconhecimento passa a rodar **na VPS** (melhor desempenho).
O PC da recepção só captura e exibe.

Sucesso = aluno chega, o PC da recepção mostra o nome, a presença entra no site já com as regras
do site aplicadas, sem ninguém tocar em nada.

## 2. Objetivos, não-objetivos, anti-objetivos

**Objetivos**
- Reconhecimento (detecção, vetor, decisão) rodando na VPS, com o motor do totem.
- Terminal da recepção no navegador, sem instalar Python no PC da recepção. **[Minha escolha]**
- Cadastro de rosto feito pelo admin no site, com consentimento LGPD como hoje.
- Presença registrada pelas regras já existentes do site (`registerFacialAttendance`).
- Remoção completa do `face-api.js` e dos vetores antigos.

**Não-objetivos (v1)**
- Migrar rostos antigos. **[Luis]** Todos os alunos são recadastrados do zero.
- Anti-spoofing (foto de celular), múltiplas câmeras ou unidades, app do aluno.
- Funcionar sem internet na recepção. Perda aceita; a rede de segurança é o lançamento manual
  que o site já tem (`markAttendance`).

**Anti-objetivos (seria falha mesmo "funcionando")**
- Chamar o aluno pelo nome errado. Melhor não reconhecer do que reconhecer errado (herdado do totem).
- Biometria exposta sem autenticação (ver §6, achado de segurança).
- Duas fontes de verdade para as regras de presença.

## 3. Arquitetura

```
PC da recepção (navegador, página /terminal do site)
   webcam → quadros JPEG ~3/s ──HTTPS + chave do terminal──▶  VPS: serviço de reconhecimento
        ▲                                                       - vetores e recortes (SQLite + disco)
        └── nome / estado ◀──────────────────────────────────   - motor do totem (ArcFace + 3 travas)
                                                                  │ reconheceu o aluno X
                                                                  ▼ HTTPS + segredo
                                              Site (Supabase/TanStack): rota /api/public/facial-match
                                                - roda as regras: financeiro, consentimento, turma/horário,
                                                  limite semanal, duplicidade do dia
                                                - grava attendance (source=facial) e facial_events
```

- **VPS = serviço do totem evoluído** (mesmo repositório do totem). **[Minha escolha]** Reaproveita
  `reconhecimento.py`, `votador.py`, `galeria.py`, `sync.py`. Sai `camera.py`, o laço `motor.py` e as
  telas locais `/cadastro` e `/painel` (o site assume esse papel). Entra uma API HTTP.
- **A VPS não tem chaves do Supabase.** **[Minha escolha]** Ela só chama a rota do site com um
  segredo compartilhado. Vazar a VPS não dá acesso ao banco.
- **Voto de frames no servidor**, com estado em memória por terminal. **[Minha escolha]**
- **Fila de saída** (`sync.py`, `id_evento` UUID) preservada: se o site cair, a VPS acumula e reenvia.
  O banco já impede duplicata (`UNIQUE(student_id, attended_on)`).
- O `aluno_id` da VPS passa a ser o **UUID do aluno no site**. **[Minha escolha]**

## 4. Contrato VPS (API) — rascunho

| Rota | Quem chama | Para quê |
|---|---|---|
| `POST /v1/reconhecer` (JPEG + `terminal_id`) | página `/terminal` | devolve estado: sem rosto, aproximar, reconhecendo, `{aluno_id, primeiro_nome, confianca}` |
| `POST /v1/alunos/{uuid}/rostos` | server function do site (admin) | adiciona foto (≥3 ângulos), guarda vetor e recorte |
| `DELETE /v1/alunos/{uuid}/biometria` | server function do site | exclusão real de vetores e recortes (direito de eliminação LGPD) |
| `GET /v1/saude` | monitoramento | modelo carregado, contagem de rostos |

Autenticação **[Minha escolha]**:
- **Terminal → VPS:** uma chave dentro do JavaScript do navegador não seria segredo. Por isso a página
  `/terminal` (que já exige login de staff) pede ao site um **token de terminal assinado (HMAC) e de
  validade curta** (ex.: 12 h, renovado automaticamente), amarrado ao `terminal_id`. A VPS só confere a
  assinatura. Sem token válido, não devolve nome nenhum.
- **Site ↔ VPS** (cadastro, exclusão, e VPS → `/facial-match`): segredo compartilhado em variável de
  ambiente, comparação em tempo constante.
- Tráfego só HTTPS; CORS da VPS restrito ao domínio do site.
- Se a VPS estiver fora do ar, o terminal mostra "reconhecimento indisponível, use o lançamento
  manual" e o resto do site segue funcionando.

## 5. Mudanças no site

- `/terminal` e `TerminalCamera.tsx`: trocam `face-api.js` por captura de webcam + envio à VPS.
- `StudentBiometrics.tsx` / `BiometricCapture.tsx`: capturam fotos e enviam pela server function
  `enrollFacialProfile`, que valida admin, grava consentimento e auditoria (como hoje) e então chama a VPS.
- `deactivateBiometrics`: passa a **excluir** na VPS, além de marcar o perfil como desativado.
- Nova rota `/api/public/facial-match`: valida o segredo, reaproveita a lógica de
  `registerFacialAttendance` (extraída para um módulo `.server.ts`), registra `facial_events`
  e `facial_attempts_logs`.
- Removidos: `face-api.js` (dependência), `processor.ts`, `getEligibleFacialProfiles`,
  `recognition.functions.js`.
- `facial_profiles`: vira tabela de **vínculo** (status, consentimento, ativo). A coluna `descriptor`
  deixa de ser usada e é zerada. **[Minha escolha]**
- Mantidos: `facial_consents`, `biometric_audit_logs`, `facial_events`, `facial_attempts_logs`.

## 6. Achado de segurança no código atual (tratar na v1)

`getEligibleFacialProfiles` e `registerFacialAttendance` são server functions que usam
`supabaseAdmin` **sem exigir login**. Qualquer visitante pode, em tese, baixar os vetores faciais
e registrar presença para qualquer `studentId`. A troca resolve: a leitura de vetores deixa de
existir e o registro de presença passa a exigir o segredo da VPS.
*(Lido no código; não testado contra o site publicado.)*

## 7. Restrições

- Dado biométrico é sensível (LGPD): o **termo de consentimento precisa citar que a imagem trafega
  para um servidor e fica nele**; tráfego só por HTTPS; recortes e vetores só na VPS; excluir de verdade.
- Projeto conectado ao Lovable: não reescrever histórico do git; commits no branch conectado
  precisam deixar o site funcionando. Mudanças de banco entram como migration nova.
- Fuso `America/Sao_Paulo` (já tratado no site).
- Portão de validação: `uv run pytest` + `uv run python -m app.verificar` (totem/VPS) e
  `bun run lint` + build (site) precisam passar.

## 8. Fases sugeridas

1. **Serviço VPS**: API com o motor do totem, autenticação, Dockerfile, testes. Sem tocar no site.
2. **Rota `/facial-match` no site** + extração das regras + migration de limpeza.
3. **Cadastro** (admin) e exclusão ligados à VPS.
4. **Terminal** novo, remoção do `face-api.js`.
5. **Implantação, recadastro e calibração** com o grupo piloto; backup de `dados/` da VPS.

## 9. O que fica para o construtor

Formato de imagem/resolução e taxa de quadros do terminal; servidor ASGI e estrutura interna da API;
nomes das variáveis de ambiente; detalhes de Docker e proxy reverso; texto exato do termo novo (revisão
jurídica do Luis).

## 10. Calls menores da checagem **[Minha escolha]**

- O trabalho no repositório do totem acontece num **branch novo** (`vps-api`); o `main` continua
  funcionando como totem local até a troca entrar em produção.
- Um único terminal (`terminal-01`) na v1; o `terminal_id` já existe no contrato para o futuro.
- Quem implanta a VPS é o Luis: eu entrego código, Dockerfile e passo a passo, e **não** mexo em
  servidor externo sem pedido explícito.

## 11. Pendente do Luis

- **A VPS:** sistema operacional, CPU/RAM, se já tem **domínio com HTTPS** apontando para ela e o que
  mais já roda nela. Sem HTTPS o navegador bloqueia o envio dos quadros a partir do site, então isso
  define o plano da fase 1 e da fase 5.
