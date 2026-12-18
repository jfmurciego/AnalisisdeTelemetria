#!/usr/bin/env python3
"""
Recorta el Copernicus DEM GLO-30 (ESA, bucket público `copernicus-dem-30m` en AWS) a teselas
pequeñas a lo largo de una carretera y las escribe como ESRI ASCII Grid en EPSG:4326, listas para
`scripts/import-road-profile.ts --dem-dir <dir> --dem-crs geographic`.

Alternativa al MDT05 del IGN cuando `api-coverages.idee.es` no es accesible. GLO-30 tiene 1"
(~30 m) y es un modelo de superficie (DSM); en autovías despejadas equivale al terreno, pero
puede incluir arbolado o edificios junto a la calzada. Licencia: © DLR e.V. 2010-2014 and ©
Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA.

  pip install rasterio
  python3 scripts/dem/copernicus_corridor.py --osm data/exports/overture/es.overpass.json \
      --ref A-6 --ref AP-6 --out-dir data/exports/dem/a6
"""
import argparse
import json
import math
import os
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import rasterio
from rasterio.windows import from_bounds

BASE = "/vsicurl/https://copernicus-dem-30m.s3.amazonaws.com"


def tile_url(lat, lon):
    ns = "N" if lat >= 0 else "S"
    ew = "E" if lon >= 0 else "W"
    name = f"Copernicus_DSM_COG_10_{ns}{abs(lat):02d}_00_{ew}{abs(lon):03d}_00_DEM"
    return f"{BASE}/{name}/{name}.tif"


def road_points(osm, refs):
    wanted = {r.upper().replace(" ", "") for r in refs}
    for element in osm["elements"]:
        if element.get("type") != "way":
            continue
        tags = element.get("tags") or {}
        if tags.get("highway", "").endswith("_link"):
            continue
        if not wanted & {r.strip().upper().replace(" ", "") for r in tags.get("ref", "").split(";")}:
            continue
        for point in element.get("geometry") or []:
            if point:
                yield point["lat"], point["lon"]


def boxes(points, size, margin):
    keys = set()
    for lat, lon in points:
        for dlat in (-margin, 0, margin):
            for dlon in (-margin, 0, margin):
                keys.add((math.floor((lon + dlon) / size), math.floor((lat + dlat) / size)))
    return sorted(keys)


def write_box(key, size, out_dir):
    x, y = key
    w, s, e, n = x * size, y * size, (x + 1) * size, (y + 1) * size
    path = os.path.join(out_dir, f"glo30_{y * size:+.3f}_{x * size:+.3f}.asc")
    if os.path.exists(path):
        return path, "cached"
    lat0, lon0 = math.floor(s + 1e-9), math.floor(w + 1e-9)
    try:
        with rasterio.open(tile_url(lat0, lon0)) as dataset:
            window = from_bounds(w, s, e, n, dataset.transform).round_offsets().round_lengths()
            data = dataset.read(1, window=window, boundless=True, fill_value=-9999)
            transform = dataset.window_transform(window)
    except rasterio.errors.RasterioIOError:
        return path, "missing"  # Mar u otra zona sin tesela: queda sin cobertura (ausente).
    rows, cols = data.shape
    cell = transform.a
    if abs(abs(transform.e) - cell) > 1e-12:
        raise SystemExit("Celda no cuadrada: GLO-30 sobre 50° no se admite en ASCII Grid.")
    xll, yll = transform.c, transform.f - rows * cell
    data = np.where(np.isfinite(data), data, -9999)
    with open(path + ".tmp", "w") as handle:
        handle.write(f"ncols {cols}\nnrows {rows}\nxllcorner {xll:.10f}\nyllcorner {yll:.10f}\ncellsize {cell:.12f}\nNODATA_value -9999\n")
        np.savetxt(handle, data, fmt="%.2f")
    os.replace(path + ".tmp", path)
    return path, "ok"


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--osm", required=True)
    parser.add_argument("--ref", action="append", required=True)
    parser.add_argument("--out-dir", required=True)
    parser.add_argument("--box-deg", type=float, default=0.05)
    parser.add_argument("--margin-deg", type=float, default=0.003)
    parser.add_argument("--threads", type=int, default=8)
    args = parser.parse_args()
    with open(args.osm) as handle:
        osm = json.load(handle)
    keys = boxes(road_points(osm, args.ref), args.box_deg, args.margin_deg)
    if not keys:
        raise SystemExit(f"No hay vías con ref {args.ref} en {args.osm}")
    os.makedirs(args.out_dir, exist_ok=True)
    print(f"{len(keys)} teselas de {args.box_deg}° para {'/'.join(args.ref)}", file=sys.stderr)
    status = {}
    with ThreadPoolExecutor(args.threads) as pool:
        for index, (_, state) in enumerate(pool.map(lambda key: write_box(key, args.box_deg, args.out_dir), keys)):
            status[state] = status.get(state, 0) + 1
            if (index + 1) % 50 == 0:
                print(f"  {index + 1}/{len(keys)}", file=sys.stderr)
    print(f"Hecho: {status} → {args.out_dir}", file=sys.stderr)


if __name__ == "__main__":
    main()
