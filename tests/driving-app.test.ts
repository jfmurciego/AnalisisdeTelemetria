import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

const dir = new URL("../tools/speed-map/", import.meta.url);
const read = (f: string) => readFileSync(new URL(f, dir), "utf8");

test("el manifiesto de la app de conducción es instalable", () => {
  const m = JSON.parse(read("manifest.webmanifest"));
  assert.equal(m.start_url, "conducir.html");
  assert.equal(m.display, "standalone");
  for (const size of ["192x192", "512x512"]) assert.ok(m.icons.some((i: { sizes: string }) => i.sizes === size), size);
  for (const i of m.icons) assert.ok(existsSync(new URL(i.src, dir)), i.src);
});

test("el service worker precarga ficheros que existen y el paquete los copia", () => {
  const files = JSON.parse(/const FILES = (\[[^\]]+\])/.exec(read("sw.js"))![1]) as string[];
  // engine.js y data/ se generan al empaquetar.
  for (const f of files.filter((f) => f !== "./" && f !== "engine.js" && !f.startsWith("data/"))) assert.ok(existsSync(new URL(f, dir)), f);
  const pkg = readFileSync(new URL("../scripts/speed-map/package-site.sh", import.meta.url), "utf8");
  for (const f of files.filter((f) => f.includes(".") && !f.startsWith("data/") && f !== "engine.js")) assert.ok(pkg.includes(f), `package-site.sh copia ${f}`);
});

test("la app avisa de que la consigna es orientativa", () => {
  const html = read("conducir.html");
  assert.match(html, /Orientativo/);
  assert.match(html, /no es una orden ni un control automático/);
});
