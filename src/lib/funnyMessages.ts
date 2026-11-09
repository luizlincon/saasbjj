/**
 * Frases descontraídas (Jiu-Jitsu e xadrez) para carregamento, erro e estado vazio. Só apresentação: a mensagem clara do que
 * aconteceu e o botão de ação continuam sempre na tela; a frase é um complemento.
 *
 * Regras: público com crianças e pais, então nada agressivo nem deboche. Telas de pagamento, mensalidade, matrícula e dados
 * financeiros NÃO usam humor (ver `ehTelaSeria`).
 */

export const FRASES = {
  loading: [
    "Amarrando a faixa, já volto...",
    "Calma, estou passando a guarda...",
    "Puxando para a guarda...",
    "Fazendo o aquecimento: polichinelo, fuga de quadril...",
    "Procurando a pegada certa na gola...",
    "Montando a estratégia, igual no xadrez...",
    "Respira, posiciona, finaliza. Carregando...",
    "O professor está demonstrando, presta atenção...",
    "Saindo do cem-quilos, só um segundo...",
    "Vestindo o kimono do avesso e desvirando...",
  ],
  /** Depois de 8 segundos de espera. */
  loadingDemorado: [
    "Está demorando mais que luta de guarda fechada...",
    "Essa posição está bem amarrada, mas a gente sai...",
  ],
  naoEncontrada: {
    titulo: "Jogada inválida.",
    frases: [
      "Essa página saiu da área de luta.",
      "Procuramos até debaixo do tatame e nada.",
      "Essa página fugiu de costas, igual iniciante na primeira aula.",
    ],
    botao: "Voltar ao tatame",
  },
  erro: {
    titulo: "O árbitro parou a luta.",
    frases: [
      "O servidor bateu três vezes. Já estamos voltando.",
      "Tomamos uma raspagem do sistema. Tente de novo em instantes.",
      "Deu câimbra no servidor. Ele está se hidratando.",
    ],
    botao: "Tentar novamente",
  },
  offline: {
    frases: ["Sem internet. Aproveita para beber uma água e volta.", "Parece que alguém puxou o fio para a guarda."],
    botao: "Tentar novamente",
  },
  sessaoExpirada: {
    frases: ["O tempo da luta acabou. Faça login para o próximo round."],
    botao: "Fazer login",
  },
  semPermissao: {
    frases: ["Essa área é do professor. Peça licença antes de entrar no tatame."],
    botao: "Voltar ao início",
  },
  vazio: ["Tatame vazio por aqui. Bora treinar?", "Nenhuma jogada registrada ainda.", "Ninguém no tatame. Que tal adicionar o primeiro?"],
} as const;

/** Versão séria (sem humor) das mensagens, para telas de pagamento e dados financeiros. */
export const SERIO = {
  erroTitulo: "Não foi possível concluir",
  erro: "Ocorreu um problema. Tente novamente em instantes. Se continuar, fale com a recepção.",
  offline: "Sem conexão com a internet. Verifique sua rede e tente novamente.",
  sessaoExpirada: "Sua sessão expirou. Faça login novamente para continuar.",
  semPermissao: "Você não tem permissão para acessar esta área.",
  loading: "Carregando…",
} as const;

export type TipoFrase = "loading" | "loadingDemorado" | "naoEncontrada" | "erro" | "offline" | "sessaoExpirada" | "semPermissao" | "vazio";

function listaDe(tipo: TipoFrase): readonly string[] {
  switch (tipo) {
    case "loading":
      return FRASES.loading;
    case "loadingDemorado":
      return FRASES.loadingDemorado;
    case "naoEncontrada":
      return FRASES.naoEncontrada.frases;
    case "erro":
      return FRASES.erro.frases;
    case "offline":
      return FRASES.offline.frases;
    case "sessaoExpirada":
      return FRASES.sessaoExpirada.frases;
    case "semPermissao":
      return FRASES.semPermissao.frases;
    case "vazio":
      return FRASES.vazio;
  }
}

const ultima = new Map<TipoFrase, string>();

/**
 * Sorteia uma frase do tipo, sem repetir a mesma duas vezes seguidas (por tipo). `aleatorio` existe para os testes.
 */
export function sortearFrase(tipo: TipoFrase, aleatorio: () => number = Math.random): string {
  const lista = listaDe(tipo);
  const anterior = ultima.get(tipo);
  const candidatas = lista.length > 1 ? lista.filter((f) => f !== anterior) : lista;
  const frase = candidatas[Math.min(candidatas.length - 1, Math.floor(aleatorio() * candidatas.length))]!;
  ultima.set(tipo, frase);
  return frase;
}

/** Só para testes. */
export function _zerarUltimas() {
  ultima.clear();
}

const TELAS_SERIAS = /^\/(matricula|regularizacao|financeiro|inadimplencia|segunda-via|produtos|cartaz-matricula|consorcio|trocar-senha)(\/|$)/;

/** Caminhos de pagamento, mensalidade, matrícula e dados financeiros: sem humor. */
export function ehTelaSeria(pathname: string): boolean {
  return TELAS_SERIAS.test(pathname);
}

/** Passos de uma espera: de 0 a 3 s a frase sorteada; depois troca a cada 3 s; passados 8 s, só as frases de demora. */
export const LIMITE_DEMORADO_MS = 8000;
export const TROCA_FRASE_MS = 3000;
