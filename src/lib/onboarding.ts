// Regras puras do "primeiros passos" da academia nova (fase 7). Nada aqui fala com o banco.

export interface SinaisDaAcademia {
  /** Endereço E (telefone ou WhatsApp) preenchidos em Configurações. */
  dadosPreenchidos: boolean;
  asaasConfigurado: boolean;
  /** `null` = não deu para saber (a consulta falhou): não vale como feito nem trava nada. */
  whatsappConectado: boolean | null;
  planoContratado: boolean;
  planosDeMensalidade: number;
  turmas: number;
  alunos: number;
}

export type IdDoPasso = "dados" | "mensalidade" | "turma" | "aluno" | "asaas" | "whatsapp" | "assinatura";

export interface Passo {
  id: IdDoPasso;
  titulo: string;
  descricao: string;
  /** Tela do painel onde o passo se resolve. */
  rota: "/configuracoes" | "/planos" | "/turmas" | "/matricula-nova" | "/whatsapp" | "/assinatura";
  /** Opcional: não impede de usar o sistema nem de "concluir" o começo. */
  opcional: boolean;
  feito: boolean;
}

export function montarPassos(s: SinaisDaAcademia): Passo[] {
  return [
    { id: "dados", titulo: "Dados da academia", descricao: "Endereço e telefone aparecem para os alunos na matrícula e nos avisos.", rota: "/configuracoes", opcional: false, feito: s.dadosPreenchidos },
    { id: "mensalidade", titulo: "Planos de mensalidade", descricao: "Cadastre o que você cobra dos alunos (mensal, semestral, anual).", rota: "/planos", opcional: false, feito: s.planosDeMensalidade > 0 },
    { id: "turma", titulo: "Primeira turma", descricao: "Dias, horários e professor: é a base da chamada e da biometria.", rota: "/turmas", opcional: false, feito: s.turmas > 0 },
    { id: "aluno", titulo: "Primeiro aluno", descricao: "Matricule um aluno para ver o sistema funcionando de ponta a ponta.", rota: "/matricula-nova", opcional: false, feito: s.alunos > 0 },
    { id: "asaas", titulo: "Receber pelo Asaas", descricao: "Cole a chave da SUA conta Asaas para cobrar mensalidades por PIX e cartão.", rota: "/configuracoes", opcional: true, feito: s.asaasConfigurado },
    { id: "whatsapp", titulo: "Conectar o WhatsApp", descricao: "Avisos de cobrança e boas-vindas saem pelo número da academia.", rota: "/whatsapp", opcional: true, feito: s.whatsappConectado === true },
    { id: "assinatura", titulo: "Escolher o plano do FlowFight", descricao: "O teste grátis é limitado. Escolha um plano antes que ele acabe.", rota: "/assinatura", opcional: true, feito: s.planoContratado },
  ];
}

export interface ProgressoDoOnboarding {
  passos: Passo[];
  feitos: number;
  total: number;
  /** Passos obrigatórios que faltam. */
  obrigatoriosFaltando: number;
  /** Todos os obrigatórios feitos: o painel esconde o lembrete. */
  essencialConcluido: boolean;
  /** Primeiro passo que falta (obrigatórios primeiro). */
  proximo: Passo | null;
}

export function progressoDoOnboarding(s: SinaisDaAcademia): ProgressoDoOnboarding {
  const passos = montarPassos(s);
  const faltando = passos.filter((p) => !p.feito);
  const obrigatoriosFaltando = faltando.filter((p) => !p.opcional).length;
  return {
    passos,
    feitos: passos.length - faltando.length,
    total: passos.length,
    obrigatoriosFaltando,
    essencialConcluido: obrigatoriosFaltando === 0,
    proximo: faltando.find((p) => !p.opcional) ?? faltando[0] ?? null,
  };
}
