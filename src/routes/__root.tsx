import { guardarSlugDaUrl } from "@/lib/academia-slug";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { AuthProvider } from "@/hooks/useAuth";
import "@/lib/instalar-evento"; // guarda o aviso de instalação do Android desde o início da página
import { supabase } from "@/integrations/supabase/client";
import { Toaster } from "@/components/ui/sonner";
import { EstadoErro, BOTAO_PRIMARIO, BOTAO_SECUNDARIO } from "@/components/feedback/EstadoErro";
import { OfflineAviso } from "@/components/feedback/OfflineAviso";
import { PixelMeta } from "@/components/PixelMeta";
import { useFrase } from "@/components/feedback/useFrase";
import { FRASES, SERIO, ehTelaSeria } from "@/lib/funnyMessages";

function NotFoundComponent() {
  const frase = useFrase("naoEncontrada");
  return (
    <EstadoErro
      titulo={FRASES.naoEncontrada.titulo}
      mensagem="Essa casa não existe no tabuleiro. O endereço acessado não existe ou foi movido."
      frase={frase}
      codigo={404}
      acoes={
        <Link to="/" className={BOTAO_PRIMARIO}>
          {FRASES.naoEncontrada.botao}
        </Link>
      }
    />
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();

  // Sem detalhe técnico na tela: só o tipo do problema e um código discreto para o suporte.
  const [offline, setOffline] = useState(false);
  useEffect(() => setOffline(!navigator.onLine), []);
  const serio = ehTelaSeria(typeof window === "undefined" ? "/" : window.location.pathname);
  const frase = useFrase(offline ? "offline" : "erro", serio);

  return (
    <EstadoErro
      titulo={serio ? SERIO.erroTitulo : offline ? "Sem conexão" : FRASES.erro.titulo}
      mensagem={offline ? "Sem conexão com a internet. Verifique sua rede e tente novamente." : "Esta página não carregou. Tente novamente ou volte ao início."}
      frase={frase}
      codigo={offline ? "offline" : 500}
      acoes={
        <>
          <button
            type="button"
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className={BOTAO_PRIMARIO}
          >
            {FRASES.erro.botao}
          </button>
          <a href="/" className={BOTAO_SECUNDARIO}>
            Início
          </a>
        </>
      }
    />
  );
}

export const Route = createRootRouteWithContext<{ 
  queryClient: QueryClient;
  supabase: typeof supabase;
}>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "FlowFight Academy" },
      {
        name: "description",
        content: "FlowFight Academy: gestão de academias de lutas — matrículas, cobrança, presença e graduação.",
      },
      { property: "og:type", content: "website" },
      { property: "og:image", content: "https://app.flowfight.com.br/flowfight-logo.png" },
      { name: "theme-color", content: "#0E3A5D" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;700&display=swap",
      },
      { rel: "stylesheet", href: appCss },
      { rel: "icon", href: "/favicon.png", type: "image/png" },
      // Ícone da tela de início (iPhone/Android): marca FlowFight. Sem isto o celular desenha uma letra "P" sozinho.
      { rel: "apple-touch-icon", sizes: "180x180", href: "/apple-touch-icon.png" },
      { rel: "icon", type: "image/png", sizes: "192x192", href: "/icon-192.png" },
      { rel: "icon", type: "image/png", sizes: "512x512", href: "/icon-512.png" },
      { rel: "manifest", href: "/manifest.webmanifest" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

/** Sessão: sai -> limpa cache e reavalia as barreiras de rota. */
function SessionSync() {
  const router = useRouter();
  const queryClient = useQueryClient();

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      if (event === "SIGNED_OUT") {
        void queryClient.cancelQueries();
        queryClient.clear();
      }
      void router.invalidate();
      if (event !== "SIGNED_OUT") void queryClient.invalidateQueries();
    });
    return () => sub.subscription.unsubscribe();
  }, [router, queryClient]);

  return null;
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  // Páginas públicas por academia: guarda o `?a=<slug>` do link (QR, loja, aula experimental) para as próximas chamadas.
  // Na primeira renderização (e não num efeito): efeitos dos filhos rodam antes, e as consultas sairiam sem o cookie.
  useState(() => {
    if (typeof document !== "undefined") guardarSlugDaUrl(document, window.location.search);
  });

  return (
    <QueryClientProvider client={queryClient}>
      <SessionSync />
      <AuthProvider>
        {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
        <Outlet />
        <Toaster position="top-center" richColors />
        <OfflineAviso />
        <PixelMeta />
      </AuthProvider>
    </QueryClientProvider>
  );
}
