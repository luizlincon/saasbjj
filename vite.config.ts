import { defineConfig, loadEnv } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import tsConfigPaths from "vite-tsconfig-paths";
import { nitro } from "nitro/vite";

// O portal roda numa VPS (Node). O alvo do build é `node-server`; `NITRO_PRESET` ainda pode trocá-lo.
export default defineConfig(({ command, mode }) => {
  const envDefine: Record<string, string> = {};
  for (const [chave, valor] of Object.entries(loadEnv(mode, process.cwd(), "VITE_"))) {
    envDefine[`import.meta.env.${chave}`] = JSON.stringify(valor);
  }
  return {
    server: { host: "::", port: 8080 },
    define: envDefine,
    resolve: {
      alias: { "@": `${process.cwd()}/src` },
      dedupe: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime", "@tanstack/react-query", "@tanstack/query-core"],
    },
    plugins: [
      tailwindcss(),
      tsConfigPaths({ projects: ["./tsconfig.json"] }),
      // Redireciona a entrada de servidor do TanStack Start para src/server.ts (nosso invólucro de erros de SSR).
      tanstackStart({
        server: { entry: "server" },
        importProtection: { behavior: "error", client: { files: ["**/server/**"], specifiers: ["server-only"] } },
      }),
      ...(command === "build" ? [nitro({ preset: process.env["NITRO_PRESET"] ?? "node-server" })] : []),
      viteReact(),
    ],
  };
});
