import { ErroVps } from "./vps-client.server";

/**
 * Orquestra o envio das fotos de cadastro à VPS. Tudo ou nada: se qualquer foto falhar, o que já
 * foi enviado é apagado na VPS, para não sobrar rosto de aluno sem perfil/consentimento no portal.
 */

const MIN_FOTOS = 1;
const MAX_FOTOS = 8;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

export interface EntradaCadastro {
  studentId: string;
  /** JPEGs em base64, com ou sem prefixo `data:image/jpeg;base64,`. */
  photos: string[];
  enviar: (jpeg: Uint8Array) => Promise<{ rostos: number }>;
  limpar: () => Promise<unknown>;
}

function decodificar(foto: string, indice: number): Uint8Array {
  const puro = foto.replace(/^data:[^,]*,/, "").trim();
  if (!puro || !BASE64.test(puro)) throw new ErroVps("imagem_invalida", indice);
  const bytes = Buffer.from(puro, "base64");
  if (bytes.length === 0) throw new ErroVps("imagem_invalida", indice);
  return new Uint8Array(bytes);
}

export async function cadastrarRostos(entrada: EntradaCadastro): Promise<{ rostos: number }> {
  if (entrada.photos.length < MIN_FOTOS || entrada.photos.length > MAX_FOTOS) {
    throw new ErroVps("quantidade_de_fotos_invalida");
  }
  // Decodifica tudo antes de falar com a rede: foto quebrada não deixa cadastro pela metade.
  const jpegs = entrada.photos.map((foto, i) => decodificar(foto, i + 1));

  let rostos = 0;
  for (const [i, jpeg] of jpegs.entries()) {
    try {
      rostos = (await entrada.enviar(jpeg)).rostos;
    } catch (erro) {
      // Só limpa se alguma foto anterior DESTA chamada já entrou: com uma foto só (ou na primeira), nada foi gravado e
      // apagar levaria junto o cadastro que o aluno já tinha.
      if (i > 0) await entrada.limpar().catch(() => undefined);
      if (erro instanceof ErroVps) throw new ErroVps(erro.codigo, i + 1, erro.mensagem);
      throw erro;
    }
  }
  return { rostos };
}
