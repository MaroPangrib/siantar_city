const CONFIG = {
  cityName: "Pematang Siantar",
  lat: 2.9701,
  lon: 99.0687,
  timezone: "Asia/Jakarta",
  tzLabel: "WIB",
  utcOffsetHours: 7,
  pollIntervalMs: 300000,
};

const canvas = document.getElementById("simCanvas");
const ctx = canvas.getContext("2d");

const cityNameEl = document.getElementById("cityName");
const cityClockEl = document.getElementById("cityClock");
const cityWeatherEl = document.getElementById("cityWeather");
const simStatsEl = document.getElementById("simStats");
const btnSim = document.getElementById("btnSim");
const btnReset = document.getElementById("btnReset");
const mapSourceEl = document.getElementById("mapSource");

cityNameEl.textContent = CONFIG.cityName;

let running = true;
let camera = { x: 0, y: 0, zoom: 1 };
let drag = { active: false, lastX: 0, lastY: 0 };

let weatherState = {
  temp: 28,
  code: 0,
  label: "Cerah",
  isNight: false,
  clockHours: getFallbackHours(),
};

function getFallbackHours() {
  const now = new Date();
  const utcHours = now.getUTCHours() + now.getUTCMinutes() / 60 + now.getUTCSeconds() / 3600;
  return (utcHours + CONFIG.utcOffsetHours) % 24;
}

function mapWmoCode(code) {
  if (code === 0) return "Cerah";
  if (code <= 3) return "Berawan";
  if (code === 45 || code === 48) return "Berkabut";
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return "Hujan";
  if (code >= 95) return "Badai Petir";
  return "Berawan";
}

function formatClock(hoursFloat) {
  const totalMin = Math.floor(((hoursFloat % 24) + 24) % 24 * 60 + 0.5) % 1440;
  const h = String(Math.floor(totalMin / 60)).padStart(2, "0");
  const m = String(totalMin % 60).padStart(2, "0");
  return `${h}:${m} ${CONFIG.tzLabel}`;
}

