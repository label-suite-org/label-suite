import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";
import type { Connect } from "vite";

// Private, ignored runtime file. Never copied into the static build or public fixtures.
const snapshotPath = new URL(
  "../../.data/astryx/catalog-snapshot.json",
  import.meta.url,
);
const serveSnapshot: Connect.NextHandleFunction = async (
  request,
  response,
  next,
) => {
  if (request.url?.split("?")[0] !== "/catalog-snapshot.json") return next();
  if (request.method !== "GET") {
    response.statusCode = 405;
    response.end();
    return;
  }
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("Content-Type", "application/json");
  try {
    response.end(await readFile(snapshotPath));
  } catch (error) {
    response.statusCode =
      (error as NodeJS.ErrnoException).code === "ENOENT" ? 404 : 500;
    response.end(JSON.stringify({ error: "Catalog snapshot unavailable" }));
  }
};

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  plugins: [
    tailwindcss(),
    {
      name: "private-catalog-snapshot",
      configureServer(server) {
        server.middlewares.use(serveSnapshot);
      },
      configurePreviewServer(server) {
        server.middlewares.use(serveSnapshot);
      },
    },
  ],
  resolve: {
    alias: { "@": fileURLToPath(new URL("../../src", import.meta.url)) },
  },
  esbuild: { jsx: "automatic" },
  server: { host: "127.0.0.1", port: 4319, strictPort: true },
  build: { outDir: "../../dist/catalog-prototype", emptyOutDir: true },
});
