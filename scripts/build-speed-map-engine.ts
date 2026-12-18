// Empaqueta el núcleo (lib/) en tools/speed-map/engine.js para la página estática del mapa.
// Uso: node --experimental-strip-types scripts/build-speed-map-engine.ts [salida]
import { build } from "vite";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const out = process.argv[2] ?? resolve(root, "tools/speed-map");
await build({
  configFile: false,
  logLevel: "warn",
  root,
  build: {
    outDir: out,
    emptyOutDir: false,
    copyPublicDir: false,
    minify: false,
    rollupOptions: { output: { banner: "/* Generado por scripts/build-speed-map-engine.ts desde lib/: no editar. */\n/* eslint-disable */" } },
    lib: { entry: resolve(root, "tools/speed-map/engine-entry.ts"), formats: ["es"], fileName: () => "engine.js" },
  },
});
console.log(`engine.js → ${out}`);
