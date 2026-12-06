/**
 * Conexão do tráfego pago (Meta Ads e Google Ads). Regras puras, sem acesso a banco nem segredo.
 *
 * Cada plataforma tem campos públicos (IDs, guardados em claro) e campos SECRETOS (tokens, guardados cifrados só no servidor).
 * O navegador envia o segredo uma vez e nunca mais o recebe de volta: a tela só mostra se está preenchido e os 4 últimos caracteres.
 */

export const PLATAFORMAS = ["meta", "google"] as const;
export type Plataforma = (typeof PLATAFORMAS)[number];

export interface CampoDaConexao {
  chave: string;
  rotulo: string;
  ajuda: string;
  segredo: boolean;
  obrigatorio: boolean;
  placeholder?: string;
}

export interface DefinicaoDaPlataforma {
  id: Plataforma;
  nome: string;
  descricao: string;
  /** Onde o cliente encontra cada dado. */
  onde: string;
  campos: CampoDaConexao[];
}

export const DEFINICOES: Record<Plataforma, DefinicaoDaPlataforma> = {
  meta: {
    id: "meta",
    nome: "Meta Ads (Facebook e Instagram)",
    descricao: "Lê campanhas, gasto e resultados da conta de anúncios e prepara o envio de conversões pela API de Conversões.",
    onde: "Gerenciador de Negócios > Configurações > Usuários do sistema > Gerar token (permissões ads_read e, para conversões, ads_management).",
    campos: [
      { chave: "conta_anuncios", rotulo: "ID da conta de anúncios", ajuda: "Começa com act_ (o sistema completa se faltar).", segredo: false, obrigatorio: true, placeholder: "act_1234567890" },
      { chave: "pixel_id", rotulo: "ID do Pixel (conjunto de dados)", ajuda: "Usado para enviar conversões (matrícula, aula experimental).", segredo: false, obrigatorio: false, placeholder: "1234567890123456" },
      { chave: "pagina_id", rotulo: "ID da página do Facebook", ajuda: "Opcional. Necessário para leads de formulário.", segredo: false, obrigatorio: false },
      { chave: "codigo_de_teste", rotulo: "Código de teste de eventos", ajuda: "Opcional. Enquanto preenchido, os eventos vão só para a aba de teste do Meta.", segredo: false, obrigatorio: false, placeholder: "TEST12345" },
      { chave: "token", rotulo: "Token de acesso", ajuda: "Token de longa duração do usuário do sistema. Fica cifrado no servidor.", segredo: true, obrigatorio: true },
    ],
  },
  google: {
    id: "google",
    nome: "Google Ads",
    descricao: "Lê campanhas, custo e conversões da conta e prepara o envio de conversões offline.",
    onde: "Google Ads > Ferramentas > Central de API (token de desenvolvedor) e Google Cloud > Credenciais OAuth (ID e segredo do cliente, token de atualização).",
    campos: [
      { chave: "customer_id", rotulo: "ID do cliente (conta de anúncios)", ajuda: "10 dígitos, com ou sem hífens.", segredo: false, obrigatorio: true, placeholder: "123-456-7890" },
      { chave: "login_customer_id", rotulo: "ID da conta administradora (MCC)", ajuda: "Opcional. Só se a conta estiver dentro de uma conta administradora.", segredo: false, obrigatorio: false, placeholder: "123-456-7890" },
      { chave: "client_id", rotulo: "ID do cliente OAuth", ajuda: "Do Google Cloud > Credenciais.", segredo: false, obrigatorio: true },
      { chave: "client_secret", rotulo: "Segredo do cliente OAuth", ajuda: "Fica cifrado no servidor.", segredo: true, obrigatorio: true },
      { chave: "refresh_token", rotulo: "Token de atualização (refresh token)", ajuda: "Gerado ao autorizar o acesso à conta. Fica cifrado no servidor.", segredo: true, obrigatorio: true },
      { chave: "developer_token", rotulo: "Token de desenvolvedor", ajuda: "Da Central de API do Google Ads. Fica cifrado no servidor.", segredo: true, obrigatorio: true },
    ],
  },
};

export function ehPlataforma(v: unknown): v is Plataforma {
  return typeof v === "string" && (PLATAFORMAS as readonly string[]).includes(v);
}

