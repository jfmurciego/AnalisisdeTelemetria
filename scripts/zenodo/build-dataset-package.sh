#!/usr/bin/env bash
# Construye el ZIP del conjunto de datos para Zenodo.
#
# Uso:
#   scripts/zenodo/build-dataset-package.sh <dir-perfiles> <dir-salida> [<dir-mapa>]
#
# <dir-perfiles>  carpeta con *.profile.csv|json, *.optimizer.csv, catalog-summary.json, RESUMEN.md
#                 y, opcionalmente, la subcarpeta copernicus-glo30/
# <dir-salida>    carpeta donde se escribe perfiles-autovias-es-v<version>.zip
# <dir-mapa>      opcional: carpeta del mapa (index.html, engine.js y data/)
#
# Variables: DATASET_VERSION (por defecto, la del fichero docs/zenodo/dataset.zenodo.json).
#
# Solo copia extensiones y nombres conocidos. Se detiene si encuentra cualquier fichero que parezca
# telemetría real o una traza GPS (mismos patrones que .gitignore).
set -euo pipefail

if [[ $# -lt 2 ]]; then
  sed -n '2,15p' "$0"
  exit 2
fi

repo_root="$(cd "$(dirname "$0")/../.." && pwd)"
profiles_dir="$(cd "$1" && pwd)"
mkdir -p "$2"
out_dir="$(cd "$2" && pwd)"
map_dir="${3:-}"

version="${DATASET_VERSION:-$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["metadata"]["version"])' "$repo_root/docs/zenodo/dataset.zenodo.json")}"
name="perfiles-autovias-es-v${version}"
stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT
pkg="$stage/$name"
mkdir -p "$pkg/perfiles"

private_patterns='(CarScanner|exported_records|\.gpx$|\.kml$|\.fit$|\.nmea$|telemetr|^20[0-9][0-9]-[0-9][0-9]-[0-9][0-9].*\.csv$)'

check_private() {
  local hits
  hits="$(find "$1" -type f -printf '%P\n' | grep -Ei "$private_patterns" || true)"
  if [[ -n "$hits" ]]; then
    echo "ERROR: posibles datos privados en $1:" >&2
    echo "$hits" >&2
    exit 1
  fi
}

check_private "$profiles_dir"
[[ -n "$map_dir" ]] && check_private "$map_dir"

# Perfiles: solo los tipos de fichero esperados.
copy_profiles() {
  local src="$1" dst="$2"
  mkdir -p "$dst"
  find "$src" -maxdepth 1 -type f \( -name '*.profile.csv' -o -name '*.profile.json' \
    -o -name '*.optimizer.csv' -o -name 'catalog-summary.json' -o -name 'RESUMEN.md' \) \
    -exec cp {} "$dst/" \;
}
copy_profiles "$profiles_dir" "$pkg/perfiles"
if [[ -d "$profiles_dir/copernicus-glo30" ]]; then
  copy_profiles "$profiles_dir/copernicus-glo30" "$pkg/perfiles/copernicus-glo30"
fi

count="$(find "$pkg/perfiles" -maxdepth 1 -name '*.profile.csv' | wc -l)"
if [[ "$count" -eq 0 ]]; then
  echo "ERROR: no hay *.profile.csv en $profiles_dir" >&2
  exit 1
fi

# Mapa opcional: HTML, JS y JSON.
if [[ -n "$map_dir" ]]; then
  mkdir -p "$pkg/mapa"
  (cd "$map_dir" && find . -type f \( -name '*.html' -o -name '*.js' -o -name '*.json' -o -name '*.css' -o -name 'README.md' \) \
    -exec cp --parents {} "$pkg/mapa/" \;)
fi

cp "$repo_root/docs/zenodo/LEEME-DATASET.md" "$pkg/LEEME.md"
cp "$repo_root/docs/zenodo/LICENCIA-DATOS.md" "$pkg/LICENCIA-DATOS.md"

(cd "$pkg" && find . -type f ! -name SHA256SUMS -printf '%P\n' | LC_ALL=C sort | xargs -d '\n' sha256sum > SHA256SUMS)

rm -f "$out_dir/$name.zip"
(cd "$stage" && zip -qr -X "$out_dir/$name.zip" "$name")
(cd "$out_dir" && sha256sum "$name.zip" > "$name.zip.sha256")

echo "Paquete: $out_dir/$name.zip"
echo "Perfiles: $count ficheros profile.csv"
du -h "$out_dir/$name.zip" | cut -f1 | sed 's/^/Tamaño: /'
