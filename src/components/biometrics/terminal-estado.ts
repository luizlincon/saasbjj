/**
 * Tradução da resposta do serviço de reconhecimento (VPS) em texto de tela do terminal da recepção.
 * Lógica pura, sem React, para ser testada.
 *
 * Regra de privacidade: a tela fica diante da turma inteira. Nenhuma mensagem pode revelar o MOTIVO de
 * um bloqueio (inadimplência, falta de consentimento, matrícula inativa, limite do plano, turma não contratada):
 * todos viram "procure a recepção". Presença com pendência financeira mostra EXATAMENTE o texto de uma presença
 * normal (a equipe é avisada por WhatsApp/painel no servidor, ver `aoPresencaComPendencia`): um "procure um
 * professor" só para quem deve entregaria a inadimplência à turma por dedução.
 */

export type EstadoVps = "ocioso" | "vendo" | "desconhecido" | "confirmado";

export interface SiteVps {
  status: string;
  primeiro_nome: string | null;
  turma: string | null;
}

/** Uma pessoa confirmada em um quadro (o serviço pode confirmar várias de uma vez). */
export interface ConfirmadoVps {
  aluno_id: string;
  confianca: number;
  site: SiteVps | null;
}

/**
 * Resposta de `POST /v1/reconhecer` (contrato em docs/superpowers/plans/2026-11-02-reconhecimento-facial-vps.md).
 * Os cinco primeiros campos são o resumo (um terminal de uma pessoa só os usa); `confirmados` traz TODAS as
 * pessoas confirmadas neste quadro, `rostos` quantos rostos há na imagem e `reconhecendo` quantos estão em voto.
 */
export interface RespostaVps {
  estado: EstadoVps;
  progresso: number;
  confianca: number;
  aluno_id: string | null;
  site: SiteVps | null;
  rostos?: number;
  reconhecendo?: number;
  /**
   * Rostos vistos mas pequenos/longe demais para reconhecer. O serviço hoje descarta esses rostos (`rostos` só conta os
   * grandes), então o campo é opcional: sem ele não há orientação de enquadramento.
   */
  rostos_pequenos?: number;
  confirmados?: ConfirmadoVps[];
}

export type ErroTerminal = { erro: "vps_indisponivel" };

export interface MensagemTerminal {
  tipo: "ok" | "aviso" | "neutro" | "erro";
  titulo: string;
  detalhe?: string;
  /** 0..1, só no estado "vendo". */
  progresso?: number;
}

const RECEPCAO = "procure a recepção";

export function mensagemTerminal(r: RespostaVps | ErroTerminal): MensagemTerminal {
  if ("erro" in r) {
    return { tipo: "erro", titulo: "Reconhecimento indisponível", detalhe: "Use o lançamento manual na recepção" };
  }

  switch (r.estado) {
    case "ocioso":
      return { tipo: "neutro", titulo: "Aproxime-se da câmera" };
    case "vendo":
      return { tipo: "neutro", titulo: "Reconhecendo…", progresso: r.progresso };
    case "desconhecido":
      return { tipo: "aviso", titulo: "Não reconhecido", detalhe: "Procure a recepção" };
    case "confirmado":
      return mensagemConfirmado(r);
  }
}

function mensagemConfirmado(r: RespostaVps): MensagemTerminal {
  if (!r.site) {
    // O portal não respondeu: a VPS guardou o evento na fila e reenvia. O nome só o portal conhece.
    return { tipo: "ok", titulo: "Reconhecido", detalhe: "Sua presença será registrada" };
  }

  const nome = r.site.primeiro_nome;
  const comNome = (texto: string) => (nome ? `${nome}, ${texto}` : `${texto.charAt(0).toUpperCase()}${texto.slice(1)}`);

  switch (r.site.status) {
    case "PRESENCA_REGISTRADA":
    case "PRESENCA_COM_PENDENCIA":
      // COM_PENDENCIA é propositalmente idêntica: nenhuma diferença visível entre quem está em dia e quem deve.
      return {
        tipo: "ok",
        titulo: nome ? `Presença registrada, ${nome}` : "Presença registrada",
        ...(r.site.turma ? { detalhe: r.site.turma } : {}),
      };
    case "ALREADY_PRESENT":
      return { tipo: "ok", titulo: nome ? `Você já está presente, ${nome}` : "Você já está presente" };
    case "FORA_DO_HORARIO":
      return { tipo: "aviso", titulo: comNome("sem turma neste horário"), detalhe: "Fora do horário de treino" };
    case "AMBIGUOUS_CLASS":
      return { tipo: "aviso", titulo: comNome("há mais de uma turma agora"), detalhe: "Fale com a recepção" };
    default:
      // ACESSO_BLOQUEADO, SEM_CONSENTIMENTO_VALIDO, PERFIL_INVALIDO, MATRICULA_INATIVA, WEEKLY_LIMIT_REACHED (limite do
      // plano), NAO_MATRICULADO_NA_TURMA, ALUNO_NAO_ENCONTRADO e qualquer status novo: sem motivo na tela.
      return { tipo: "aviso", titulo: comNome(RECEPCAO) };
  }
}

