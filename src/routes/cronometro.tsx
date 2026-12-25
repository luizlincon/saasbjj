import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Expand, Minimize, Pause, Play, RotateCcw, SkipForward, Volume2, VolumeX } from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  ajustarPlacar,
  CONFIG_PADRAO,
  duracaoTotalMs,
  estadoEm,
  fasesDe,
  formatarTempo,
  lerConfig,
  lider,
  LIMITES,
  PLACAR_VAZIO,
  PRESETS,
  resumoDaConfig,
  roundsDoCronometro,
  somDaTransicao,
  type CampoPlacar,
  type ConfigCronometro,
  type EstadoCronometro,
  type PlacarAtleta,
} from "@/lib/cronometro";
import { liberarSom, tocarSom } from "@/lib/cronometro-som";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/cronometro")({
  head: () => ({
    meta: [
      { title: "Cronômetro de Jiu-Jitsu — FlowFight Academy" },
      { name: "description", content: "Cronômetro de luta e treino de Jiu-Jitsu com rounds, descanso, placar e tela cheia para TV. Sem login." },
      { property: "og:title", content: "Cronômetro de Jiu-Jitsu — FlowFight Academy" },
      { property: "og:description", content: "Rounds, descanso, preparo, placar e tela cheia para TV. Grátis e sem login." },
      // Atalho na tela de início (iPhone): nome curto e abre sem as barras do Safari.
      { name: "apple-mobile-web-app-title", content: "Cronômetro" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "theme-color", content: "#090909" },
    ],
    links: [{ rel: "manifest", href: "/cronometro.webmanifest" }],
  }),
  component: CronometroPage,
});

const CHAVE = "flowfight-cronometro";

interface EventoInstalacao extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/**
 * Atalho próprio na tela de início. A página usa um manifesto separado (`/cronometro.webmanifest`), então o aparelho
 * guarda "Cronômetro" como app à parte, sem misturar com o painel da academia. Android/Chrome: botão que abre o diálogo
 * de instalação. iPhone/iPad: o Safari não permite instalar por botão; mostramos o passo a passo.
 */
