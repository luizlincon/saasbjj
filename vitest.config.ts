// Config separada do vite.config.ts de proposito: o vite.config.ts carrega plugins de SSR/Nitro
// que nao servem aos testes unitarios.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
});