// --------------------------------------------------------------------------
// Destaque da confirmação
// --------------------------------------------------------------------------

/** Quanto tempo a confirmação fica na tela. */
export const DESTAQUE_MS = 5000;

export interface Destaque {
  mensagem: MensagemTerminal;
  /** Instante (ms) em que o destaque termina. */
  ate: number;
  alunoId: string | null;
}

/**
 * A VPS devolve `confirmado` UMA vez (no quadro em que o voto completa); nos quadros seguintes volta a
 * `ocioso`/`vendo`. Sem segurar a mensagem, a confirmação apareceria por ~300 ms e sumiria.
 *
 * Só outro aluno CONFIRMADO interrompe o destaque. Um rosto "desconhecido" não: quem acabou de bater a
 * presença vira o rosto para sair, e isso não significa que chegou outra pessoa (calibrado na câmera
 * real do totem original).
 */
export function aplicarResposta(
  destaque: Destaque | null,
  r: RespostaVps | ErroTerminal,
  agora: number,
): { exibir: MensagemTerminal; destaque: Destaque | null } {
  const vigente = destaque && agora < destaque.ate ? destaque : null;
  const confirmadoAgora = !("erro" in r) && r.estado === "confirmado";
  const alunoAgora = !("erro" in r) ? r.aluno_id : null;

  if (vigente) {
    const outroAluno = confirmadoAgora && alunoAgora !== null && alunoAgora !== vigente.alunoId;
    if (!outroAluno) return { exibir: vigente.mensagem, destaque: vigente };
  }

  const mensagem = mensagemTerminal(r);
  if (confirmadoAgora) {
    return { exibir: mensagem, destaque: { mensagem, ate: agora + DESTAQUE_MS, alunoId: alunoAgora } };
  }
  return { exibir: mensagem, destaque: null };
}

// --------------------------------------------------------------------------
// Painel de várias pessoas (câmera fixa, crianças passando juntas)
// --------------------------------------------------------------------------

/** Quanto tempo cada pessoa confirmada fica na lista da tela. */
export const ITEM_MS = 15000;
/** Quantas pessoas cabem na lista ao mesmo tempo (as mais antigas saem primeiro). */
export const ITENS_MAX = 9;

export interface ItemPainel {
  alunoId: string;
  titulo: string;
  detalhe?: string;
  tipo: "ok" | "aviso";
  /** Instante (ms) em que o item sai da lista. */
  ate: number;
}

/** Um confirmado vira um cartão da lista. Vale a mesma regra de privacidade: nunca o motivo de um bloqueio. */
export function itemDoConfirmado(c: ConfirmadoVps, agora: number): ItemPainel {
  const m = mensagemConfirmado({
    estado: "confirmado",
    progresso: 1,
    confianca: c.confianca,
    aluno_id: c.aluno_id,
    site: c.site,
  });
  return {
    alunoId: c.aluno_id,
    titulo: m.titulo,
    ...(m.detalhe ? { detalhe: m.detalhe } : {}),
    tipo: m.tipo === "ok" ? "ok" : "aviso",
    ate: agora + ITEM_MS,
  };
}

/** Confirmados do quadro. Aceita a resposta antiga (um confirmado só, nos campos de resumo). */
function confirmadosDe(r: RespostaVps): ConfirmadoVps[] {
  if (r.confirmados && r.confirmados.length > 0) return r.confirmados;
  if (r.estado === "confirmado" && r.aluno_id) {
    return [{ aluno_id: r.aluno_id, confianca: r.confianca, site: r.site }];
  }
  return [];
}

/**
 * Atualiza a lista de pessoas e a faixa de resumo a cada resposta do serviço.
 *
 * - Cada pessoa confirmada entra na frente da lista e fica 15 s (ITEM_MS); se a mesma pessoa é confirmada de novo,
 *   o cartão dela é substituído (não duplica).
 * - A faixa de resumo nunca pede para "chegar mais perto": a câmera é fixa e quem passa não para.
 */