function InstalarApp() {
  const [evento, setEvento] = useState<EventoInstalacao | null>(null);
  const [instalado, setInstalado] = useState(false);
  const [ios, setIos] = useState(false);

  useEffect(() => {
    // Troca o manifesto do site (que abre o painel) pelo do cronômetro enquanto esta página está aberta.
    const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    const anterior = link?.getAttribute("href") ?? null;
    link?.setAttribute("href", "/cronometro.webmanifest");

    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    setInstalado(standalone);
    setIos(/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

    const aoOferecer = (e: Event) => {
      e.preventDefault();
      setEvento(e as EventoInstalacao);
    };
    const aoInstalar = () => {
      setInstalado(true);
      setEvento(null);
    };
    window.addEventListener("beforeinstallprompt", aoOferecer);
    window.addEventListener("appinstalled", aoInstalar);
    return () => {
      window.removeEventListener("beforeinstallprompt", aoOferecer);
      window.removeEventListener("appinstalled", aoInstalar);
      if (link && anterior) link.setAttribute("href", anterior);
    };
  }, []);

  if (instalado) return null;

  const instalar = async () => {
    if (!evento) return;
    try {
      await evento.prompt();
      const r = await evento.userChoice;
      if (r.outcome === "accepted") setInstalado(true);
    } catch {
      /* diálogo recusado ou já usado */
    }
    setEvento(null); // o navegador só deixa usar o evento uma vez
  };

  return (
    <section className="mt-10 border border-border p-5" aria-labelledby="instalar">
      <h2 id="instalar" className="font-display text-2xl">Deixar na tela de início</h2>
      <p className="mt-1 text-sm text-muted-foreground">Salve o cronômetro como um app separado no celular, com ícone próprio. Abre em tela cheia e já com os seus tempos.</p>
      {evento ? (
        <Button type="button" onClick={() => void instalar()} className="mt-4 min-h-12 rounded-none text-base font-bold">
          Instalar o cronômetro
        </Button>
      ) : ios ? (
        <ol className="mt-4 list-decimal space-y-1 pl-5 text-sm">
          <li>Abra esta página no <strong>Safari</strong> (outros navegadores do iPhone não instalam).</li>
          <li>Toque em <strong>Compartilhar</strong> (o quadrado com a seta para cima).</li>
          <li>Escolha <strong>Adicionar à Tela de Início</strong> e toque em <strong>Adicionar</strong>.</li>
        </ol>
      ) : (
        <p className="mt-4 text-sm">
          No <strong>Android</strong>: abra o menu do navegador (⋮) e toque em <strong>Instalar app</strong> ou <strong>Adicionar à tela inicial</strong>.
        </p>
      )}
    </section>
  );
}

function lerSalvo(): { config: ConfigCronometro; som: boolean } {
  try {
    const bruto = JSON.parse(window.localStorage.getItem(CHAVE) ?? "null") as { config?: unknown; som?: unknown } | null;
    return { config: lerConfig(bruto?.config), som: bruto?.som !== false };
  } catch {
    return { config: CONFIG_PADRAO, som: true };
  }
}

/** Cor do painel por fase: verde na luta (amarelo no aviso final), vermelho no descanso, âmbar no preparo. */
function visual(estado: EstadoCronometro, config: ConfigCronometro): { fundo: string; rotulo: string } {
  if (estado.terminou) return { fundo: "bg-zinc-800", rotulo: "FIM" };
  switch (estado.fase!.tipo) {
    case "preparo":
      return { fundo: "bg-amber-600", rotulo: "PREPARAR" };
    case "descanso":
      return { fundo: "bg-[#6B3A1F]", rotulo: "DESCANSO" };
    default:
      return { fundo: config.avisoFinalSeg > 0 && estado.restanteSeg <= config.avisoFinalSeg ? "bg-yellow-600" : "bg-emerald-700", rotulo: "LUTA" };
  }
}

function CronometroPage() {
  const [config, setConfig] = useState<ConfigCronometro>(CONFIG_PADRAO);
  const [som, setSom] = useState(true);
  const [pronto, setPronto] = useState(false);
  const [rodando, setRodando] = useState(false);
  const [decorrido, setDecorrido] = useState(0);
  const [placarLigado, setPlacarLigado] = useState(false);
  const [cheia, setCheia] = useState(false);
  // App instalado (celular/tablet na parede): já ocupa a tela toda, então usa o mesmo layout grande da tela cheia.
  const [standalone, setStandalone] = useState(false);
  // iPhone não abre tela cheia de elemento: sem suporte, o botão some em vez de não fazer nada.
  const [podeTelaCheia, setPodeTelaCheia] = useState(true);
  const arena = useRef<HTMLDivElement>(null);
  const botaoPrincipal = useRef<HTMLButtonElement>(null);
  // Tempo = acumulado antes da última pausa + (agora - início da corrida atual). Medido com o relógio do navegador, sem deriva.
  const base = useRef(0);
  const inicio = useRef<number | null>(null);
  const anterior = useRef<EstadoCronometro | null>(null);

  useEffect(() => {
    const salvo = lerSalvo();
    setConfig(salvo.config);
    setSom(salvo.som);
    setPronto(true);
  }, []);

  useEffect(() => {
    if (!pronto) return;
    try {
      window.localStorage.setItem(CHAVE, JSON.stringify({ config, som }));
    } catch {
      /* sem armazenamento: vale só nesta aba */
    }
  }, [config, som, pronto]);

  const estado = useMemo(() => estadoEm(config, decorrido), [config, decorrido]);
  const total = useMemo(() => duracaoTotalMs(config), [config]);
  const { fundo, rotulo } = visual(estado, config);

  // Passa o tempo.
  useEffect(() => {
    if (!rodando) return;
    const id = window.setInterval(() => {
      if (inicio.current !== null) setDecorrido(base.current + (performance.now() - inicio.current));
    }, 100);
    return () => window.clearInterval(id);
  }, [rodando]);

  // Sons e fim.
  useEffect(() => {
    if (rodando && som) {
      const s = somDaTransicao(config, anterior.current, estado);
      if (s) tocarSom(s);
    }
    anterior.current = estado;
    if (estado.terminou && rodando) {
      base.current = total;
      inicio.current = null;
      setDecorrido(total);
      setRodando(false);
    }
  }, [estado, rodando, som, config, total]);

  // Tela acesa enquanto roda (TV e celular não podem apagar no meio da luta).
  useEffect(() => {
    if (!rodando || !("wakeLock" in navigator)) return;
    let trava: WakeLockSentinel | null = null;
    let ativo = true;
    const pedir = () => navigator.wakeLock.request("screen").then((t) => (ativo ? (trava = t) : void t.release()), () => {});
    void pedir();
    const aoVoltar = () => document.visibilityState === "visible" && void pedir();
    document.addEventListener("visibilitychange", aoVoltar);
    return () => {
      ativo = false;
      document.removeEventListener("visibilitychange", aoVoltar);
      void trava?.release().catch(() => {});
    };
  }, [rodando]);

  // Ao voltar de outra aba ou da tela bloqueada o navegador suspende o áudio: sem isto os bipes ficariam mudos até o próximo toque.
  useEffect(() => {
    if (!rodando) return;
    const aoVoltar = () => {
      if (document.visibilityState === "visible") void liberarSom();
    };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => document.removeEventListener("visibilitychange", aoVoltar);
  }, [rodando]);

  const reiniciar = useCallback(() => {
    base.current = 0;
    inicio.current = null;
    anterior.current = null;
    setDecorrido(0);
    setRodando(false);
  }, []);

  const alternar = useCallback(() => {
    if (rodando) {
      if (inicio.current !== null) base.current += performance.now() - inicio.current;
      inicio.current = null;
      setDecorrido(base.current); // o visor para exatamente onde parou
      setRodando(false);
      return;
    }
    const pronta = liberarSom();
    if (estadoEm(config, base.current).terminou) {
      base.current = 0;
      anterior.current = null;
      setDecorrido(0);
    }
    // Sem preparo, a luta começa no zero: o apito de início sai aqui (a troca de fase não acontece).
    if (som && base.current === 0 && fasesDe(config)[0]?.tipo === "luta") void pronta.then(() => tocarSom("inicio"));
    // O apito de início já saiu acima: marca o estado de partida como visto, senão o efeito dos sons o toca uma segunda vez.
    anterior.current = estadoEm(config, base.current);
    inicio.current = performance.now();
    setRodando(true);
  }, [rodando, config, som]);

  const proxima = useCallback(() => {
    const fases = fasesDe(config);
    const alvo = fases.slice(0, estado.indice + 1).reduce((s, f) => s + f.duracaoMs, 0);
    base.current = alvo;
    if (rodando) inicio.current = performance.now();
    setDecorrido(alvo);
  }, [config, estado.indice, rodando]);

  const tentarTelaCheia = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void arena.current?.requestFullscreen?.().catch(() => {});
  }, []);

  useEffect(() => {
    const mq = window.matchMedia("(display-mode: standalone)");
    const ler = () => setStandalone(mq.matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
    ler();
    mq.addEventListener?.("change", ler);
    setPodeTelaCheia(document.fullscreenEnabled === true);
    return () => mq.removeEventListener?.("change", ler);
  }, []);

  useEffect(() => {
    const aoMudar = () => setCheia(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", aoMudar);
    return () => document.removeEventListener("fullscreenchange", aoMudar);
  }, []);

  // Na tela cheia o botão grande já fica em foco: o OK/Enter do controle da TV o aciona sem precisar navegar.
  useEffect(() => {
    if (cheia) botaoPrincipal.current?.focus();
  }, [cheia]);

  // Teclado: espaço inicia/pausa, R reinicia, F tela cheia (fora dos campos de texto).
  useEffect(() => {
    const aoTecla = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return; // Ctrl+F / Ctrl+R são do navegador
      const alvo = e.target as HTMLElement | null;
      const tag = alvo?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      // Com um botão em foco, o Espaço é do próprio botão (clique nativo); R e F continuam valendo.
      // Controle remoto de TV: Play/Pause (mídia) inicia e pausa de qualquer lugar; OK/Enter sem botão em foco também.
      if (e.key === "MediaPlayPause" || e.key === "MediaPlay" || e.key === "MediaPause") {
        e.preventDefault();
        if (e.key === "MediaPlayPause" || (e.key === "MediaPlay") !== rodando) alternar();
        return;
      }
      if (e.key === "Enter" && !tag?.match(/^(BUTTON|A)$/)) {
        e.preventDefault();
        alternar();
        return;
      }
      if (e.code === "Space") {
        if (tag === "BUTTON") return;
        e.preventDefault();
        alternar();
      } else if (e.key === "r" || e.key === "R") reiniciar();
      else if (e.key === "f" || e.key === "F") tentarTelaCheia();
    };
    window.addEventListener("keydown", aoTecla);
    return () => window.removeEventListener("keydown", aoTecla);
  }, [alternar, reiniciar, tentarTelaCheia, rodando]);

  const aplicar = (c: ConfigCronometro) => {
    const nova = lerConfig(c);
    if (JSON.stringify(nova) === JSON.stringify(config)) return; // entrar e sair de um campo sem mudar nada não pode zerar o cronômetro pausado
    setConfig(nova);
    reiniciar();
  };

  const parado = !rodando && decorrido === 0;
  const comFocoNoPrincipal = (acao: () => void) => () => {
    acao();
    if (tg) botaoPrincipal.current?.focus();
  };
  const rounds = roundsDoCronometro(config, estado);
  const tg = cheia || standalone; // layout grande (TV, tela cheia ou app instalado)
  const texto = formatarTempo(estado.restanteSeg);
  // Tempos com hora (1:39:59) têm mais caracteres: o relógio encolhe para nunca passar da largura da tela.
  const f = texto.length > 5 ? 0.9 : 1;

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className={cn("mx-auto flex max-w-5xl items-center justify-between px-5 py-3 sm:py-5", standalone && "hidden")}>
        <Link to="/" aria-label="Voltar ao início">
          <Logo />
        </Link>
        <Link to="/" className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
          Voltar ao site
        </Link>
      </header>

      <main className={cn("mx-auto max-w-5xl px-5 pb-16", standalone && "max-w-none px-0 pb-8")}>
        <h1 className={cn("hidden font-display text-3xl sm:block md:text-4xl", standalone && "!hidden")}>Cronômetro de Jiu-Jitsu</h1>
        <p className={cn("mt-2 hidden text-muted-foreground sm:block", standalone && "!hidden")}>Rounds, descanso e placar. Funciona no celular, no computador e na TV, sem login. Espaço inicia e pausa, R reinicia, F abre a tela cheia.</p>

        {/* Arena: é este bloco que vai para a tela cheia (TV). */}
        <div ref={arena} className={cn("mt-2 overflow-hidden sm:mt-6 bg-zinc-950 text-white", tg && "!mt-0 flex h-dvh flex-col overflow-y-auto")}>
          {/* Marca sempre à vista (também na tela cheia, para a TV da academia). */}
          <div className={cn("flex items-center justify-center gap-3 border-b border-white/10 bg-black sm:gap-5", tg ? "py-[1vh]" : "py-3")}>
            <span className={cn("relative block shrink-0 overflow-hidden rounded-[6px] bg-black ring-1 ring-white/30", tg ? "h-[min(8vh,12vw)] w-[min(8vh,12vw)]" : "h-12 w-12 sm:h-14 sm:w-14")}>
              <svg viewBox="0 0 64 64" role="img" aria-label="Logo da FlowFight" className="h-full w-full"><rect width="64" height="64" fill="#0E3A5D" /><path d="M20 14h26v9H30v7h14v9H30v11h-10z" fill="#FFFFFF" /></svg>
            </span>
            <span className={cn("font-display font-bold uppercase leading-none tracking-[0.12em]", tg ? "text-[min(4.6vh,4.6vw)]" : "text-xl sm:text-3xl")}>FlowFight Academy</span>
          </div>

          <div
            className={cn("flex flex-col items-center justify-center transition-colors duration-300", fundo, tg ? "flex-1 cursor-pointer select-none py-[2vh]" : "py-8")}
            role="timer"
            aria-live="off"
            onClick={tg ? alternar : undefined}
            aria-label={`${rotulo}, ${texto}, ${rounds.faltam} ${rounds.faltam === 1 ? "round faltando" : "rounds faltando"}`}
          >
            <p className={cn("text-center font-semibold uppercase tracking-[0.4em]", tg ? "text-[min(3.2vh,4.6vw)]" : "text-sm sm:text-lg")}>{rotulo}</p>
            <p
              className="text-center font-display font-bold leading-none tabular-nums"
              style={{ fontSize: tg ? `min(${32 * f}vw, ${34 * f}vh)` : `min(${30 * f}vw, ${17 * f}rem)` }}
            >
              {texto}
            </p>
            <RoundsDaLuta rounds={rounds} grande={tg} unica={config.rodadas === 1} />
          </div>

          {tg && parado && (
            <p className="bg-black py-[1vh] text-center text-[min(2.2vh,3.4vw)] uppercase tracking-[0.2em] text-white/80 [@media(max-height:500px)]:hidden">Toque na tela<span className="hidden sm:inline"> ou aperte OK / Enter</span> para iniciar</p>
          )}
          <div className={cn("flex flex-wrap items-center justify-center gap-3", tg ? "bg-black p-[1vh] [@media(max-height:500px)]:gap-2" : "p-4")}>
            <Button
              ref={botaoPrincipal}
              size="lg"
              onClick={alternar}
              className={cn("rounded-none font-bold", tg ? "h-[10vh] min-h-12 min-w-[min(34vw,70%)] text-[min(4.4vh,7vw)] [@media(max-height:500px)]:min-h-10" : "min-h-14 w-full text-lg sm:min-h-12 sm:w-auto sm:min-w-36 sm:text-base")}
            >
              {rodando ? <Pause className={cn("mr-2", tg ? "h-[4.4vh] w-[4.4vh]" : "h-5 w-5")} /> : <Play className={cn("mr-2", tg ? "h-[4.4vh] w-[4.4vh]" : "h-5 w-5")} />}
              {rodando ? "Pausar" : estado.terminou ? "Reiniciar" : decorrido > 0 ? "Continuar" : "Iniciar"}
            </Button>
            <Button size="lg" variant="outline" onClick={comFocoNoPrincipal(reiniciar)} disabled={parado} className={cn("rounded-none border-white/30 bg-transparent text-white hover:bg-white/10", tg ? "min-h-10 px-3 text-sm [@media(max-height:500px)]:min-h-8 [@media(max-height:500px)]:px-2 [@media(max-height:500px)]:text-xs" : "min-h-12", "basis-[calc(50%-0.375rem)] sm:basis-auto")}>
              <RotateCcw className="mr-2 h-5 w-5" /> Zerar
            </Button>
            <Button size="lg" variant="outline" onClick={comFocoNoPrincipal(proxima)} disabled={estado.terminou || parado} className={cn("rounded-none border-white/30 bg-transparent text-white hover:bg-white/10", tg ? "min-h-10 px-3 text-sm [@media(max-height:500px)]:min-h-8 [@media(max-height:500px)]:px-2 [@media(max-height:500px)]:text-xs" : "min-h-12", "basis-[calc(50%-0.375rem)] sm:basis-auto")}>
              <SkipForward className="mr-2 h-5 w-5" /> Pular fase
            </Button>
            <Button size="lg" variant="outline" onClick={comFocoNoPrincipal(() => { setSom((s) => !s); void liberarSom(); })} aria-pressed={som} className={cn("rounded-none border-white/30 bg-transparent text-white hover:bg-white/10", tg ? "min-h-10 px-3 text-sm [@media(max-height:500px)]:min-h-8 [@media(max-height:500px)]:px-2 [@media(max-height:500px)]:text-xs" : "min-h-12", "basis-[calc(50%-0.375rem)] sm:basis-auto")}>
              {som ? <Volume2 className="mr-2 h-5 w-5" /> : <VolumeX className="mr-2 h-5 w-5" />} {som ? "Som ligado" : "Som desligado"}
            </Button>
            {podeTelaCheia && <Button size="lg" variant="outline" onClick={tentarTelaCheia} className={cn("rounded-none border-white/30 bg-transparent text-white hover:bg-white/10", tg ? "min-h-10 px-3 text-sm [@media(max-height:500px)]:min-h-8 [@media(max-height:500px)]:px-2 [@media(max-height:500px)]:text-xs" : "min-h-12", "basis-[calc(50%-0.375rem)] sm:basis-auto")}>
              {cheia ? <Minimize className="mr-2 h-5 w-5" /> : <Expand className="mr-2 h-5 w-5" />} {cheia ? "Sair da tela cheia" : "Tela cheia"}
            </Button>}
          </div>

          <div className="border-t border-white/10 px-4 pb-4 pt-3 [@media(max-height:500px)]:pb-1 [@media(max-height:500px)]:pt-1">
            <label className="flex w-fit cursor-pointer items-center gap-2 text-sm text-white/80">
              <input type="checkbox" checked={placarLigado} onChange={(e) => setPlacarLigado(e.target.checked)} className="h-4 w-4" />
              Mostrar placar (pontos, vantagens e punições)
            </label>
            {/* Sempre montado: ocultar o placar não pode apagar os pontos da luta. */}
            <div hidden={!placarLigado}>
              <Placar />
            </div>
          </div>
        </div>

        <section className="mt-8" aria-labelledby="tempos">
          <h2 id="tempos" className="font-display text-2xl">Tempos</h2>
          <p className="mt-1 text-sm text-muted-foreground">Atual: {resumoDaConfig(config)}{config.preparoSeg > 0 ? ` · preparo ${formatarTempo(config.preparoSeg)}` : ""}. Fica salvo neste aparelho.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {PRESETS.map((p) => {
              const ativo = JSON.stringify(p.config) === JSON.stringify(config);
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={rodando}
                  onClick={() => aplicar(p.config)}
                  aria-pressed={ativo}
                  className={cn("min-h-11 border px-4 py-2 text-left text-sm transition-colors disabled:opacity-50", ativo ? "border-foreground bg-foreground text-background" : "border-border hover:border-foreground")}
                >
                  <span className="block font-medium">{p.nome}</span>
                  <span className="block text-xs opacity-70">{p.detalhe}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <CampoTempo rotulo="Preparo" ajuda="Contagem antes da luta (0 = sem)" seg={config.preparoSeg} max={LIMITES.preparoSeg[1]} desligado={rodando} onChange={(v) => aplicar({ ...config, preparoSeg: v })} />
            <CampoTempo rotulo="Tempo de luta" ajuda="Cada rodada" seg={config.rodadaSeg} max={LIMITES.rodadaSeg[1]} desligado={rodando} onChange={(v) => aplicar({ ...config, rodadaSeg: Math.max(LIMITES.rodadaSeg[0], v) })} />
            <CampoTempo rotulo="Descanso" ajuda="Entre rodadas (0 = sem)" seg={config.descansoSeg} max={LIMITES.descansoSeg[1]} desligado={rodando} onChange={(v) => aplicar({ ...config, descansoSeg: v })} />
            <CampoNumero rotulo="Rodadas" valor={config.rodadas} min={LIMITES.rodadas[0]} max={LIMITES.rodadas[1]} desligado={rodando} onChange={(v) => aplicar({ ...config, rodadas: v })} />
            <CampoNumero rotulo="Aviso no fim da luta (segundos)" ajuda="Cor amarela (e bipe duplo, se maior que 10) quando faltar este tempo. Bipe em 1:00 e contagem nos últimos 10 s sempre tocam." valor={config.avisoFinalSeg} min={LIMITES.avisoFinalSeg[0]} max={LIMITES.avisoFinalSeg[1]} desligado={rodando} onChange={(v) => aplicar({ ...config, avisoFinalSeg: v })} />
          </div>
          {rodando && <p className="mt-3 text-sm text-muted-foreground">Pause o cronômetro para mudar os tempos.</p>}
        </section>

        <InstalarApp />
      </main>
    </div>
  );
}

function CampoTempo({ rotulo, ajuda, seg, max, desligado, onChange }: { rotulo: string; ajuda: string; seg: number; max: number; desligado: boolean; onChange: (seg: number) => void }) {
  // Rascunho em texto: só vira configuração ao sair do campo (digitar "10" passando por "1" ou "" não pode mexer nos tempos).
  const [dm, setDm] = useState(String(Math.floor(seg / 60)));
  const [ds, setDs] = useState(String(seg % 60));
  useEffect(() => {
    setDm(String(Math.floor(seg / 60)));
    setDs(String(seg % 60));
  }, [seg]);
  const lim = (v: string, topo: number) => Math.max(0, Math.min(topo, Math.round(Number(v) || 0)));
  const confirmar = () => {
    const total = Math.max(0, Math.min(max, lim(dm, Math.floor(max / 60)) * 60 + lim(ds, 59)));
    onChange(total);
    // Se o valor final é igual ao atual (ou foi corrigido), o rascunho volta ao que vale.
    setDm(String(Math.floor(total / 60)));
    setDs(String(total % 60));
  };
  const aoEnter = (e: React.KeyboardEvent) => e.key === "Enter" && (e.target as HTMLElement).blur();
  return (
    <fieldset disabled={desligado}>
      <legend className="text-sm font-medium">{rotulo}</legend>
      <div className="mt-1 flex items-center gap-2">
        <Input aria-label={`${rotulo}: minutos`} type="number" inputMode="numeric" min={0} max={Math.floor(max / 60)} value={dm} onChange={(e) => setDm(e.target.value)} onBlur={confirmar} onKeyDown={aoEnter} className="h-11 w-20 rounded-none" />
        <span aria-hidden>min</span>
        <Input aria-label={`${rotulo}: segundos`} type="number" inputMode="numeric" min={0} max={59} value={ds} onChange={(e) => setDs(e.target.value)} onBlur={confirmar} onKeyDown={aoEnter} className="h-11 w-20 rounded-none" />
        <span aria-hidden>s</span>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{ajuda}</p>
    </fieldset>
  );
}

function CampoNumero({ rotulo, ajuda, valor, min, max, desligado, onChange }: { rotulo: string; ajuda?: string; valor: number; min: number; max: number; desligado: boolean; onChange: (v: number) => void }) {
  const [rascunho, setRascunho] = useState(String(valor));
  useEffect(() => setRascunho(String(valor)), [valor]);
  const confirmar = () => {
    const v = Math.max(min, Math.min(max, Math.round(Number(rascunho) || min)));
    onChange(v);
    setRascunho(String(v));
  };
  return (
    <div>
      <label className="text-sm font-medium" htmlFor={`cn-${rotulo}`}>{rotulo}</label>
      <Input id={`cn-${rotulo}`} type="number" inputMode="numeric" min={min} max={max} value={rascunho} disabled={desligado} onChange={(e) => setRascunho(e.target.value)} onBlur={confirmar} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLElement).blur()} className="mt-1 h-11 w-28 rounded-none" />
      {ajuda && <p className="mt-1 text-xs text-muted-foreground">{ajuda}</p>}
    </div>
  );
}