/** Limpa o que o usuário colou: espaços, quebras de linha, aspas e o "Bearer " do começo de tokens. */
export function limparValor(chave: string, bruto: string): string {
  let v = bruto.replace(/[\r\n\t]/g, "").trim().replace(/^["']|["']$/g, "").trim();
  if (/token|secret/.test(chave)) v = v.replace(/^Bearer\s+/i, "").replace(/\s+/g, "");
  if (chave === "conta_anuncios") {
    const digitos = v.replace(/^act_/i, "").replace(/\D/g, "");
    v = digitos ? `act_${digitos}` : "";
  }
  if (chave === "customer_id" || chave === "login_customer_id") v = v.replace(/\D/g, "");
  if (chave === "pixel_id" || chave === "pagina_id") v = v.replace(/\D/g, "");
  return v;
}

/** Erro de formato de um campo já limpo (vazio é tratado fora). `null` = válido. */
export function erroDoCampo(chave: string, valor: string): string | null {
  if (!valor) return null;
  if (valor.length > 2000) return "Valor longo demais.";
  if (chave === "conta_anuncios" && !/^act_\d{5,20}$/.test(valor)) return "O ID da conta deve ser algo como act_1234567890.";
  if ((chave === "customer_id" || chave === "login_customer_id") && !/^\d{10}$/.test(valor)) return "O ID do Google Ads tem 10 dígitos.";
  if ((chave === "pixel_id" || chave === "pagina_id") && !/^\d{5,20}$/.test(valor)) return "Use só números.";
  if (chave === "token" && valor.length < 20) return "O token parece curto demais. Copie ele inteiro.";
  if (chave === "client_id" && !/\.apps\.googleusercontent\.com$/.test(valor)) return "O ID do cliente termina em .apps.googleusercontent.com.";
  if (chave === "refresh_token" && valor.length < 20) return "O token de atualização parece curto demais.";
  return null;
}

export interface ResultadoDaValidacao {
  ok: boolean;
  /** Campos públicos e segredos já limpos. Segredo ausente = manter o que já está guardado. */
  publicos: Record<string, string>;
  segredos: Record<string, string>;
  erros: Record<string, string>;
}

/**
 * Valida o envio do formulário. `jaGuardados` = chaves de segredo que já existem no servidor: o segredo pode ficar em branco
 * (mantém o atual) e só é cobrado se ainda não existe. Campo público em branco apaga o valor.
 */
export function validarEnvio(plataforma: Plataforma, entrada: Record<string, string | undefined>, jaGuardados: readonly string[] = []): ResultadoDaValidacao {
  const publicos: Record<string, string> = {};
  const segredos: Record<string, string> = {};
  const erros: Record<string, string> = {};
  for (const campo of DEFINICOES[plataforma].campos) {
    const valor = limparValor(campo.chave, entrada[campo.chave] ?? "");
    if (campo.segredo) {
      if (!valor) {
        if (campo.obrigatorio && !jaGuardados.includes(campo.chave)) erros[campo.chave] = "Obrigatório.";
        continue;
      }
      const e = erroDoCampo(campo.chave, valor);
      if (e) erros[campo.chave] = e;
      else segredos[campo.chave] = valor;
      continue;
    }
    if (!valor) {
      if (campo.obrigatorio) erros[campo.chave] = "Obrigatório.";
      continue;
    }
    const e = erroDoCampo(campo.chave, valor);
    if (e) erros[campo.chave] = e;
    else publicos[campo.chave] = valor;
  }
  return { ok: Object.keys(erros).length === 0, publicos, segredos, erros };
}

/** O que a tela pode mostrar de um segredo: nunca o valor, só se existe e os 4 últimos caracteres (se for longo). */
export function mascarar(valor: string): string {
  return valor.length >= 12 ? `••••••••${valor.slice(-4)}` : "••••••••";
}

export type SituacaoDaConexao = "nao_configurada" | "incompleta" | "salva" | "conectada" | "com_erro";

export const ROTULO_SITUACAO: Record<SituacaoDaConexao, string> = {
  nao_configurada: "Não configurada",
  incompleta: "Faltam dados",
  salva: "Dados salvos (não testada)",
  conectada: "Conectada",
  com_erro: "Erro na conexão",
};

/** Situação a partir do que está guardado e do último teste. */
export function situacaoDaConexao(
  plataforma: Plataforma,
  guardados: { publicos: readonly string[]; segredos: readonly string[] },
  teste: { ok: boolean | null },
): SituacaoDaConexao {
  const campos = DEFINICOES[plataforma].campos;
  const algum = guardados.publicos.length + guardados.segredos.length > 0;
  if (!algum) return "nao_configurada";
  const completo = campos.filter((c) => c.obrigatorio).every((c) => (c.segredo ? guardados.segredos : guardados.publicos).includes(c.chave));
  if (!completo) return "incompleta";
  if (teste.ok === true) return "conectada";
  if (teste.ok === false) return "com_erro";
  return "salva";
}
