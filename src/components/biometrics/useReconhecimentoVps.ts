import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { emitirTokenTerminal } from "@/services/biometrics/terminal-token.functions";
import { alunosDaTurmaAgora } from "@/services/biometrics/terminal-contexto.functions";
import {
  atualizarPainel,
  limitarReconhecimento,
  orientacaoEnquadramento,
  ORIENTACAO_APOS_MS,
  reconhecimentoAvancou,
  type ErroTerminal,
  type ItemPainel,
  type MensagemTerminal,
  type RespostaVps,
} from "./terminal-estado";
import { precisaRenovar } from "./terminal-token-cliente";
import { ehErroDeSessao, requisitar, TIMEOUT_CONTEXTO_MS, TIMEOUT_RECONHECER_MS } from "./terminal-resiliencia";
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

/** Quanto a mensagem de sessão expirada fica na tela antes de levar ao login. */
const AVISO_SESSAO_MS = 4000;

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
  const navigate = useNavigate();
  const emitir = useServerFn(emitirTokenTerminal);
  const buscarTurma = useServerFn(alunosDaTurmaAgora);
  const token = useRef<{ valor: string; expiraEm: number } | null>(null);
  const ocupado = useRef(false);
  const itensRef = useRef<ItemPainel[]>([]);
  const tela = useRef<HTMLCanvasElement | null>(null);
  // Desde quando o "Reconhecendo…" atual dura: passado o limite, vira "Não identificado".
  const reconhecendoDesde = useRef<number | null>(null);
  // Último progresso do voto: se ele AVANÇA, quem só demorou não vira "Não identificado".
  const progressoAnterior = useRef<number | null>(null);
  // Desde quando só há rosto pequeno/longe na imagem (orientação de enquadramento).
  const pequenoDesde = useRef<number | null>(null);
  const sessaoTratada = useRef(false);

  const [mensagem, setMensagem] = useState<MensagemTerminal>(() => atualizarPainel([], OCIOSO, 0).resumo);
  const [itens, setItens] = useState<ItemPainel[]>([]);
  const [selo, setSelo] = useState<RecognitionResult | null>(null);
  const [indisponivel, setIndisponivel] = useState(false);
  const [orientacao, setOrientacao] = useState<string | null>(null);
  // Sessão do login expirou: o terminal não consegue mais emitir token. Mostra o aviso e leva ao login.
  const [sessaoExpirada, setSessaoExpirada] = useState(false);
  // O último envio do contexto da turma falhou (só o desempate entre parecidos fica de fora; o terminal segue).
  const [contextoComFalha, setContextoComFalha] = useState(false);

  const tratarSessaoExpirada = useCallback(() => {
    if (sessaoTratada.current) return;
    sessaoTratada.current = true;
    setSessaoExpirada(true);
    setTimeout(() => void navigate({ to: "/auth" }), AVISO_SESSAO_MS);
  }, [navigate]);

  const garantirToken = useCallback(
    async (forcar: boolean): Promise<string> => {
      const agora = Math.floor(Date.now() / 1000);
      const atual = token.current;
      if (!forcar && atual && !precisaRenovar(atual.expiraEm, agora, VALIDADE_SEG)) return atual.valor;
      try {
        const novo = await emitir();
        token.current = { valor: novo.token, expiraEm: novo.expiraEm };
        return novo.token;
      } catch (erro) {
        if (ehErroDeSessao(erro)) tratarSessaoExpirada();
        throw erro;
      }
    },
    [emitir, tratarSessaoExpirada],
  );

  // Turma da hora: só desempata entre crianças parecidas. Se falhar, o reconhecimento segue igual, sem o desempate,
  // e o próximo ciclo (60 s) tenta de novo.
  const sincronizarTurma = useCallback(async () => {
    try {
      const { alunos } = await buscarTurma();
      const enviarContexto = async (forcar: boolean) => {
        const valor = await garantirToken(forcar);
        return requisitar(
          fetch,
          `${BASE}/v1/contexto`,
          {
            method: "PUT",
            headers: { Authorization: `Bearer ${valor}`, "Content-Type": "application/json" },
            body: JSON.stringify({ alunos }),
          },
          TIMEOUT_CONTEXTO_MS,
        );
      };
      let r = await enviarContexto(false);
      // Token recusado: renova uma vez e repete.
      if (r.ok && r.res.status === 401) r = await enviarContexto(true);
      if (!r.ok || !r.res.ok) {
        console.warn("[terminal] contexto da turma não enviado:", r.ok ? r.res.status : r.motivo);
        setContextoComFalha(true);
        return;
      }
      setContextoComFalha(false);
    } catch (erro) {
      if (ehErroDeSessao(erro)) tratarSessaoExpirada();
      else console.warn("[terminal] contexto da turma falhou:", erro);
      setContextoComFalha(true);
    }
  }, [buscarTurma, garantirToken, tratarSessaoExpirada]);

  useEffect(() => {
    void sincronizarTurma();
    const id = setInterval(() => void sincronizarTurma(), CONTEXTO_A_CADA_MS);
    return () => clearInterval(id);
  }, [sincronizarTurma]);

  const enviar = useCallback(
    async (jpeg: Blob, jaRenovou = false): Promise<RespostaVps | ErroTerminal | null> => {
      let valor: string;
      try {
        valor = await garantirToken(jaRenovou);
      } catch {
        return { erro: "vps_indisponivel" };
      }
      // Sem resposta em ~4 s = indisponível (e a trava `ocupado` é liberada pelo finally de `onFrame`).
      const r = await requisitar(
        fetch,
        `${BASE}/v1/reconhecer`,
        { method: "POST", headers: { Authorization: `Bearer ${valor}`, "Content-Type": "image/jpeg" }, body: jpeg },
        TIMEOUT_RECONHECER_MS,
      );
      if (!r.ok) return { erro: "vps_indisponivel" };
      const res = r.res;
      // Token vencido ou recusado: renova uma vez e repete o mesmo quadro.
      if (res.status === 401 && !jaRenovou) return enviar(jpeg, true);
      // Serviço ocupado (fila de inferência cheia, 503/429): não é falha. Descarta este quadro; o próximo ciclo tenta de novo.
      // (só quando o serviço manda Retry-After: um 503 qualquer de proxy continua contando como indisponível.)
      if ((res.status === 503 || res.status === 429) && res.headers.has("Retry-After")) return null;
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
        if (resposta === null) return;
        const agora = Date.now();
        const antes = new Set(itensRef.current.map((i) => `${i.alunoId}:${i.ate}`));
        const { itens: novaLista, resumo } = atualizarPainel(itensRef.current, resposta, agora);
        itensRef.current = novaLista;
        setItens(novaLista);
        // Voto que avança não está parado: zera o relógio do "Não identificado".
        const progresso = "erro" in resposta ? undefined : resposta.progresso;
        const andando = !("erro" in resposta) && resposta.estado === "vendo";
        if (reconhecimentoAvancou(progressoAnterior.current, progresso)) reconhecendoDesde.current = agora;
        progressoAnterior.current = andando ? (progresso ?? null) : null;
        const limite = limitarReconhecimento(resumo, reconhecendoDesde.current, agora);
        reconhecendoDesde.current = limite.desde;
        setMensagem(limite.resumo);
        const seloNovo = paraSelo(novaLista.filter((i) => !antes.has(`${i.alunoId}:${i.ate}`)), resposta);
        setSelo(limite.expirou ? { status: "no_match", timestamp: new Date() } : seloNovo);
        setIndisponivel("erro" in resposta);
        // Orientação de enquadramento: só depois de ~1,5 s vendo apenas rosto pequeno/longe (quem passa não vê aviso piscando).
        if (orientacaoEnquadramento(resposta)) {
          pequenoDesde.current ??= agora;
          setOrientacao(agora - pequenoDesde.current >= ORIENTACAO_APOS_MS ? orientacaoEnquadramento(resposta) : null);
        } else {
          pequenoDesde.current = null;
          setOrientacao(null);
        }
      } catch (erro) {
        console.error("[terminal] falha ao processar quadro:", erro);
        setIndisponivel(true);
      } finally {
        ocupado.current = false;
      }
    },
    [enviar, reduzir],
  );

  // Terminal livre para um novo quadro (o canvas nem é desenhado enquanto o anterior ainda é analisado).
  const livre = useCallback(() => !ocupado.current, []);

  return { onFrame, livre, mensagem, itens, selo, indisponivel, orientacao, sessaoExpirada, contextoComFalha };
}