/** Round atual e quantos faltam, com uma bolinha por round (cheia = já foi, anel = em andamento). */
function RoundsDaLuta({ rounds, grande, unica }: { rounds: ReturnType<typeof roundsDoCronometro>; grande: boolean; unica: boolean }) {
  const acabou = rounds.atual === 0;
  const unidade = (n: number) => (n === 1 ? "round" : "rounds");
  return (
    <div className="mt-2 flex flex-col items-center gap-2 sm:mt-3">
      <div className={cn("flex flex-wrap items-end justify-center gap-x-6 gap-y-1 sm:gap-x-12", grande ? "text-[min(3.4vh,4.2vw)]" : "text-sm sm:text-xl")}>
        {unica ? (
          <p className="uppercase tracking-[0.3em] opacity-90">Luta única</p>
        ) : (
          <>
            <p className="text-center uppercase tracking-[0.25em] opacity-90">
              Round
              <span className={cn("ml-3 font-display font-bold tabular-nums", grande ? "text-[min(6.5vh,9vw)]" : "text-3xl sm:text-5xl")}>
                {acabou ? rounds.total : rounds.atual}
              </span>
              <span className="opacity-70"> / {rounds.total}</span>
            </p>
            <p className="text-center uppercase tracking-[0.25em] opacity-90">
              {acabou ? "Terminou" : "Faltam"}
              {!acabou && (
                <span className={cn("ml-3 font-display font-bold tabular-nums", grande ? "text-[min(6.5vh,9vw)]" : "text-3xl sm:text-5xl")}>{rounds.faltam}</span>
              )}
              {!acabou && <span className="opacity-70"> {unidade(rounds.faltam)}</span>}
            </p>
          </>
        )}
      </div>
      {!unica && rounds.total <= 12 && (
        <div className="flex gap-2" aria-hidden>
          {Array.from({ length: rounds.total }, (_, i) => {
            const feito = i < rounds.feitos;
            const agora = !acabou && i + 1 === rounds.atual;
            return (
              <span
                key={i}
                className={cn(
                  "block rounded-full border-2 border-white",
                  grande ? "h-[min(2.4vh,3.4vw)] w-[min(2.4vh,3.4vw)]" : "h-3 w-3 sm:h-4 sm:w-4",
                  feito ? "bg-white" : agora ? "bg-white/40" : "bg-transparent opacity-60",
                )}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- placar

function Placar() {
  const [atletas, setAtletas] = useState<[PlacarAtleta, PlacarAtleta]>(() => PLACAR_VAZIO());
  // Pilha de pontos lançados por atleta, para o botão "desfazer" (voltar o último lance).
  const [lances, setLances] = useState<[number[], number[]]>([[], []]);
  const ganhando = lider(atletas[0], atletas[1]);

  const mexer = (i: 0 | 1, campo: CampoPlacar, delta: number) => {
    setAtletas((a) => {
      const novo = ajustarPlacar(a[i], campo, delta);
      if (novo === a[i]) return a;
      const copia: [PlacarAtleta, PlacarAtleta] = [a[0], a[1]];
      copia[i] = novo;
      return copia;
    });
    // Guarda o que de fato entrou (no teto de 99 entra menos que o botão), para o "desfazer" devolver o valor certo.
    const entrou = ajustarPlacar(atletas[i], campo, delta).pontos - atletas[i].pontos;
    if (campo === "pontos" && entrou > 0) setLances((l) => (i === 0 ? [[...l[0], entrou], l[1]] : [l[0], [...l[1], entrou]]));
  };
  const desfazer = (i: 0 | 1) => {
    const ultimo = lances[i].at(-1);
    if (ultimo === undefined) return;
    setLances((l) => (i === 0 ? [l[0].slice(0, -1), l[1]] : [l[0], l[1].slice(0, -1)]));
    setAtletas((a) => {
      const copia: [PlacarAtleta, PlacarAtleta] = [a[0], a[1]];
      copia[i] = ajustarPlacar(a[i], "pontos", -ultimo);
      return copia;
    });
  };
  const zerar = () => {
    setAtletas((a) => PLACAR_VAZIO(a[0].nome, a[1].nome));
    setLances([[], []]);
  };

  return (
    <div className="mt-3">
      <div className="grid gap-3 sm:grid-cols-2">
        {([0, 1] as const).map((i) => {
          const a = atletas[i];
          return (
            <div key={i} className={cn("border p-3", i === 0 ? "border-white/40" : "border-sky-400/60", ganhando === i ? "bg-white/10" : "bg-transparent")}>
              <Input aria-label={`Nome do atleta ${i + 1}`} value={a.nome} maxLength={30} onChange={(e) => setAtletas((x) => { const c: [PlacarAtleta, PlacarAtleta] = [x[0], x[1]]; c[i] = { ...x[i], nome: e.target.value }; return c; })} className="h-10 rounded-none border-white/20 bg-transparent text-center text-lg font-semibold uppercase text-white" />
              <p className="mt-1 text-center font-display text-8xl font-bold leading-none tabular-nums sm:text-9xl" aria-label={`${a.pontos} pontos`}>{a.pontos}</p>
              <p className="text-center text-xs uppercase tracking-[0.3em] opacity-70">pontos</p>
              <div className="mt-2 flex flex-wrap justify-center gap-2">
                {[2, 3, 4].map((v) => (
                  <Button key={v} type="button" onClick={() => mexer(i, "pontos", v)} className="min-h-11 min-w-14 rounded-none text-base font-bold">+{v}</Button>
                ))}
                <Button type="button" variant="outline" onClick={() => desfazer(i)} disabled={lances[i].length === 0} className="min-h-11 rounded-none border-white/30 bg-transparent text-white hover:bg-white/10">Desfazer</Button>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3 text-center">
                <Contador rotulo="Vantagens" valor={a.vantagens} onMais={() => mexer(i, "vantagens", 1)} onMenos={() => mexer(i, "vantagens", -1)} />
                <Contador rotulo="Punições" valor={a.punicoes} onMais={() => mexer(i, "punicoes", 1)} onMenos={() => mexer(i, "punicoes", -1)} />
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex justify-center">
        <Button type="button" variant="outline" onClick={zerar} className="min-h-11 rounded-none border-white/30 bg-transparent text-white hover:bg-white/10">Zerar placar</Button>
      </div>
    </div>
  );
}

function Contador({ rotulo, valor, onMais, onMenos }: { rotulo: string; valor: number; onMais: () => void; onMenos: () => void }) {
  return (
    <div>
      <p className="text-xs uppercase tracking-[0.2em] opacity-70">{rotulo}</p>
      <div className="mt-1 flex items-center justify-center gap-2">
        <Button type="button" variant="outline" aria-label={`Menos ${rotulo.toLowerCase()}`} onClick={onMenos} className="h-11 w-11 rounded-none border-white/30 bg-transparent p-0 text-xl text-white hover:bg-white/10">−</Button>
        <span className="w-10 font-display text-4xl font-bold tabular-nums" aria-label={`${valor} ${rotulo.toLowerCase()}`}>{valor}</span>
        <Button type="button" aria-label={`Mais ${rotulo.toLowerCase()}`} onClick={onMais} className="h-11 w-11 rounded-none p-0 text-xl">+</Button>
      </div>
    </div>
  );
}