export function atualizarPainel(
  itens: ItemPainel[],
  r: RespostaVps | ErroTerminal,
  agora: number,
): { itens: ItemPainel[]; resumo: MensagemTerminal } {
  const vigentes = itens.filter((i) => i.ate > agora);

  if ("erro" in r) return { itens: vigentes, resumo: mensagemTerminal(r) };

  const novos = confirmadosDe(r).map((c) => itemDoConfirmado(c, agora));
  const idsNovos = new Set(novos.map((n) => n.alunoId));
  const lista = [...novos, ...vigentes.filter((i) => !idsNovos.has(i.alunoId))].slice(0, ITENS_MAX);

  // Todos os rostos da imagem já confirmados (o serviço informa `reconhecendo: 0`): ninguém em votação, então não há
  // "Reconhecendo…" (que viraria "Não identificado" para quem acabou de ser confirmado e segue na frente da câmera).
  const todosConfirmados = r.estado === "vendo" && r.reconhecendo === 0 && (r.rostos ?? 0) > 0;
  if (!todosConfirmados && ((r.reconhecendo ?? 0) > 0 || r.estado === "vendo")) {
    const quantos = r.reconhecendo ?? 0;
    return {
      itens: lista,
      resumo: {
        tipo: "neutro",
        titulo: quantos > 1 ? `Reconhecendo ${quantos} pessoas…` : "Reconhecendo…",
        progresso: r.progresso,
      },
    };
  }
  if (novos.length > 0) {
    return {
      itens: lista,
      resumo: {
        tipo: "ok",
        titulo: novos.length === 1 ? "1 presença registrada" : `${novos.length} presenças registradas`,
      },
    };
  }
  if (r.estado === "desconhecido") {
    return { itens: lista, resumo: { tipo: "aviso", titulo: "Não reconhecido", detalhe: "Procure a recepção" } };
  }
  return { itens: lista, resumo: { tipo: "neutro", titulo: "Pode passar", detalhe: "O terminal reconhece sozinho" } };
}

// --------------------------------------------------------------------------
// "Reconhecendo…" que não termina
// --------------------------------------------------------------------------

/**
 * Quem está cadastrado é confirmado em poucos quadros. Um rosto que fica "em votação" além disto, sem confirmar,
 * não é de ninguém cadastrado: a tela passa a dizer "Não identificado" em vez de ficar eternamente em "Reconhecendo…".
 */
export const LIMITE_RECONHECENDO_MS = 4500;

export const MENSAGEM_NAO_IDENTIFICADO: MensagemTerminal = {
  tipo: "aviso",
  titulo: "Não identificado",
  detalhe: "Procure a recepção",
};

/**
 * `desde` = instante em que o "Reconhecendo…" atual começou (ou `null`). Devolve o resumo a exibir e o novo `desde`.
 * Qualquer outra mensagem (confirmação, "pode passar", erro) zera a contagem.
 */
export function limitarReconhecimento(
  resumo: MensagemTerminal,
  desde: number | null,
  agora: number,
): { resumo: MensagemTerminal; desde: number | null; expirou: boolean } {
  if (resumo.progresso === undefined) return { resumo, desde: null, expirou: false };
  const inicio = desde ?? agora;
  if (agora - inicio >= LIMITE_RECONHECENDO_MS) return { resumo: MENSAGEM_NAO_IDENTIFICADO, desde: inicio, expirou: true };
  return { resumo, desde: inicio, expirou: false };
}

/**
 * O "Reconhecendo…" só conta como parado quando o progresso do voto NÃO avança. Quem só demorou (rosto em movimento,
 * votos chegando devagar) vê o progresso crescer e não vira "Não identificado"; o relógio zera a cada avanço.
 * `anterior` = progresso da resposta anterior em "vendo" (ou `null` se não estava em votação).
 */
export function reconhecimentoAvancou(anterior: number | null, atual: number | undefined): boolean {
  return anterior !== null && atual !== undefined && atual > anterior;
}

// --------------------------------------------------------------------------
// Enquadramento
// --------------------------------------------------------------------------

/** Tempo mínimo vendo só rostos pequenos antes de orientar (quem passa de longe não deve piscar aviso). */
export const ORIENTACAO_APOS_MS = 1500;

/**
 * Orientação discreta quando há rosto na imagem mas pequeno/longe demais para o serviço reconhecer
 * (`rostos_pequenos > 0` e nenhum rosto em condição de voto). Sem o campo (serviço antigo) devolve `null`.
 * Nunca é exibida junto de uma confirmação, e não contradiz a câmera fixa: é só "um pouco", não "pare e olhe".
 */
export function orientacaoEnquadramento(r: RespostaVps | ErroTerminal): string | null {
  if ("erro" in r) return null;
  if ((r.rostos_pequenos ?? 0) <= 0) return null;
  if ((r.rostos ?? 0) > 0 || (r.reconhecendo ?? 0) > 0 || r.estado === "confirmado") return null;
  return "Aproxime-se um pouco";
}
