import React, { useEffect, useRef, useState } from "react";
import { CameraOff, RefreshCw, Settings, Video, UserCheck, UserMinus, AlertTriangle, SwitchCamera } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { classificarErroCamera, deveReligarCamera, RELIGAR_CAMERA_MS, videoAvancou } from "./terminal-resiliencia";

export type RecognitionResult = {
  status: "match" | "no_match" | "uncertain" | "multiple_faces" | "no_face" | "analyzing" | "no_profiles";
  studentName?: string;
  similarity?: number;
  timestamp: Date;
  message?: string;
};

type CameraStatus =
  | "initializing"
  | "waiting"
  | "denied"
  | "unavailable"
  | "busy"
  | "error";

interface TerminalCameraProps {
  onFrame?: (canvas: HTMLCanvasElement) => void;
  className?: string;
  isLabMode?: boolean;
  lastResult?: RecognitionResult | null;
  /** Intervalo entre quadros entregues a `onFrame`. */
  intervalMs?: number;
  /** Fixa o lado da câmera (ex.: cadastro de rosto = frontal) e não grava nem lê a escolha deste aparelho. */
  forcarLado?: "user" | "environment";
  /** Quando devolve `false` (ex.: quadro anterior ainda em análise) o quadro nem é desenhado no canvas. */
  podeCapturar?: () => boolean;
}

const CHAVE_LADO = "camera-lado";
const CHAVE_DISPOSITIVO = "camera-dispositivo";
/** Quadro parado (currentTime não avança) por tanto tempo = câmera travada/desconectada: religa. */
const CONGELADO_MS = 6000;

function lerArmazenado(chave: string): string {
  try {
    return localStorage.getItem(chave) ?? "";
  } catch {
    return "";
  }
}
function gravarArmazenado(chave: string, valor: string): void {
  try {
    if (valor) localStorage.setItem(chave, valor);
    else localStorage.removeItem(chave);
  } catch {
    /* sem armazenamento: só não lembra */
  }
}

