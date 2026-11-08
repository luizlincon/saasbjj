import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, ImagePlus, RotateCcw, Trash2, ZoomIn } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { enquadrar, fotoValida, limitarDeslocamento, TAMANHO_FOTO, ZOOM_MAXIMO } from "@/lib/foto-perfil";

const CAIXA = 280;

type Origem = { img: HTMLImageElement; w: number; h: number };

function carregarImagem(src: string): Promise<Origem> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ img, w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => reject(new Error("Não foi possível abrir essa imagem."));
    img.src = src;
  });
}

/** Gera o JPEG final: o mesmo enquadramento da tela, redimensionado para `TAMANHO_FOTO`. */
function gerarJpeg(o: Origem, zoom: number, dx: number, dy: number): string {
  const canvas = document.createElement("canvas");
  canvas.width = TAMANHO_FOTO;
  canvas.height = TAMANHO_FOTO;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Seu navegador não conseguiu preparar a foto.");
  const e = enquadrar(o, CAIXA, zoom, dx, dy);
  const f = TAMANHO_FOTO / CAIXA;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, TAMANHO_FOTO, TAMANHO_FOTO);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(o.img, e.x * f, e.y * f, o.w * e.escala * f, o.h * e.escala * f);
  for (const qualidade of [0.85, 0.7, 0.55]) {
    const url = canvas.toDataURL("image/jpeg", qualidade);
    if (fotoValida(url)) return url;
  }
  throw new Error("A foto ficou grande demais. Tente aproximar mais do rosto.");
}

/**
 * Escolher a foto (câmera ou arquivo), aproximar, arrastar até o rosto ficar no círculo e salvar. O resultado é um JPEG
 * quadrado de 320 px, entregue a `onSalvar` como data URL (ou `null` para remover).
 */