async function fetchWeather() {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${CONFIG.lat}&longitude=${CONFIG.lon}` +
    `&current=temperature_2m,weather_code,is_day&timezone=${encodeURIComponent(CONFIG.timezone)}`;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const cur = data.current || {};
    weatherState.temp = Number(cur.temperature_2m ?? weatherState.temp);
    weatherState.code = Number(cur.weather_code ?? weatherState.code);
    weatherState.label = mapWmoCode(weatherState.code);
    if (typeof cur.time === "string" && cur.time.includes("T")) {
      const [hh, mm] = cur.time.split("T")[1].split(":").map(Number);
      if (!Number.isNaN(hh) && !Number.isNaN(mm)) {
        weatherState.clockHours = hh + mm / 60;
      }
    }
    const isDay = Number(cur.is_day ?? 1);
    weatherState.isNight = isDay === 0 || weatherState.clockHours < 5.8 || weatherState.clockHours >= 18.2;
  } catch {
    weatherState.clockHours = getFallbackHours();
    weatherState.isNight = weatherState.clockHours < 5.8 || weatherState.clockHours >= 18.2;
  }
  updateWeatherHud();
}

function updateWeatherHud() {
  cityClockEl.textContent = formatClock(weatherState.clockHours);
  cityWeatherEl.textContent = `${weatherState.label} • ${weatherState.temp.toFixed(1)}°C`;
}

// Data sample kota ringan (fallback jika GeoJSON belum di-bake)
let cityData = {
  roads: [
    [[-360, 0], [360, 0]],
    [[0, -260], [0, 260]],
    [[-360, -130], [360, -130]],
    [[-360, 130], [360, 130]],
    [[-180, -260], [-180, 260]],
    [[180, -260], [180, 260]],
  ],
  buildings: [
    { x: -140, y: -100, w: 90, h: 65, zone: "commercial" },
    { x: 40, y: -100, w: 100, h: 70, zone: "residential" },
    { x: -140, y: 35, w: 95, h: 65, zone: "residential" },
    { x: 40, y: 35, w: 110, h: 75, zone: "public" },
  ],
};

async function loadGeoJson() {
  try {
    const res = await fetch("./data/city_sample.geojson");
    if (!res.ok) return;
    const gj = await res.json();
    const features = gj.features || [];
    const lons = [];
    const lats = [];
    for (const f of features) {
      const coords = f.geometry?.coordinates;
      if (!coords) continue;
      if (f.geometry.type === "LineString") {
        coords.forEach(([lo, la]) => { lons.push(lo); lats.push(la); });
      } else if (f.geometry.type === "Polygon") {
        (coords[0] || []).forEach(([lo, la]) => { lons.push(lo); lats.push(la); });
      }
    }
    if (!lons.length) return;
    const minLon = Math.min(...lons), maxLon = Math.max(...lons);
    const minLat = Math.min(...lats), maxLat = Math.max(...lats);
    const scaleX = 700 / Math.max(maxLon - minLon, 1e-5);
    const scaleY = 500 / Math.max(maxLat - minLat, 1e-5);
    const scale = Math.min(scaleX, scaleY);
    const midLon = (minLon + maxLon) / 2;
    const midLat = (minLat + maxLat) / 2;

    const proj = ([lo, la]) => [(lo - midLon) * scale, -(la - midLat) * scale];
    const roads = [];
    const buildings = [];
    for (const f of features) {
      const g = f.geometry;
      if (!g) continue;
      if (g.type === "LineString" && f.properties?.highway) {
        roads.push(g.coordinates.map(proj));
      } else if (g.type === "Polygon" && f.properties?.building) {
        const ring = (g.coordinates[0] || []).map(proj);
        if (ring.length >= 3) {
          const xs = ring.map(p => p[0]), ys = ring.map(p => p[1]);
          buildings.push({
            x: Math.min(...xs),
            y: Math.min(...ys),
            w: Math.max(8, Math.max(...xs) - Math.min(...xs)),
            h: Math.max(8, Math.max(...ys) - Math.min(...ys)),
            zone: f.properties.amenity ? "public" : "residential",
          });
        }
      }
    }
    if (roads.length || buildings.length) {
      cityData = { roads, buildings };
    }
  } catch {
    // Tetap pakai sample lokal
  }
}

const vehicles = Array.from({ length: 14 }, (_, i) => ({
  axis: i % 2 === 0 ? "x" : "y",
  lane: [-130, 0, 130][i % 3],
  pos: -320 + i * 48,
  speed: (i % 2 === 0 ? 1 : -1) * (42 + (i % 4) * 12),
}));

let simState = { population: 1250, treasury: 500000000 };

function resize() {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener("resize", resize);
resize();

canvas.addEventListener("pointerdown", (e) => {
  drag = { active: true, lastX: e.clientX, lastY: e.clientY };
});
window.addEventListener("pointerup", () => { drag.active = false; });
window.addEventListener("pointermove", (e) => {
  if (!drag.active) return;
  camera.x += e.clientX - drag.lastX;
  camera.y += e.clientY - drag.lastY;
  drag.lastX = e.clientX;
  drag.lastY = e.clientY;
});
canvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  const factor = e.deltaY < 0 ? 1.1 : 0.9;
  camera.zoom = Math.max(0.35, Math.min(3.5, camera.zoom * factor));
}, { passive: false });

btnSim.addEventListener("click", () => {
  running = !running;
  btnSim.textContent = running ? "Pause Simulasi" : "Lanjutkan";
});
btnReset.addEventListener("click", () => {
  camera = { x: 0, y: 0, zoom: 1 };
});
mapSourceEl.addEventListener("change", async () => {
  if (mapSourceEl.value === "geojson") await loadGeoJson();
});

function draw() {
  const w = window.innerWidth;
  const h = window.innerHeight;

  ctx.fillStyle = weatherState.isNight ? "#0b101d" : "#1a2738";
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.translate(w / 2 + camera.x, h / 2 + camera.y);
  ctx.scale(camera.zoom, camera.zoom);

  // Jalan
  ctx.strokeStyle = weatherState.isNight ? "#334155" : "#4b5563";
  ctx.lineWidth = 10;
  ctx.lineCap = "round";
  for (const line of cityData.roads) {
    if (line.length < 2) continue;
    ctx.beginPath();
    ctx.moveTo(line[0][0], line[0][1]);
    for (let i = 1; i < line.length; i++) ctx.lineTo(line[i][0], line[i][1]);
    ctx.stroke();
  }

  // Bangunan
  for (const b of cityData.buildings) {
    ctx.fillStyle =
      b.zone === "commercial" ? "#3b82f6" :
      b.zone === "public" ? "#10b981" : "#64748b";
    ctx.fillRect(b.x, b.y, b.w, b.h);
    if (weatherState.isNight) {
      ctx.fillStyle = "rgba(253, 224, 71, 0.55)";
      ctx.fillRect(b.x + 6, b.y + 6, Math.max(4, b.w - 12), 4);
    }
  }

  // Kendaraan
  ctx.fillStyle = weatherState.isNight ? "#fde047" : "#f8fafc";
  for (const v of vehicles) {
    if (v.axis === "x") ctx.fillRect(v.pos - 6, v.lane - 2.5, 12, 5);
    else ctx.fillRect(v.lane - 2.5, v.pos - 6, 5, 12);
  }

  ctx.restore();

  // Efek hujan ringan saat WMO kode hujan/badai
  const isRaining = (weatherState.code >= 51 && weatherState.code <= 67) ||
    (weatherState.code >= 80 && weatherState.code <= 82) || weatherState.code >= 95;
  if (isRaining) {
    ctx.strokeStyle = "rgba(186, 230, 253, 0.45)";
    ctx.lineWidth = 1;
    for (let i = 0; i < 90; i++) {
      const rx = (i * 97 + performance.now() * 0.25) % w;
      const ry = (i * 53 + performance.now() * 0.9) % h;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 4, ry + 14);
      ctx.stroke();
    }
  }
}

let lastTime = performance.now();
let econAcc = 0;
function loop(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (running) {
    weatherState.clockHours = (weatherState.clockHours + dt / 3600) % 24;
    updateWeatherHud();

    for (const v of vehicles) {
      v.pos += v.speed * dt;
      if (v.pos > 360) v.pos = -360;
      if (v.pos < -360) v.pos = 360;
    }

    econAcc += dt;
    if (econAcc >= 3) {
      econAcc = 0;
      simState.population += Math.floor(Math.random() * 4);
      simState.treasury += cityData.buildings.length * 125000;
    }
  }

  simStatsEl.textContent =
    `Kendaraan: ${vehicles.length} | Populasi: ${simState.population} | Kas: Rp ${simState.treasury.toLocaleString("id-ID")}`;

  draw();
  requestAnimationFrame(loop);
}

fetchWeather();
setInterval(fetchWeather, CONFIG.pollIntervalMs);
requestAnimationFrame(loop);
