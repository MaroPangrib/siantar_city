# OSM City Simulation (Web Edition)

Simulasi kota berbasis web yang siap di-deploy ke **GitHub Pages** dengan dukungan konversi `gabungan.osm.pbf` ke GeoJSON *chunked* serta cuaca & jam kota *real-time* (Open-Meteo API).

## Daftar Berkas
- `index.html` — Layout utama & HUD simulasi
- `style.css` — Styling responsif & panel kontrol
- `app.js` — Renderer Canvas 2D, pan/zoom kamera, lalu lintas, ekonomi, & sinkronisasi Open-Meteo
- `.nojekyll` — Mencegah pemrosesan Jekyll di GitHub Pages
- `data/city_sample.geojson` — Contoh data GeoJSON ringan
- `scripts/osm_pbf_to_geojson.py` — Skrip Python untuk memecah `gabungan.osm.pbf` menjadi file `< 25 MB`
- `.github/workflows/deploy.yml` — Workflow otomatis GitHub Pages

## Konversi `gabungan.osm.pbf`
```bash
pip install osmium
python scripts/osm_pbf_to_geojson.py gabungan.osm.pbf --out-dir data --chunk-size 1500
```

## Deploy ke GitHub Pages
1. Push folder `osm-city-sim` ke branch `main` repositori publik GitHub.
2. Buka **Settings → Pages → Build and deployment → Source** pilih **GitHub Actions**.
3. Tunggu workflow selesai, lalu buka `https://<USERNAME>.github.io/<REPO>/`.
