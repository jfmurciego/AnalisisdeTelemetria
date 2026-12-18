#!/usr/bin/env python3
"""
Extrae de Overture Maps (tema transportation, derivado de OpenStreetMap, ODbL) los segmentos
motorway/trunk de un bbox y los escribe con la forma de una respuesta Overpass (`out body geom`),
para alimentar `scripts/import-road-profile.ts --osm`.

Alternativa a Overpass cuando ese servicio no es accesible. Lee solo los row groups cuyo bbox
intersecta el área (estadísticas Parquet) desde el bucket público de AWS.

  pip install pyarrow shapely
  python3 scripts/overture/extract_roads.py --release 2026-12-16.0 \
      --bbox -9.5,35.9,3.4,43.9 --out data/exports/overture/es-motorways.overpass.json
  # Carreteras nacionales (N-) de cualquier clase principal:
  python3 scripts/overture/extract_roads.py --release 2026-12-16.0 --bbox=-9.5,35.9,3.4,43.9 \
      --classes motorway,trunk,primary,secondary --ref-pattern '^N-' --out data/exports/overture/es-national.overpass.json

Limitaciones frente a Overpass: Overture no publica los hitos kilométricos (`highway=milestone`),
de modo que el PK se calibra con `--pk-anchor` en el CLI de perfiles o queda como progresiva.
"""
import argparse
import json
import os
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor

import pyarrow.compute as pc
import pyarrow.fs as fs
import pyarrow.parquet as pq
from shapely import wkb
from shapely.ops import substring

BUCKET = "overturemaps-us-west-2"
COLUMNS = ["id", "class", "routes", "road_flags", "speed_limits", "access_restrictions", "connectors", "geometry", "bbox"]


def filesystem():
    proxy = os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy")
    kwargs = {"anonymous": True, "region": "us-west-2"}
    if proxy:
        kwargs["proxy_options"] = proxy
    return fs.S3FileSystem(**kwargs)


def select_row_groups(s3, path, bbox):
    w, s, e, n = bbox
    md = pq.ParquetFile(path, filesystem=s3).metadata
    index = {md.schema.column(i).path: i for i in range(md.num_columns)}
    hits = []
    for rg in range(md.num_row_groups):
        r = md.row_group(rg)
        stat = lambda name: r.column(index[name]).statistics  # noqa: E731
        if stat("bbox.xmax").max >= w and stat("bbox.xmin").min <= e and stat("bbox.ymax").max >= s and stat("bbox.ymin").min <= n:
            hits.append(rg)
    return hits


def read_rows(s3, path, row_groups, classes, bbox):
    w, s, e, n = bbox
    table = pq.ParquetFile(path, filesystem=s3).read_row_groups(row_groups, columns=COLUMNS)
    mask = pc.is_in(table["class"], value_set=__import__("pyarrow").array(classes))
    table = table.filter(mask)
    b = table["bbox"]
    inside = pc.and_(
        pc.and_(pc.greater_equal(pc.struct_field(b, "xmax"), w), pc.less_equal(pc.struct_field(b, "xmin"), e)),
        pc.and_(pc.greater_equal(pc.struct_field(b, "ymax"), s), pc.less_equal(pc.struct_field(b, "ymin"), n)),
    )
    return table.filter(inside).to_pylist()


def covers(between, a, b):
    """¿El rango [a,b] del segmento está dentro de `between` (None = todo el segmento)?"""
    if not between:
        return True
    return between[0] <= a + 1e-9 and b <= between[1] + 1e-9


def oneway(restrictions):
    for item in restrictions or []:
        when = item.get("when") or {}
        if item.get("access_type") != "denied" or item.get("between"):
            continue
        if when.get("mode") or when.get("using") or when.get("recognized") or when.get("vehicle") or when.get("during"):
            continue
        if when.get("heading") == "backward":
            return "yes"
        if when.get("heading") == "forward":
            return "-1"
    return "no"


