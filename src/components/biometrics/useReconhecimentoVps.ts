import { useCallback, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { emitirTokenTerminal } from "@/services/biometrics/terminal-token.functions";
import {
  aplicarResposta,
  mensagemTerminal,
  type Destaque,
  type ErroTerminal,
  type MensagemTerminal,
  type RespostaVps,
} from "./terminal-estado";
import { precisaRenovar } from "./terminal-token-cliente";
import type { RecognitionResult } from "./TerminalCamera";

/**
 * Base da API do serviço de reconhecimento. No nexus é o mesmo domínio do portal (`/facial`, via Caddy), então não há
 * CORS. Com o site em outro domínio (ex.: Lovable) e o serviço numa VPS, defina `VITE_FACIAL_API_BASE` (variável de
 * BUILD) com a URL HTTPS da VPS e `ORIGENS_PERMITIDAS` no serviço (ver `facial-vps/deploy/INSTALAR.md`, seção 10).
 */
const BASE: string = (import.meta.env["VITE_FACIAL_API_BASE"] as string | undefined) ?? "/facial";

/**
 * Largura máxima do quadro enviado. NÃO reduzir sem recalibrar: `LARGURA_MIN_ROSTO` (110 px) da VPS é medida
 * em pixels da imagem recebida, e um quadro de 640 px faria rostos normais parecerem longe demais.
 */
const LARGURA_MAXIMA = 1280;
const QUALIDADE_JPEG = 0.7;
const VALIDADE_SEG = 43200;

const OCIOSO: RespostaVps = { estado: "ocioso", progresso: 0, confianca: 0, aluno_id: null, site: null };

function paraSelo(m: MensagemTerminal, r: RespostaVps | ErroTerminal): RecognitionResult | null {
  const timestamp = new Date();
  if ("erro" in r) return null;
  switch (m.tipo) {
    case "ok":
      return { status: "match", studentName: m.titulo, timestamp, ...(m.detalhe ? { message: m.detalhe } : {}) };
    case "aviso":
      return r.estado === "desconhecido" && m.titulo === "Não reconhecido"
        ? { status: "no_match", timestamp }
        : { status: "uncertain", timestamp, message: m.titulo };
    case "neutro":
      return r.estado === "vendo" ? { status: "analyzing", timestamp } : null;
    default:
      return null;
  }
}

/**
 * Liga a câmera do terminal ao serviço de reconhecimento: reduz o quadro, envia com o token do terminal
 * e traduz a resposta em mensagem de tela. Um quadro por vez (o próximo só sai depois da resposta).
 */
export function useReconhecimentoVps() {
  const emitir = useServerFn(emitirTokenTerminal);
  const token = useRef<{ valor: string; expiraEm: number } | null>(null);
  const ocupado = useRef(false);
  const destaque = useRef<Destaque | null>(null);
  const tela = useRef<HTMLCanvasElement | null>(null);

  const [mensagem, setMensagem] = useState<MensagemTerminal>(() => mensagemTerminal(OCIOSO));
  const [selo, setSelo] = useState<RecognitionResult | null>(null);
  const [indisponivel, setIndisponivel] = useState(false);

  const garantirToken = useCallback(
    async (forcar: boolean): Promise<string> => {
      const agora = Math.floor(Date.now() / 1000);
      const atual = token.current;
      if (!forcar && atual && !precisaRenovar(atual.expiraEm, agora, VALIDADE_SEG)) return atual.valor;
      const novo = await emitir();
      token.current = { valor: novo.token, expiraEm: novo.expiraEm };
      return novo.token;
    },
    [emitir],
  );

  const enviar = useCallback(
    async (jpeg: Blob, jaRenovou = false): Promise<RespostaVps | ErroTerminal> => {
      let valor: string;
      try {
        valor = await garantirToken(jaRenovou);
      } catch {
        return { erro: "vps_indisponivel" };
      }
      let res: Response;
      try {
        res = await fetch(`${BASE}/v1/reconhecer`, {
          method: "POST",
          headers: { Authorization: `Bearer ${valor}`, "Content-Type": "image/jpeg" },
          body: jpeg,
        });
      } catch {
        return { erro: "vps_indisponivel" };
      }
      // Token vencido ou recusado: renova uma vez e repete o mesmo quadro.
      if (res.status === 401 && !jaRenovou) return enviar(jpeg, true);
      if (!res.ok) return { erro: "vps_indisponivel" };
      try {
        return (await res.json()) as RespostaVps;
      } catch {
        return { erro: "vps_indisponivel" };
      }
    },
    [garantirToken],
  );

  const reduzir = useCallback((origem: HTMLCanvasElement): Promise<Blob> => {
    const escala = Math.min(1, LARGURA_MAXIMA / origem.width);
    const canvas = (tela.current ??= document.createElement("canvas"));
    canvas.width = Math.round(origem.width * escala);
    canvas.height = Math.round(origem.height * escala);
    canvas.getContext("2d")?.drawImage(origem, 0, 0, canvas.width, canvas.height);
    return new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob falhou"))), "image/jpeg", QUALIDADE_JPEG),
    );
  }, []);

  const onFrame = useCallback(
    async (origem: HTMLCanvasElement) => {
      if (ocupado.current || origem.width === 0) return;
      ocupado.current = true;
      try {
        const resposta = await enviar(await reduzir(origem));
        const { exibir, destaque: novo } = aplicarResposta(destaque.current, resposta, Date.now());
        destaque.current = novo;
        setMensagem(exibir);
        setSelo(paraSelo(exibir, resposta));
        setIndisponivel("erro" in resposta);
      } catch (erro) {
        console.error("[terminal] falha ao processar quadro:", erro);
        setIndisponivel(true);
      } finally {
        ocupado.current = false;
      }
    },
    [enviar, reduzir],
  );

  return { onFrame, mensagem, selo, indisponivel };
}
