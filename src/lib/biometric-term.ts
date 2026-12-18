/**
 * Termo de consentimento para biometria facial.
 *
 * Fonte única: tela de consentimento, `getTermContent` e a versão gravada em
 * `facial_consents.term_version`. Mudou o texto, mude `BIOMETRIC_TERM_VERSION`.
 *
 * O texto descreve o que o sistema FAZ. Se a implementação mudar (por exemplo,
 * passar a guardar imagens da câmera da recepção), o termo precisa mudar junto.
 */
export const BIOMETRIC_TERM_VERSION = "v3-2026-nao-identificados";

export const BIOMETRIC_TERM_TITLE = "Consentimento para Tratamento de Dados Biométricos";

export interface BiometricTermItem {
  title: string;
  text: string;
}

export const BIOMETRIC_TERM_ITEMS: BiometricTermItem[] = [
  {
    title: "Quem trata os dados",
    text: "A FlowFight Academy (FlowFight) é a responsável pelo tratamento dos seus dados.",
  },
  {
    title: "O que coletamos",
    text: "Algumas fotos do seu rosto, tiradas no cadastro, e uma representação numérica gerada a partir delas. As imagens da câmera da recepção são analisadas na hora, apenas para reconhecer você, e não são guardadas. Se o sistema não reconhecer uma pessoa, o recorte do rosto dela fica guardado por até 24 horas para a equipe conferir (por exemplo, para cadastrar um aluno novo) e é apagado automaticamente depois disso.",
  },
  {
    title: "Para que usamos",
    text: "Somente para identificar você na recepção e registrar a sua presença nos treinos. Não usamos para publicidade, não vendemos e não compartilhamos com terceiros.",
  },
  {
    title: "Onde ficam",
    text: "Fotos e representação numérica ficam em servidor da academia, com acesso restrito à equipe autorizada, e viajam por conexão criptografada. Os dados de presença (data, hora e turma) ficam no sistema de gestão da academia.",
  },
  {
    title: "Por quanto tempo",
    text: "Enquanto você for aluno ou até você pedir a exclusão, o que ocorrer primeiro. Ao excluir, as fotos e a representação numérica são apagadas de verdade; o histórico de presença permanece, porque não é dado biométrico.",
  },
  {
    title: "Seus direitos",
    text: "A qualquer momento você pode pedir à recepção a confirmação do tratamento, o acesso, a correção ou a exclusão dos seus dados, e retirar este consentimento, sem custo.",
  },
  {
    title: "Você não é obrigado a aceitar",
    text: "Recusar ou retirar o consentimento não impede você de treinar. Sua presença passa a ser registrada manualmente na recepção.",
  },
  {
    title: "Menores de idade",
    text: "Para alunos menores de 18 anos, o consentimento é dado pelo pai, mãe ou responsável legal.",
  },
];

/** Resumo em um parágrafo, para telas e APIs que não mostram a lista. */
export const BIOMETRIC_TERM_SUMMARY =
  "Sua biometria facial será usada somente para identificar você na recepção e registrar sua presença nos treinos da FlowFight Academy. Você pode pedir a exclusão ou retirar o consentimento a qualquer momento, e recusar não impede você de treinar.";
