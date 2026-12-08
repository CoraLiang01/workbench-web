import { defineConfig } from "vite";

export default defineConfig(({ mode }) => ({
  base: mode === "static" ? "./" : "/",
  build: { outDir: mode === "static" ? "dist/static" : "dist/web" },
}));
