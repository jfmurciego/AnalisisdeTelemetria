#!/usr/bin/env bash
# Monta el sitio estático del mapa en <salida>: index.html + engine.js (generado desde lib/) + data/.
# Uso: scripts/speed-map/package-site.sh <dir-datos> <salida>
#   <dir-datos> debe contener las capas de build-speed-map.ts (*-increasing.json, *-decreasing.json,
#   index.json) más basemap.json y provincias.json.
set -euo pipefail
data="${1:?dir de datos}"; out="${2:?dir de salida}"
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
for f in index.json basemap.json provincias.json; do [[ -f "$data/$f" ]] || { echo "Falta $data/$f" >&2; exit 66; }; done
rm -rf "$out"; mkdir -p "$out/data"
node --experimental-strip-types "$root/scripts/build-speed-map-engine.ts" "$out" >/dev/null
cp "$root/tools/speed-map/index.html" "$out/"
cp "$data"/*.json "$out/data/"
touch "$out/.nojekyll"
echo "Sitio en $out ($(du -sh "$out" | cut -f1), $(ls "$out/data" | wc -l) ficheros de datos)"
