import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { emitirTokenTerminal } from "@/services/biometrics/terminal-token.functions";
import { alunosDaTurmaAgora } from "@/services/biometrics/terminal-contexto.functions";
import {
  atualizarPainel,
  limitarReconhecimento,
  type ErroTerminal,
  type ItemPainel,
  type MensagemTerminal,
  type RespostaVps,
} from "./terminal-estado";
import { precisaRenovar } from "./terminal-token-cliente";
import type { RecognitionResult } from "./TerminalCamera";

/**
 * Base da API do serviço de reconhecimento. No nexus é o mesmo domínio do portal (`/facial`, via Caddy), então não há
 * CORS. Com o site em outro domínio (ex.: outro domínio) e o serviço numa VPS, defina `VITE_FACIAL_API_BASE` (variável de
 * BUILD) com a URL HTTPS da VPS e `ORIGENS_PERMITIDAS` no serviço (ver `facial-vps/deploy/INSTALAR.md`, seção 10).
 */
const BASE: string = (import.meta.env["VITE_FACIAL_API_BASE"] as string | undefined) ?? "/facial";

/**
 * Largura máxima do quadro enviado. NÃO reduzir sem recalibrar: `LARGURA_MIN_RECONHECER` (80 px) da VPS é medida
 * em pixels da imagem recebida, e um quadro de 640 px faria rostos normais parecerem longe demais.
 */
const LARGURA_MAXIMA = 1280;
const QUALIDADE_JPEG = 0.7;
const VALIDADE_SEG = 43200;
/** De quanto em quanto tempo o terminal diz ao serviço quem está na turma da hora. */
const CONTEXTO_A_CADA_MS = 60_000;

const OCIOSO: RespostaVps = { estado: "ocioso", progresso: 0, confianca: 0, aluno_id: null, site: null };

/** Selo sobre a câmera: resume o quadro (quem acabou de ser confirmado, ou "analisando"). */
function paraSelo(itensNovos: ItemPainel[], r: RespostaVps | ErroTerminal): RecognitionResult | null {
  const timestamp = new Date();
  if ("erro" in r) return null;
  const primeiro = itensNovos[0];
  if (primeiro) {
    return {
      status: primeiro.tipo === "ok" ? "match" : "uncertain",
      studentName: primeiro.titulo,
      timestamp,
      ...(primeiro.detalhe ? { message: primeiro.detalhe } : {}),
    };
  }
  if (r.estado === "desconhecido") return { status: "no_match", timestamp };
  if (r.estado === "vendo" && (r.reconhecendo ?? 0) > 0) return { status: "analyzing", timestamp };
  return null;
}

/**
 * Liga a câmera do terminal ao serviço de reconhecimento: reduz o quadro, envia com o token do terminal
 * e traduz a resposta em lista de pessoas e faixa de resumo. Um quadro por vez (o próximo só sai depois da resposta).
 * Vários rostos no mesmo quadro são reconhecidos juntos.
 */
export function useReconhecimentoVps() {
  const emitir = useServerFn(emitirTokenTerminal);
  const buscarTurma = useServerFn(alunosDaTurmaAgora);
  const token = useRef<{ valor: string; expiraEm: number } | null>(null);
  const ocupado = useRef(false);
  const itensRef = useRef<ItemPainel[]>([]);
  const tela = useRef<HTMLCanvasElement | null>(null);
  // Desde quando o "Reconhecendo…" atual dura: passado o limite, vira "Não identificado".
  const reconhecendoDesde = useRef<number | null>(null);

  const [mensagem, setMensagem] = useState<MensagemTerminal>(() => atualizarPainel([], OCIOSO, 0).resumo);
  const [itens, setItens] = useState<ItemPainel[]>([]);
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

  // Turma da hora: só desempata entre crianças parecidas. Se falhar, o reconhecimento segue igual, sem o desempate.
  const sincronizarTurma = useCallback(async () => {
    try {
      const { alunos } = await buscarTurma();
      const valor = await garantirToken(false);
      await fetch(`${BASE}/v1/contexto`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${valor}`, "Content-Type": "application/json" },
        body: JSON.stringify({ alunos }),
      });
    } catch {
      /* sem contexto da turma o reconhecimento funciona igual */
    }
  }, [buscarTurma, garantirToken]);

  useEffect(() => {
    void sincronizarTurma();
    const id = setInterval(() => void sincronizarTurma(), CONTEXTO_A_CADA_MS);
    return () => clearInterval(id);
  }, [sincronizarTurma]);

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
        const agora = Date.now();
        const antes = new Set(itensRef.current.map((i) => `${i.alunoId}:${i.ate}`));
        const { itens: novaLista, resumo } = atualizarPainel(itensRef.current, resposta, agora);
        itensRef.current = novaLista;
        setItens(novaLista);
        const limite = limitarReconhecimento(resumo, reconhecendoDesde.current, agora);
        reconhecendoDesde.current = limite.desde;
        setMensagem(limite.resumo);
        const seloNovo = paraSelo(novaLista.filter((i) => !antes.has(`${i.alunoId}:${i.ate}`)), resposta);
        setSelo(limite.expirou ? { status: "no_match", timestamp: new Date() } : seloNovo);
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

  return { onFrame, mensagem, itens, selo, indisponivel };
}