export function TerminalCamera({ onFrame, className, isLabMode = false, lastResult, intervalMs = 1000, forcarLado, podeCapturar }: TerminalCameraProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  // Cada tentativa de abrir a câmera tem um número: a que chega atrasada (StrictMode, desmontagem, troca de câmera) se descarta.
  const geracao = useRef(0);
  const montado = useRef(true);
  const statusRef = useRef<CameraStatus>("initializing");
  const [status, setStatusState] = useState<CameraStatus>("initializing");
  const setStatus = (s: CameraStatus) => {
    statusRef.current = s;
    setStatusState(s);
  };
  const [errorMessage, setErrorMessage] = useState<string>("");
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>("");
  const [showSettings, setShowSettings] = useState(false);
  // O vídeo está mesmo entregando quadros novos (o selo "CÂMERA ATIVA" depende disto).
  const [reproduzindo, setReproduzindo] = useState(false);
  // Frontal ("user") ou traseira ("environment"); a escolha fica lembrada neste aparelho.
  const [lado, setLado] = useState<"user" | "environment">(() => {
    if (forcarLado) return forcarLado;
    return lerArmazenado(CHAVE_LADO) === "environment" ? "environment" : "user";
  });

  const stopStream = () => {
    const stream = streamRef.current;
    if (stream) {
      stream.getTracks().forEach((track) => {
        track.onended = null;
        track.onmute = null;
        track.stop();
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setReproduzindo(false);
  };

  /** Câmera caiu: volta ao estado de erro; o efeito de religar tenta de novo sozinho. */
  const marcarFalha = (mensagem: string) => {
    if (!montado.current) return;
    stopStream();
    setErrorMessage(mensagem);
    setStatus("error");
  };

  const abrirStream = async (deviceId: string | undefined, ladoDesejado: "user" | "environment") => {
    const base = { width: { ideal: 1280 }, height: { ideal: 720 } };
    const porLado: MediaStreamConstraints = { video: { facingMode: { ideal: ladoDesejado }, ...base }, audio: false };
    if (!deviceId) return navigator.mediaDevices.getUserMedia(porLado);
    try {
      return await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: deviceId }, ...base }, audio: false });
    } catch (err) {
      // Câmera salva que não existe mais (trocou de USB, outro aparelho): esquece e cai no padrão por lado.
      if (classificarErroCamera((err as { name?: string } | null)?.name) === "restricao") {
        gravarArmazenado(CHAVE_DISPOSITIVO, "");
        return navigator.mediaDevices.getUserMedia(porLado);
      }
      throw err;
    }
  };

  const startCamera = async (deviceId?: string, ladoDesejado: "user" | "environment" = lado) => {
    const minha = ++geracao.current;
    setStatus("initializing");
    setErrorMessage("");
    stopStream();

    try {
      const stream = await abrirStream(deviceId, ladoDesejado);
      if (!montado.current || minha !== geracao.current) {
        // Desmontou (ou outra tentativa começou) enquanto o navegador pedia a câmera: não deixa o stream aberto.
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;

      const track = stream.getVideoTracks()[0];
      if (track) {
        track.onended = () => marcarFalha("A câmera foi desconectada.");
        // `mute` pode ser passageiro; o vigia de quadros parados cuida do caso permanente.
        track.onmute = () => setReproduzindo(false);
      }

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.onloadedmetadata = () => {
          if (minha === geracao.current) setStatus("waiting");
        };
      }

      // Atualizar lista de dispositivos
      const allDevices = await navigator.mediaDevices.enumerateDevices();
      if (!montado.current || minha !== geracao.current) return;
      setDevices(allDevices.filter((d) => d.kind === "videoinput"));

      // Marca a câmera que realmente abriu.
      const settings = track?.getSettings();
      if (settings?.deviceId) setSelectedDeviceId(settings.deviceId);
    } catch (err) {
      if (!montado.current || minha !== geracao.current) return;
      console.error("Erro ao acessar câmera:", err);
      const tipo = classificarErroCamera((err as { name?: string } | null)?.name);
      if (tipo === "restricao" || tipo === "error") {
        setStatus("error");
        setErrorMessage("Erro inesperado ao inicializar a câmera.");
      } else {
        setStatus(tipo);
      }
    }
  };

  useEffect(() => {
    montado.current = true;
    // Lembra a câmera escolhida neste aparelho (não vale quando o lado é forçado, ex.: cadastro de rosto).
    const salva = forcarLado ? "" : lerArmazenado(CHAVE_DISPOSITIVO);
    void startCamera(salva || undefined);
    return () => {
      montado.current = false;
      geracao.current++;
      stopStream();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Falha (permissão negada, câmera ocupada, desconectada): tenta religar sozinha a cada ~10 s, sem exigir clique.
  useEffect(() => {
    if (!deveReligarCamera(status)) return;
    const id = window.setTimeout(() => {
      const salva = forcarLado ? "" : lerArmazenado(CHAVE_DISPOSITIVO);
      void startCamera(salva || undefined);
    }, RELIGAR_CAMERA_MS);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  // Câmera USB plugada/desplugada: atualiza a lista e, se estava em falha, tenta já.
  useEffect(() => {
    const md = navigator.mediaDevices;
    if (!md?.addEventListener) return;
    const aoMudar = () => {
      void md
        .enumerateDevices()
        .then((todos) => montado.current && setDevices(todos.filter((d) => d.kind === "videoinput")))
        .catch(() => {});
      const track = streamRef.current?.getVideoTracks()[0];
      if (deveReligarCamera(statusRef.current) || (track && track.readyState === "ended")) {
        const salva = forcarLado ? "" : lerArmazenado(CHAVE_DISPOSITIVO);
        void startCamera(salva || undefined);
      }
    };
    md.addEventListener("devicechange", aoMudar);
    return () => md.removeEventListener("devicechange", aoMudar);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Erro do próprio elemento de vídeo.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const aoErrar = () => marcarFalha("O vídeo da câmera parou.");
    video.addEventListener("error", aoErrar);
    return () => video.removeEventListener("error", aoErrar);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Vigia de quadros: só considera a câmera ativa se `currentTime` avança; parada por muito tempo = religa.
  useEffect(() => {
    if (status !== "waiting") {
      setReproduzindo(false);
      return;
    }
    let ultimo: number | null = null;
    let desdeParado: number | null = null;
    const id = window.setInterval(() => {
      const video = videoRef.current;
      if (!video) return;
      const andou = videoAvancou(ultimo, video.currentTime);
      ultimo = video.currentTime;
      setReproduzindo(andou);
      if (andou) {
        desdeParado = null;
      } else {
        desdeParado ??= Date.now();
        const track = streamRef.current?.getVideoTracks()[0];
        if (Date.now() - desdeParado >= CONGELADO_MS || track?.readyState === "ended") {
          marcarFalha("A câmera parou de enviar imagem.");
        }
      }
    }, 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  // Tela sempre acesa enquanto a câmera está ligada (terminal de recepção). Re-solicita ao voltar à aba.
  useEffect(() => {
    if (status !== "waiting" || forcarLado) return;
    type Trava = { release: () => Promise<void> };
    const wl = (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<Trava> } }).wakeLock;
    if (!wl) return;
    let trava: Trava | null = null;
    let ativo = true;
    const pedir = async () => {
      try {
        const nova = await wl.request("screen");
        if (!ativo) await nova.release().catch(() => {});
        else trava = nova;
      } catch {
        /* sem permissão ou aba oculta: tenta de novo ao voltar */
      }
    };
    const aoVisivel = () => {
      if (document.visibilityState === "visible") void pedir();
    };
    void pedir();
    document.addEventListener("visibilitychange", aoVisivel);
    return () => {
      ativo = false;
      document.removeEventListener("visibilitychange", aoVisivel);
      void trava?.release().catch(() => {});
    };
  }, [status, forcarLado]);

  const trocarLado = () => {
    const novo = lado === "user" ? "environment" : "user";
    setLado(novo);
    if (!forcarLado) {
      gravarArmazenado(CHAVE_LADO, novo);
      gravarArmazenado(CHAVE_DISPOSITIVO, ""); // trocar de lado vale mais que a câmera escolhida antes
    }
    setSelectedDeviceId("");
    void startCamera(undefined, novo);
  };

  // Lógica de captura periódica
  useEffect(() => {
    let interval: number;
    if (status === "waiting" && onFrame) {
      interval = window.setInterval(() => {
        // Terminal ainda esperando a resposta do quadro anterior: não gasta CPU desenhando um quadro que seria descartado.
        if (podeCapturar && !podeCapturar()) return;
        if (videoRef.current && canvasRef.current) {
          const video = videoRef.current;
          const canvas = canvasRef.current;
          const context = canvas.getContext("2d");
          if (context && video.videoWidth > 0) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            context.drawImage(video, 0, 0, canvas.width, canvas.height);
            onFrame(canvas);
          }
        }
      }, intervalMs);
    }
    return () => clearInterval(interval);
  }, [status, onFrame, intervalMs, podeCapturar]);

  const renderOverlay = () => {
    switch (status) {
      case "initializing":
        return (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-background/90 text-foreground animate-pulse">
            <RefreshCw className="h-10 w-10 animate-spin text-accent mb-4" />
            <p className="font-display text-lg uppercase tracking-widest">Preparando câmera...</p>
          </div>
        );
      case "denied":
        return (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-background/95 text-foreground p-6 text-center">
            <CameraOff className="h-12 w-12 text-destructive mb-4" />
            <h3 className="font-display text-xl mb-2">Acesso Negado</h3>
            <p className="text-muted-foreground text-sm max-w-xs">
              Permita o acesso à câmera nas configurações do seu navegador. O terminal tenta de novo sozinho a cada 10 segundos.
            </p>
            <Button variant="outline" className="mt-6 rounded-none border-accent/20" onClick={() => startCamera(selectedDeviceId)}>
              Tentar Novamente
            </Button>
          </div>
        );
      case "unavailable":
      case "busy":
      case "error":
        return (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-background/95 text-foreground p-6 text-center">
            <CameraOff className="h-12 w-12 text-destructive mb-4" />
            <h3 className="font-display text-xl mb-2">
              {status === "unavailable" ? "Nenhuma câmera encontrada" : 
               status === "busy" ? "Câmera Ocupada" : "Erro na Câmera"}
            </h3>
            <p className="text-muted-foreground text-sm max-w-xs">
              {status === "unavailable" ? "Verifique se a câmera está conectada corretamente." :
               status === "busy" ? "Outra aplicação está utilizando a câmera no momento." :
               errorMessage || "Não foi possível acessar a câmera."}
            </p>
            <Button variant="outline" className="mt-6 rounded-none border-accent/20" onClick={() => startCamera(selectedDeviceId)}>
              Tentar Novamente
            </Button>
          </div>
        );
      default:
        return null;
    }
  };

  return (
    <div className={cn("relative overflow-hidden bg-[#090909] border border-border/20 aspect-video group", className)}>
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={cn(
          "h-full w-full object-cover transition-opacity duration-700",
          status === "waiting" ? "opacity-100" : "opacity-0"
        )}
      />
      <canvas ref={canvasRef} className="hidden" />

      {status === "waiting" && (
        <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
          <div className={cn(
            "w-[60%] aspect-[3/4] border-2 rounded-[40%] flex items-center justify-center relative transition-colors duration-500",
            lastResult?.status === "match" ? "border-success/50 shadow-[0_0_30px_rgba(34,197,94,0.2)]" :
            lastResult?.status === "no_match" ? "border-destructive/50" :
            lastResult?.status === "uncertain" ? "border-warning/50" :
            "border-accent/30"
          )}>
             <div className="absolute top-0 w-full h-px bg-accent/10 translate-y-20" />
             <div className="absolute inset-0 border border-white/5 rounded-[40%] scale-105" />

             {lastResult && (
               <div className="absolute -bottom-16 left-1/2 -translate-x-1/2 w-max animate-in fade-in slide-in-from-top-4">
                 {lastResult.status === "match" && (
                   <div className="flex flex-col items-center gap-1">
                     <Badge className="bg-success text-white border-none rounded-none px-4 py-1 flex items-center gap-2">
                       <UserCheck size={14} />
                       {lastResult.studentName}
                     </Badge>
                     <span className="text-[10px] font-bold tracking-tighter text-success/80">
                       {lastResult.message || "Identificado"}
                     </span>
                   </div>
                 )}
                 {lastResult.status === "no_match" && (
                   <Badge variant="destructive" className="rounded-none px-4 py-1 flex items-center gap-2">
                     <UserMinus size={14} />
                     Não Identificado
                   </Badge>
                 )}
                 {lastResult.status === "uncertain" && (
                   <Badge variant="outline" className="border-warning text-warning bg-warning/10 rounded-none px-4 py-1 flex items-center gap-2">
                     <AlertTriangle size={14} />
                     {lastResult.message || "Aproxime-se"}
                   </Badge>
                 )}
                 {lastResult.status === "multiple_faces" && (
                   <Badge variant="outline" className="border-destructive text-destructive bg-destructive/10 rounded-none px-4 py-1 flex items-center gap-2">
                     MÚLTIPLOS ROSTOS
                   </Badge>
                 )}
                 {lastResult.status === "analyzing" && (
                   <Badge variant="secondary" className="animate-pulse rounded-none px-4 py-1 text-[10px] tracking-widest uppercase">
                     Analisando...
                   </Badge>
                 )}
                  {lastResult.status === "no_profiles" && (
                    <Badge variant="outline" className="border-destructive text-destructive bg-destructive/10 rounded-none px-4 py-1 flex items-center gap-2">
                      SEM PERFIS CARREGADOS
                    </Badge>
                  )}
                </div>
             )}
          </div>
        </div>
      )}

      {renderOverlay()}

      <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 to-transparent p-3 sm:p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className={cn(
              "h-2.5 w-2.5 rounded-full animate-pulse",
              status === "waiting" && reproduzindo ? "bg-success shadow-[0_0_8px_rgba(34,197,94,0.6)]" : "bg-destructive"
            )} />
            <span className="text-[10px] font-bold tracking-widest text-white uppercase">
              {status === "waiting" && reproduzindo ? "● CÂMERA ATIVA" : "● CÂMERA INDISPONÍVEL"}
            </span>
          </div>
          
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              className="h-9 gap-1.5 text-white hover:bg-white/10"
              onClick={trocarLado}
              aria-label="Trocar câmera frontal e traseira"
            >
              <SwitchCamera className="h-4 w-4" />
              <span className="text-xs">{lado === "user" ? "Frontal" : "Traseira"}</span>
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9 text-white hover:bg-white/10"
              onClick={() => setShowSettings(!showSettings)}
              aria-label="Escolher outra câmera"
            >
              <Settings className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>

      {showSettings && (
        <div className="absolute inset-x-0 bottom-0 top-0 z-20 bg-background/95 p-6 animate-in slide-in-from-bottom-full duration-300">
           <div className="flex items-center justify-between mb-6">
             <h3 className="font-display text-lg uppercase tracking-wider">Configurações da Câmera</h3>
             <Button variant="ghost" size="sm" onClick={() => setShowSettings(false)}>Fechar</Button>
           </div>
           
           <div className="space-y-4">
             <div>
               <label className="text-xs text-muted-foreground uppercase tracking-widest block mb-2">Selecionar Dispositivo</label>
               <div className="grid gap-2">
                 {devices.length > 0 ? devices.map((device) => (
                   <Button
                     key={device.deviceId}
                     variant={selectedDeviceId === device.deviceId ? "default" : "outline"}
                     className="justify-start rounded-none h-12 text-sm"
                     onClick={() => {
                       setSelectedDeviceId(device.deviceId);
                       if (!forcarLado) gravarArmazenado(CHAVE_DISPOSITIVO, device.deviceId);
                       startCamera(device.deviceId);
                       setShowSettings(false);
                     }}
                   >
                     <Video className="h-4 w-4 mr-3" />
                     <span className="truncate">{device.label || `Câmera ${devices.indexOf(device) + 1}`}</span>
                   </Button>
                 )) : (
                   <p className="text-sm text-muted-foreground py-4 text-center border border-dashed border-border">Nenhuma câmera adicional detectada</p>
                 )}
               </div>
             </div>
           </div>
        </div>
      )}
    </div>
  );
}