export function FotoPerfilDialog({
  aberto,
  onFechar,
  fotoAtual,
  onSalvar,
}: {
  aberto: boolean;
  onFechar: () => void;
  fotoAtual: string | null;
  onSalvar: (foto: string | null) => Promise<void>;
}) {
  const [origem, setOrigem] = useState<Origem | null>(null);
  const [zoom, setZoom] = useState(1);
  const [desloc, setDesloc] = useState({ dx: 0, dy: 0 });
  const [camera, setCamera] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const arrasto = useRef<{ x: number; y: number; dx: number; dy: number } | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const pararCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCamera(false);
  }, []);

  useEffect(() => {
    if (!aberto) {
      pararCamera();
      setOrigem(null);
      setZoom(1);
      setDesloc({ dx: 0, dy: 0 });
    }
    return pararCamera;
  }, [aberto, pararCamera]);

  const usar = async (src: string) => {
    try {
      setOrigem(await carregarImagem(src));
      setZoom(1);
      setDesloc({ dx: 0, dy: 0 });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Imagem inválida.");
    }
  };

  const abrirCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
      streamRef.current = stream;
      setOrigem(null);
      setCamera(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      });
    } catch {
      toast.error("Não consegui abrir a câmera. Verifique a permissão do navegador ou use 'Carregar foto'.");
    }
  };

  const tirarFoto = async () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement("canvas");
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext("2d")?.drawImage(v, 0, 0);
    pararCamera();
    await usar(c.toDataURL("image/jpeg", 0.92));
  };

  const doArquivo = (arquivo: File | undefined) => {
    if (!arquivo) return;
    if (!arquivo.type.startsWith("image/")) {
      toast.error("Escolha um arquivo de imagem.");
      return;
    }
    const leitor = new FileReader();
    leitor.onload = () => void usar(String(leitor.result));
    leitor.readAsDataURL(arquivo);
  };

  const trocarZoom = (z: number) => {
    setZoom(z);
    if (origem) setDesloc((d) => limitarDeslocamento(origem, CAIXA, z, d.dx, d.dy));
  };

  const e = origem ? enquadrar(origem, CAIXA, zoom, desloc.dx, desloc.dy) : null;

  const salvar = async (foto: string | null) => {
    setSalvando(true);
    try {
      await onSalvar(foto);
      onFechar();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível salvar a foto.");
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Dialog open={aberto} onOpenChange={(a) => !a && onFechar()}>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>Foto do perfil</DialogTitle>
          <DialogDescription>
            Tire uma foto ou carregue uma imagem. Depois aproxime e arraste para deixar só o rosto no círculo.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col items-center gap-3">
          <div
            className="relative touch-none overflow-hidden rounded-full border border-border bg-muted"
            style={{ width: CAIXA, height: CAIXA, cursor: origem ? "grab" : "default" }}
            onPointerDown={(ev) => {
              if (!origem) return;
              (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
              arrasto.current = { x: ev.clientX, y: ev.clientY, ...desloc };
            }}
            onPointerMove={(ev) => {
              const a = arrasto.current;
              if (!a || !origem) return;
              setDesloc(limitarDeslocamento(origem, CAIXA, zoom, a.dx + ev.clientX - a.x, a.dy + ev.clientY - a.y));
            }}
            onPointerUp={() => (arrasto.current = null)}
            onPointerCancel={() => (arrasto.current = null)}
          >
            {camera && (
              <video ref={videoRef} playsInline muted className="h-full w-full -scale-x-100 object-cover" />
            )}
            {origem && e && (
              <img
                src={origem.img.src}
                alt="Foto para recortar"
                draggable={false}
                className="pointer-events-none absolute max-w-none select-none"
                style={{ left: e.x, top: e.y, width: origem.w * e.escala, height: origem.h * e.escala }}
              />
            )}
            {!camera && !origem && fotoAtual && (
              <img src={fotoAtual} alt="Foto atual" className="h-full w-full object-cover" />
            )}
            {!camera && !origem && !fotoAtual && (
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">Sem foto</div>
            )}
          </div>

          {origem && (
            <label className="flex w-full max-w-[320px] items-center gap-3 text-sm text-muted-foreground">
              <ZoomIn className="h-4 w-4 shrink-0" />
              <input
                type="range"
                min={1}
                max={ZOOM_MAXIMO}
                step={0.01}
                value={zoom}
                onChange={(ev) => trocarZoom(Number(ev.target.value))}
                className="w-full"
                aria-label="Aproximar"
              />
            </label>
          )}

          <div className="flex flex-wrap justify-center gap-2">
            {camera ? (
              <>
                <Button onClick={tirarFoto}>
                  <Camera className="mr-1.5 h-4 w-4" /> Tirar foto
                </Button>
                <Button variant="outline" onClick={pararCamera}>
                  Cancelar câmera
                </Button>
              </>
            ) : (
              <>
                <Button variant="outline" onClick={abrirCamera}>
                  <Camera className="mr-1.5 h-4 w-4" /> {origem ? "Refazer com a câmera" : "Utilizar câmera"}
                </Button>
                <Button variant="outline" onClick={() => inputRef.current?.click()}>
                  <ImagePlus className="mr-1.5 h-4 w-4" /> Carregar foto
                </Button>
                {origem && (
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setZoom(1);
                      setDesloc({ dx: 0, dy: 0 });
                    }}
                  >
                    <RotateCcw className="mr-1.5 h-4 w-4" /> Reenquadrar
                  </Button>
                )}
              </>
            )}
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(ev) => {
                doArquivo(ev.target.files?.[0]);
                ev.target.value = "";
              }}
            />
          </div>
        </div>

        <DialogFooter className="sm:justify-between">
          {fotoAtual ? (
            <Button variant="ghost" className="text-destructive" disabled={salvando} onClick={() => void salvar(null)}>
              <Trash2 className="mr-1.5 h-4 w-4" /> Excluir foto
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="outline" onClick={onFechar} disabled={salvando}>
              Fechar
            </Button>
            <Button
              disabled={!origem || salvando}
              onClick={() => origem && void salvar(gerarJpeg(origem, zoom, desloc.dx, desloc.dy))}
            >
              {salvando ? "Salvando..." : "Salvar foto"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
