#!/usr/bin/env python3
"""Konversi gabungan.osm.pbf -> GeoJSON ringan & chunked untuk GitHub Pages (< 25 MB/file)."""
import argparse
import json
import os
import sys

def main():
    parser = argparse.ArgumentParser(description="Convert OSM PBF to chunked GeoJSON.")
    parser.add_argument("input_pbf", help="Path ke gabungan.osm.pbf")
    parser.add_argument("--out-dir", default="data", help="Folder output GeoJSON")
    parser.add_argument("--chunk-size", type=int, default=1500, help="Jumlah fitur per file")
    args = parser.parse_args()

    try:
        import osmium
    except ImportError:
        print("Paket 'osmium' belum terpasang. Install dengan: pip install osmium", file=sys.stderr)
        sys.exit(1)

    os.makedirs(args.out_dir, exist_ok=True)
    features = []

    class Handler(osmium.SimpleHandler):
        def way(self, w):
            tags = w.tags
            highway = tags.get("highway")
            building = tags.get("building")
            if not highway and not building:
                return
            coords = []
            for n in w.nodes:
                if n.location.valid():
                    coords.append([round(n.location.lon, 6), round(n.location.lat, 6)])
            if len(coords) < 2:
                return
            if building and coords[0] == coords[-1] and len(coords) >= 4:
                geom = {"type": "Polygon", "coordinates": [coords]}
                props = {"building": building, "name": tags.get("name", "")}
                if tags.get("amenity"):
                    props["amenity"] = tags.get("amenity")
            else:
                geom = {"type": "LineString", "coordinates": coords}
                props = {"highway": highway or "unclassified", "name": tags.get("name", "")}
            features.append({"type": "Feature", "properties": props, "geometry": geom})

    handler = Handler()
    handler.apply_file(args.input_pbf, locations=True)

    total = len(features)
    idx = 0
    part = 1
    while idx < total:
        chunk = features[idx:idx + args.chunk_size]
        out_path = os.path.join(args.out_dir, f"city_chunk_{part:03d}.geojson")
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump({"type": "FeatureCollection", "features": chunk}, f, ensure_ascii=False)
        print(f"Wrote {out_path} ({len(chunk)} features)")
        idx += args.chunk_size
        part += 1

if __name__ == "__main__":
    main()