def to_ways(row, node_ids, next_id):
    geometry = wkb.loads(row["geometry"])
    breaks = {0.0, 1.0}
    for group in ("road_flags", "speed_limits", "routes"):
        for item in row.get(group) or []:
            for value in item.get("between") or []:
                breaks.add(min(1.0, max(0.0, value)))
    cuts = sorted(breaks)
    direction = oneway(row.get("access_restrictions"))
    connectors = {round(c["at"], 9): c["connector_id"] for c in row.get("connectors") or []}
    ways = []
    for a, b in zip(cuts, cuts[1:]):
        if b - a < 1e-9:
            continue
        part = substring(geometry, a, b, normalized=True)
        coords = list(part.coords)
        if len(coords) < 2:
            continue
        tags = {"highway": row["class"], "overture:id": row["id"], "overture:between": f"{a:.6f}-{b:.6f}"}
        refs = []
        for route in row.get("routes") or []:
            if route.get("ref") and covers(route.get("between"), a, b) and route["ref"] not in refs:
                refs.append(route["ref"])
        if refs:
            tags["ref"] = ";".join(refs)
        for flags in row.get("road_flags") or []:
            if covers(flags.get("between"), a, b):
                values = flags.get("values") or []
                if "is_bridge" in values:
                    tags["bridge"] = "yes"
                if "is_tunnel" in values:
                    tags["tunnel"] = "yes"
        for limit in row.get("speed_limits") or []:
            when = limit.get("when") or {}
            if (limit.get("max_speed") or {}).get("value") and covers(limit.get("between"), a, b) and not (when.get("mode") or when.get("vehicle") or when.get("during") or when.get("using")):
                if when.get("heading") in (None, "forward" if direction != "-1" else "backward"):
                    speed = limit["max_speed"]
                    tags["maxspeed"] = f"{speed['value']}" + (" mph" if speed.get("unit") == "mph" else "")
        tags["oneway"] = direction

        def node_for(at):
            key = connectors.get(round(at, 9)) or f"{row['id']}@{at:.9f}"
            if key not in node_ids:
                node_ids[key] = next_id[0]
                next_id[0] += 1
            return node_ids[key]

        ways.append({
            "type": "way",
            "id": next_id[0] + 10_000_000_000,
            "nodes": [node_for(a)] + [0] * (len(coords) - 2) + [node_for(b)],
            "geometry": [{"lat": round(y, 7), "lon": round(x, 7)} for x, y in coords],
            "tags": tags,
        })
        next_id[0] += 1
    return ways


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--release", required=True)
    parser.add_argument("--bbox", required=True, help="oeste,sur,este,norte")
    parser.add_argument("--classes", default="motorway,trunk")
    parser.add_argument("--out", required=True)
    parser.add_argument("--threads", type=int, default=8)
    parser.add_argument("--ref-pattern", help="regex: solo segmentos con alguna ruta cuyo ref case (p. ej. '^N-')")
    args = parser.parse_args()
    bbox = [float(v) for v in args.bbox.split(",")]
    classes = args.classes.split(",")
    ref_pattern = re.compile(args.ref_pattern) if args.ref_pattern else None
    s3 = filesystem()
    base = f"{BUCKET}/release/{args.release}/theme=transportation/type=segment/"
    files = [info.path for info in s3.get_file_info(fs.FileSelector(base)) if info.path.endswith(".parquet")]
    started = time.time()
    with ThreadPoolExecutor(args.threads) as pool:
        selections = list(pool.map(lambda path: (path, select_row_groups(s3, path, bbox)), files))
    jobs = [(path, [rg]) for path, rgs in selections for rg in rgs]
    print(f"{len(jobs)} row groups en {sum(1 for _, r in selections if r)} ficheros ({time.time() - started:.0f} s)", file=sys.stderr)
    rows = []
    with ThreadPoolExecutor(args.threads) as pool:
        for index, chunk in enumerate(pool.map(lambda job: read_rows(s3, job[0], job[1], classes, bbox), jobs)):
            if ref_pattern:
                chunk = [row for row in chunk if any(ref_pattern.search(route.get("ref") or "") for route in row.get("routes") or [])]
            rows.extend(chunk)
            if (index + 1) % 50 == 0:
                print(f"  {index + 1}/{len(jobs)} row groups, {len(rows)} segmentos ({time.time() - started:.0f} s)", file=sys.stderr)
    node_ids, next_id = {}, [1]
    elements = []
    for row in rows:
        elements.extend(to_ways(row, node_ids, next_id))
    # Los nodos intermedios no se comparten: se numeran para que `nodes` sea válido.
    for element in elements:
        for i in range(1, len(element["nodes"]) - 1):
            element["nodes"][i] = next_id[0]
            next_id[0] += 1
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, "w") as handle:
        json.dump({
            "version": 0.6,
            "generator": f"overture-maps {args.release} via scripts/overture/extract_roads.py",
            "osm3s": {"timestamp_osm_base": f"overture-{args.release}", "copyright": "© OpenStreetMap contributors (ODbL) via Overture Maps Foundation"},
            "elements": elements,
        }, handle)
    print(f"{len(rows)} segmentos → {len(elements)} vías → {args.out} ({time.time() - started:.0f} s)", file=sys.stderr)


if __name__ == "__main__":
    main()
