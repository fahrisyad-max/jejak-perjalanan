import { parseTimelineJson, prepareTrack, prepareVisits, generateDemoData, haversineKm } from './parser.js';
import { extractVisitedCities } from './cities.js';

const BASEMAPS = {
  'openfreemap-dark': 'https://tiles.openfreemap.org/styles/dark',
  'openfreemap-fiord': 'https://tiles.openfreemap.org/styles/fiord',
  'esri-dark': {
    version: 8,
    sources: {
      'esri-base': {
        type: 'raster',
        tiles: [
          'https://services.arcgisonline.com/arcgis/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
        ],
        tileSize: 256,
        attribution: '© Esri',
      },
      'esri-labels': {
        type: 'raster',
        tiles: [
          'https://services.arcgisonline.com/arcgis/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
        ],
        tileSize: 256,
      },
    },
    layers: [
      { id: 'basemap-base', type: 'raster', source: 'esri-base' },
      { id: 'basemap-labels', type: 'raster', source: 'esri-labels', paint: { 'raster-opacity': 0.85 } },
    ],
  },
  satellite: {
    version: 8,
    sources: {
      esri: {
        type: 'raster',
        tiles: [
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        ],
        tileSize: 256,
        attribution: '© Esri',
      },
      'esri-places': {
        type: 'raster',
        tiles: [
          'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
        ],
        tileSize: 256,
      },
    },
    layers: [
      {
        id: 'basemap',
        type: 'raster',
        source: 'esri',
        paint: {
          'raster-brightness-max': 0.58,
          'raster-saturation': -0.2,
          'raster-fade-duration': 350,
        },
      },
      {
        id: 'basemap-labels',
        type: 'raster',
        source: 'esri-places',
        paint: {
          'raster-opacity': 0.9,
          'raster-fade-duration': 350,
        },
      },
    ],
  },
};

const MONTHS_ID = ['JAN', 'FEB', 'MAR', 'APR', 'MEI', 'JUN', 'JUL', 'AGU', 'SEP', 'OKT', 'NOV', 'DES'];

const state = {
  rawPoints: [],
  rawVisits: [],
  formatName: '',
  track: [],
  visits: [],
  visitedCities: [],
  allCoords: [],
  cumWeights: [],
  cumMercator: [],
  totalMercator: 1,
  isLightTheme: false,
  totalKm: 0,
  totalDays: 0,
  progress: 0, // 0..1 (0..0.82 = journey, 0.82..1.0 = outro zoom-out)
  isPlaying: false,
  lastFrameTime: 0,
  durationSec: 25,
  trailColor: '#38bdf8',
  trailGlow: '#0ea5e9',
  cameraMode: 'follow',
  showVisits: true,
  cleanMap: true,
  showHud: true,
  hideHome: false,
  title: 'JEJAK PERJALANAN 2026',
  currentCam: { lng: 107.8, lat: -6.97, zoom: 8.5, pitch: 38 },
  outroStartCam: null,
  overviewCam: null,
  recorder: null,
  isRecording: false,
  cancelRender: false,
  recordCanvas: null,
  recordCtx: null,
  recordedChunks: [],
};

const TRAVEL_END = 0.82; // 82% perjalanan, 18% terakhir zoom-out finale + hold

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeInOutSine(t) {
  return -(Math.cos(Math.PI * t) - 1) / 2;
}

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

// DOM elements
const el = {
  labelCanvas: document.getElementById('labelCanvas'),
  hudOverlay: document.getElementById('hudOverlay'),
  hudTitle: document.getElementById('hudTitle'),
  hudDate: document.getElementById('hudDate'),
  hudCoords: document.getElementById('hudCoords'),
  hudKm: document.getElementById('hudKm'),
  hudDays: document.getElementById('hudDays'),
  hudProgress: document.getElementById('hudProgress'),
  recBadge: document.getElementById('recBadge'),
  btnPlay: document.getElementById('btnPlay'),
  btnRestart: document.getElementById('btnRestart'),
  scrubber: document.getElementById('scrubber'),
  timeLabel: document.getElementById('timeLabel'),
  dropzone: document.getElementById('dropzone'),
  fileInput: document.getElementById('fileInput'),
  fileStatus: document.getElementById('fileStatus'),
  datePresets: document.getElementById('datePresets'),
  dateFrom: document.getElementById('dateFrom'),
  dateTo: document.getElementById('dateTo'),
  titleInput: document.getElementById('titleInput'),
  colorSwatches: document.getElementById('colorSwatches'),
  basemapSelect: document.getElementById('basemapSelect'),
  cartoKeyField: document.getElementById('cartoKeyField'),
  cartoKeyInput: document.getElementById('cartoKeyInput'),
  cameraMode: document.getElementById('cameraMode'),
  durationSelect: document.getElementById('durationSelect'),
  toggleVisits: document.getElementById('toggleVisits'),
  toggleCleanMap: document.getElementById('toggleCleanMap'),
  toggleHud: document.getElementById('toggleHud'),
  togglePrivacy: document.getElementById('togglePrivacy'),
  btnRecord: document.getElementById('btnRecord'),
  renderStatus: document.getElementById('renderStatus'),
  btnDemo: document.getElementById('btnDemo'),
};

const DEFAULT_CARTO_KEY = '';

const CARTO_STYLES = {
  'carto-dark': 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
  'carto-dark-nolabels': 'https://basemaps.cartocdn.com/gl/dark-matter-nolabels-gl-style/style.json',
  'carto-light': 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json',
  'carto-light-nolabels': 'https://basemaps.cartocdn.com/gl/positron-nolabels-gl-style/style.json',
  'carto-voyager': 'https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json',
};

// Initialize MapLibre with Satelit Gelap + Label Kota as default
const map = new maplibregl.Map({
  container: 'map',
  style: BASEMAPS.satellite,
  center: [107.8, -6.97],
  zoom: 6.2,
  pitch: 34,
  bearing: 0,
  fadeDuration: 300,
  maxTileCacheSize: 500,
  preserveDrawingBuffer: true,
  antialias: true,
  transformRequest: (url) => {
    if (url.includes('cartocdn.com') && !url.includes('key=')) {
      const key = (el.cartoKeyInput?.value || DEFAULT_CARTO_KEY).trim();
      if (key) {
        const sep = url.includes('?') ? '&' : '?';
        return { url: `${url}${sep}key=${encodeURIComponent(key)}` };
      }
    }
    return { url };
  },
});

function applyCleanMapFilter() {
  const style = map.getStyle();
  if (!style || !Array.isArray(style.layers)) return;

  const hideRivers = /waterway|river|stream|canal|water_name|watername/i;
  const hideClutter = /village|hamlet|suburb|neighbourhood|neighborhood|quarter|isolated|poi|housenumber|mountain|peak|aerodrome|park_label|landuse|building/i;
  const hideMinorRoadLabels = /roadname_minor|road_label_minor|path|service|rail/i;

  for (const layer of style.layers) {
    // Never touch our own trail/beacon layers
    if (
      layer.id.startsWith('history-') ||
      layer.id.startsWith('comet-') ||
      layer.id.startsWith('visited-') ||
      layer.id.startsWith('beacon-')
    ) {
      continue;
    }

    const srcLayer = layer['source-layer'] || '';
    const isRiver = srcLayer === 'waterway' || srcLayer === 'water_name' || hideRivers.test(layer.id);
    const isClutter =
      srcLayer === 'poi' ||
      srcLayer === 'housenumber' ||
      srcLayer === 'mountain_peak' ||
      (srcLayer === 'place' && hideClutter.test(layer.id)) ||
      (layer.type === 'symbol' && hideClutter.test(layer.id)) ||
      (srcLayer === 'transportation_name' && hideMinorRoadLabels.test(layer.id));

    if (isRiver || isClutter) {
      try {
        map.setLayoutProperty(layer.id, 'visibility', state.cleanMap ? 'none' : 'visible');
      } catch {
        // ignore immutable layers
      }
    }
  }
}

function lngLatToMercator(lng, lat) {
  const x = (lng + 180) / 360;
  const sinLat = Math.sin((lat * Math.PI) / 180);
  const y = 0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI);
  return [x, y];
}

function buildLineGradient(color, frac) {
  if (!Number.isFinite(frac)) frac = 1;
  if (frac <= 0.0003) {
    return ['interpolate', ['linear'], ['line-progress'], 0, 'rgba(0,0,0,0)', 1, 'rgba(0,0,0,0)'];
  }
  if (frac >= 0.9994) {
    return ['interpolate', ['linear'], ['line-progress'], 0, color, 1, color];
  }
  return [
    'interpolate',
    ['linear'],
    ['line-progress'],
    0,
    color,
    frac,
    color,
    Math.min(1, frac + 0.0003),
    'rgba(0,0,0,0)',
    1,
    'rgba(0,0,0,0)',
  ];
}

function uploadStaticHistoryTrack() {
  const src = map.getSource('trail-history');
  if (src) {
    src.setData({
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: state.allCoords.length >= 2 ? state.allCoords : [],
      },
    });
  }
}

function setupMapLayers() {
  if (map.getSource('trail-history')) return;

  map.addSource('trail-history', {
    type: 'geojson',
    lineMetrics: true,
    tolerance: 0.55,
    buffer: 256,
    data: {
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: state.allCoords.length >= 2 ? state.allCoords : [],
      },
    },
  });
  map.addSource('trail-comet', {
    type: 'geojson',
    tolerance: 0.25,
    buffer: 256,
    data: { type: 'Feature', geometry: { type: 'LineString', coordinates: [] } },
  });
  map.addSource('active-point', {
    type: 'geojson',
    data: { type: 'Feature', geometry: { type: 'Point', coordinates: [107.8, -6.97] } },
  });

  // Clean zoom-adaptive outer glow (no spiky micro-vertex artifacts when zoomed out!)
  map.addLayer({
    id: 'history-glow',
    type: 'line',
    source: 'trail-history',
    layout: {
      'line-join': 'round',
      'line-cap': 'round',
      'line-round-limit': 1.05,
    },
    paint: {
      'line-gradient': buildLineGradient(state.trailGlow, 0),
      'line-width': ['interpolate', ['linear'], ['zoom'], 5, 5.5, 9, 9.5, 12, 12],
      'line-blur': ['interpolate', ['linear'], ['zoom'], 5, 2, 10, 4.5],
      'line-opacity': state.isLightTheme ? 0.26 : 0.24,
    },
  });

  // Crisp zoom-adaptive core line (razor-sharp from full-island overview to city streets)
  map.addLayer({
    id: 'history-core',
    type: 'line',
    source: 'trail-history',
    layout: {
      'line-join': 'round',
      'line-cap': 'round',
      'line-round-limit': 1.05,
    },
    paint: {
      'line-gradient': buildLineGradient(state.isLightTheme ? state.trailGlow : state.trailColor, 0),
      'line-width': ['interpolate', ['linear'], ['zoom'], 5, 2.0, 9, 3.0, 12, 3.6],
      'line-opacity': state.isLightTheme ? 0.78 : 0.62,
    },
  });

  // Bold bright comet tail (only recent movement)
  map.addLayer({
    id: 'comet-glow',
    type: 'line',
    source: 'trail-comet',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: {
      'line-color': state.trailGlow,
      'line-width': 16,
      'line-blur': 9,
      'line-opacity': 0.65,
    },
  });

  map.addLayer({
    id: 'comet-core',
    type: 'line',
    source: 'trail-comet',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: {
      'line-color': state.isLightTheme ? state.trailGlow : '#ffffff',
      'line-width': 3.8,
      'line-opacity': 0.98,
    },
  });

  // Pulsing active beacon
  map.addLayer({
    id: 'beacon-halo',
    type: 'circle',
    source: 'active-point',
    paint: {
      'circle-radius': 20,
      'circle-color': state.trailColor,
      'circle-opacity': 0.34,
      'circle-blur': 0.7,
    },
  });

  map.addLayer({
    id: 'beacon-core',
    type: 'circle',
    source: 'active-point',
    paint: {
      'circle-radius': 6.5,
      'circle-color': '#ffffff',
      'circle-stroke-width': 2.8,
      'circle-stroke-color': state.isLightTheme ? state.trailGlow : state.trailColor,
    },
  });
}

function updateLayerColors() {
  document.documentElement.style.setProperty('--accent', state.trailColor);
  if (!map.getLayer('comet-glow')) return;
  map.setPaintProperty('comet-glow', 'line-color', state.trailGlow);
  map.setPaintProperty('comet-core', 'line-color', state.isLightTheme ? state.trailGlow : '#ffffff');
  map.setPaintProperty('beacon-halo', 'circle-color', state.trailColor);
  map.setPaintProperty(
    'beacon-core',
    'circle-stroke-color',
    state.isLightTheme ? state.trailGlow : state.trailColor
  );
  renderAtProgress(state.progress, true, 1 / 60);
}

function formatDateID(ts) {
  const d = new Date(ts);
  const day = String(d.getDate()).padStart(2, '0');
  const mon = MONTHS_ID[d.getMonth()];
  return `${day} ${mon} ${d.getFullYear()}`;
}

function toInputDate(ts) {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function loadParsedDataset(parsed, autoPlay = true) {
  state.rawPoints = parsed.points;
  state.rawVisits = parsed.visits || [];
  state.formatName = parsed.formatName;

  const minTs = parsed.points[0].ts;
  const maxTs = parsed.points[parsed.points.length - 1].ts;
  el.dateFrom.value = toInputDate(minTs);
  el.dateTo.value = toInputDate(maxTs);

  // Set default title year from data
  const maxYear = new Date(maxTs).getFullYear();
  if (el.titleInput.value.startsWith('JEJAK PERJALANAN')) {
    el.titleInput.value = `JEJAK PERJALANAN ${maxYear}`;
    state.title = el.titleInput.value;
    el.hudTitle.textContent = state.title;
  }

  applyFiltersAndReset(autoPlay);
}

function applyFiltersAndReset(autoPlay = false) {
  const startMs = el.dateFrom.value ? Date.parse(el.dateFrom.value + 'T00:00:00') : null;
  const endMs = el.dateTo.value ? Date.parse(el.dateTo.value + 'T23:59:59') : null;

  const prepared = prepareTrack(state.rawPoints, {
    startMs,
    endMs,
    hideHome: state.hideHome,
    maxPoints: 9000,
  });

  state.track = prepared.points;
  state.visits = prepareVisits(state.rawVisits, {
    startMs,
    endMs,
    hideHome: state.hideHome,
    homeCluster: prepared.homeCluster,
  });
  state.visitedCities = extractVisitedCities(state.visits, state.track);
  state.allCoords = state.track.map((p) => [p.lng, p.lat]);
  state.totalKm = prepared.totalKm;
  state.totalDays = prepared.days;

  if (state.track.length < 2) {
    el.fileStatus.className = 'file-status error';
    el.fileStatus.textContent = 'Rentang tanggal ini kurang dari 2 titik. Coba perluas tanggal.';
    return;
  }

  // Build distance-weighted pacing & exact Web Mercator cumulative length for GPU line-gradient
  const weights = [0];
  const mercs = [0];
  let totalW = 0;
  let totalM = 0;
  let prevM = lngLatToMercator(state.track[0].lng, state.track[0].lat);
  for (let i = 1; i < state.track.length; i++) {
    const d = haversineKm(
      state.track[i - 1].lat,
      state.track[i - 1].lng,
      state.track[i].lat,
      state.track[i].lng
    );
    const legDist = state.track[i].legDistKm || d;
    const legT = state.track[i].legT ?? 0.5;
    // Extra slow-down & gentle ease-in/deceleration at the start & end of >100km out-of-town legs
    let longTripMultiplier = 1;
    if (legDist >= 100) {
      // Smooth bell-shaped deceleration: slowest at departure (legT ~ 0) and arrival (legT ~ 1)
      const edgeSlow = 1 + 1.8 * Math.pow(Math.cos(legT * Math.PI), 2);
      longTripMultiplier = 2.1 * edgeSlow;
    } else if (legDist >= 40) {
      longTripMultiplier = 1.45;
    }
    const segW = (0.22 + Math.pow(d, 0.62) * 1.15) * longTripMultiplier;
    totalW += segW;
    weights.push(totalW);

    const curM = lngLatToMercator(state.track[i].lng, state.track[i].lat);
    totalM += Math.hypot(curM[0] - prevM[0], curM[1] - prevM[1]);
    mercs.push(totalM);
    prevM = curM;
  }
  state.cumWeights = weights.map((w) => w / (totalW || 1));
  state.cumMercator = mercs;
  state.totalMercator = totalM || 1;

  // Map each visited city's arrival timestamp to its normalized travelProgress for smooth fade-in
  for (const city of state.visitedCities) {
    let idx = 0;
    while (idx < state.track.length - 1 && state.track[idx].ts < city.ts) idx++;
    city.appearProgress = state.cumWeights[idx] ?? 0;
  }

  // Upload static full-route GeoJSON ONCE (zero re-tiling during animation!)
  uploadStaticHistoryTrack();

  // Precompute overview camera for the outro zoom-out finale
  const bounds = new maplibregl.LngLatBounds();
  for (const p of state.track) bounds.extend([p.lng, p.lat]);
  const fitted = map.cameraForBounds(bounds, {
    padding: { top: 145, bottom: 235, left: 46, right: 46 },
  });
  state.overviewCam = fitted
    ? {
        lng: fitted.center.lng,
        lat: fitted.center.lat,
        zoom: Math.min(fitted.zoom, 13),
        pitch: 6,
      }
    : { lng: state.track[0].lng, lat: state.track[0].lat, zoom: 7, pitch: 6 };

  el.fileStatus.className = 'file-status';
  el.fileStatus.textContent = `${state.formatName} • ${state.visitedCities.length} kota dikunjungi • ${Math.round(state.totalKm).toLocaleString('id-ID')} km (${state.totalDays} hari)`;

  state.progress = 0;
  state.outroStartCam = null;
  const first = state.track[0];
  state.currentCam = {
    lng: first.lng,
    lat: first.lat,
    zoom: 9.5,
    pitch: state.cameraMode === 'follow' ? 38 : 0,
  };

  fitOverviewOrStart();
  renderAtProgress(0, true, 1 / 60);

  if (autoPlay) {
    setPlaying(true);
  }
}

function fitOverviewOrStart() {
  if (state.track.length < 2) return;
  if (state.cameraMode === 'overview') {
    const bounds = new maplibregl.LngLatBounds();
    for (const p of state.track) bounds.extend([p.lng, p.lat]);
    map.fitBounds(bounds, { padding: { top: 130, bottom: 180, left: 45, right: 45 }, pitch: 0, duration: 600 });
  } else {
    const p = state.track[0];
    map.jumpTo({
      center: [p.lng, p.lat],
      zoom: 8.5,
      pitch: state.cameraMode === 'follow' ? 40 : 0,
    });
  }
}

function getInterpolatedState(travelProgress) {
  const n = state.track.length;
  if (n < 2) return null;

  const u = Math.min(Math.max(travelProgress, 0), 1);

  // Binary search in cumWeights for smooth distance-weighted pacing
  let lo = 0;
  let hi = n - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (state.cumWeights[mid] <= u) lo = mid;
    else hi = mid;
  }

  const idx = lo;
  const nextIdx = Math.min(idx + 1, n - 1);
  const w0 = state.cumWeights[idx];
  const w1 = state.cumWeights[nextIdx];
  const rawT = w1 > w0 ? (u - w0) / (w1 - w0) : 0;

  const p0 = state.track[idx];
  const p1 = state.track[nextIdx];
  const stepDist = haversineKm(p0.lat, p0.lng, p1.lat, p1.lng);

  // Apply gentle ease-in-out on longer segments so movement slows smoothly toward distant points
  const t =
    stepDist > 8
      ? easeInOutCubic(rawT)
      : stepDist > 1.5
      ? easeInOutSine(rawT)
      : rawT;

  let lat, lng;
  if (stepDist <= 12 && n >= 4) {
    const pm1 = state.track[Math.max(0, idx - 1)];
    const p2 = state.track[Math.min(n - 1, nextIdx + 1)];
    lat = catmullRom(pm1.lat, p0.lat, p1.lat, p2.lat, t);
    lng = catmullRom(pm1.lng, p0.lng, p1.lng, p2.lng, t);
  } else {
    lat = p0.lat + (p1.lat - p0.lat) * t;
    lng = p0.lng + (p1.lng - p0.lng) * t;
  }

  const ts = p0.ts + (p1.ts - p0.ts) * t;
  const cumKm = p0.cumKm + (p1.cumKm - p0.cumKm) * t;
  const m0 = state.cumMercator[idx] || 0;
  const m1 = state.cumMercator[nextIdx] || m0;
  const lineFrac = (m0 + (m1 - m0) * t) / state.totalMercator;

  return { idx, lat, lng, ts, cumKm, stepDist, segT: rawT, lineFrac };
}

function easeInOutQuint(t) {
  return t < 0.5 ? 16 * t * t * t * t * t : 1 - Math.pow(-2 * t + 2, 5) / 2;
}

function drawVisitedCityLabels(ctx, W, H, curTs, travelProgress) {
  if (!state.showVisits || state.visitedCities.length === 0) return;

  const mapRect = map.getCanvas().getBoundingClientRect();
  if (!mapRect.width || !mapRect.height) return;
  const scaleX = W / mapRect.width;
  const scaleY = H / mapRect.height;
  const fontPx = Math.round(12 * scaleX);
  const padX = Math.round(8 * scaleX);
  const padY = Math.round(4 * scaleY);
  const marginTop = H * 0.14;
  const marginBottom = H * 0.76;

  // Sort by visit count descending so major visited cities always win collision checks
  const visible = state.visitedCities
    .filter((c) => c.ts <= curTs)
    .sort((a, b) => b.count - a.count);

  const placedBoxes = [];
  ctx.save();
  ctx.font = `700 ${fontPx}px Inter, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (const city of visible) {
    const pt = map.project([city.lng, city.lat]);
    const x = pt.x * scaleX;
    const y = pt.y * scaleY;

    // Skip labels outside safe vertical/horizontal frame (avoid overlapping top/bottom HUD)
    if (x < 36 * scaleX || x > W - 36 * scaleX || y < marginTop || y > marginBottom) continue;

    // Smooth fade-in & gentle slide-up over 0.025 travelProgress (~0.5s)
    const fadeT = Math.min(Math.max((travelProgress - (city.appearProgress ?? 0)) / 0.025, 0), 1);
    const alpha = 1 - Math.pow(1 - fadeT, 3);
    if (alpha <= 0.02) continue;

    const label = city.name.toUpperCase();
    const textW = ctx.measureText(label).width;
    const boxW = textW + padX * 2;
    const boxH = fontPx + padY * 2;
    const liftY = (1 - alpha) * 8 * scaleY;
    const cy = y - 14 * scaleY + liftY;

    // Collision check with already-placed higher-priority city labels
    const box = {
      l: x - boxW / 2 - 4 * scaleX,
      r: x + boxW / 2 + 4 * scaleX,
      t: cy - boxH / 2 - 3 * scaleY,
      b: cy + boxH / 2 + 3 * scaleY,
    };
    let overlaps = false;
    for (const p of placedBoxes) {
      if (!(box.r < p.l || box.l > p.r || box.b < p.t || box.t > p.b)) {
        overlaps = true;
        break;
      }
    }
    if (overlaps) continue;
    placedBoxes.push(box);

    ctx.globalAlpha = alpha;

    // Subtle glass pill behind city name for crisp legibility on Satellite, Dark, and Light maps
    ctx.fillStyle = state.isLightTheme ? 'rgba(255, 255, 255, 0.86)' : 'rgba(8, 12, 22, 0.72)';
    ctx.strokeStyle = state.isLightTheme ? 'rgba(15, 23, 42, 0.16)' : state.trailColor;
    ctx.lineWidth = Math.max(1, 1 * scaleX);
    ctx.beginPath();
    ctx.roundRect(x - boxW / 2, cy - boxH / 2, boxW, boxH, 999);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = state.isLightTheme ? '#0f172a' : '#f8fafc';
    ctx.fillText(label, x, cy + 0.5 * scaleY);
  }

  ctx.restore();
}

function renderLiveCityLabels(curTs, travelProgress) {
  const c = el.labelCanvas;
  if (!c) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rect = c.getBoundingClientRect();
  const targetW = Math.round(rect.width * dpr);
  const targetH = Math.round(rect.height * dpr);
  if (c.width !== targetW || c.height !== targetH) {
    c.width = targetW;
    c.height = targetH;
  }
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);
  drawVisitedCityLabels(ctx, c.width, c.height, curTs, travelProgress);
}

function renderAtProgress(progress, instantCam = false, dtSec = 1 / 60) {
  const isOutro = progress > TRAVEL_END;
  const rawTravel = Math.min(Math.max(progress / TRAVEL_END, 0), 1);
  // Gently decelerate the final 6% of the journey into a soft arrival before outro zoom-out
  let travelProgress = rawTravel;
  if (rawTravel > 0.94) {
    const tail = Math.min(Math.max((rawTravel - 0.94) / 0.06, 0), 1);
    travelProgress = 0.94 + 0.06 * (1 - Math.pow(Math.max(0, 1 - tail), 2.2));
  }
  const outroT = isOutro ? Math.min(Math.max((progress - TRAVEL_END) / (1 - TRAVEL_END), 0), 1) : 0;

  const cur = getInterpolatedState(travelProgress);
  if (!cur || !map.getSource('trail-history')) return;

  const headCoord = [cur.lng, cur.lat];

  // Animate full 8,500+ point history purely on GPU via line-gradient (zero lag, never disappears!)
  const coreColor = state.isLightTheme ? state.trailGlow : state.trailColor;
  if (map.getLayer('basemap-labels')) {
    // When visited city names are enabled, keep static Esri labels subtle so visited cities stand out cleanly
    const baseOp = state.showVisits ? 0.0 : 0.9;
    const labelOp = isOutro ? baseOp * (1 - easeInOutSine(Math.min(outroT / 0.78, 1)) * 0.5) : baseOp;
    map.setPaintProperty('basemap-labels', 'raster-opacity', labelOp);
  }
  if (map.getLayer('history-core')) {
    map.setPaintProperty('history-core', 'line-gradient', buildLineGradient(coreColor, cur.lineFrac));
    map.setPaintProperty('history-glow', 'line-gradient', buildLineGradient(state.trailGlow, cur.lineFrac));

    const baseCoreOp = state.isLightTheme ? 0.72 : 0.56;
    const baseGlowOp = state.isLightTheme ? 0.34 : 0.28;
    const historyOpacity = isOutro ? baseCoreOp + easeInOutSine(Math.min(outroT / 0.7, 1)) * 0.26 : baseCoreOp;
    const glowOpacity = isOutro ? baseGlowOp + easeInOutSine(Math.min(outroT / 0.7, 1)) * 0.22 : baseGlowOp;
    map.setPaintProperty('history-core', 'line-opacity', historyOpacity);
    map.setPaintProperty('history-glow', 'line-opacity', glowOpacity);
  }

  // Lightweight 10-point comet tail + active beacon
  const cometStart = Math.max(0, cur.idx - 9);
  const cometCoords = state.allCoords.slice(cometStart, cur.idx + 1);
  cometCoords.push(headCoord);
  map.getSource('trail-comet').setData({
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: cometCoords },
  });
  map.getSource('active-point').setData({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: headCoord },
  });

  // Update HUD
  el.hudDate.textContent = formatDateID(cur.ts);
  el.hudCoords.textContent = `${cur.lat.toFixed(3)}, ${cur.lng.toFixed(3)}`;
  el.hudKm.textContent = `${Math.round(cur.cumKm).toLocaleString('id-ID')} KM`;

  const activeDays = Math.max(1, Math.round(state.totalDays * travelProgress));
  el.hudDays.textContent = `${activeDays} HARI`;
  el.hudProgress.style.width = `${(progress * 100).toFixed(1)}%`;

  el.scrubber.value = Math.round(progress * 1000);
  el.timeLabel.textContent = `${Math.round(progress * 100)}%`;

  // Smooth damped camera follow + look-ahead zoom + cinematic outro zoom-out
  if (state.cameraMode !== 'overview') {
    if (!isOutro) {
      state.outroStartCam = null;

      // Look-ahead span (next ~18 points) + leg distance so >100km trips decelerate & zoom out gracefully
      const curLegDist = state.track[cur.idx]?.legDistKm || cur.stepDist;
      let lookAheadKm = Math.max(cur.stepDist, curLegDist);
      const aheadEnd = Math.min(state.track.length - 1, cur.idx + 18);
      for (let k = cur.idx; k < aheadEnd; k++) {
        const d = haversineKm(
          state.track[k].lat,
          state.track[k].lng,
          state.track[k + 1].lat,
          state.track[k + 1].lng
        );
        const ld = state.track[k + 1]?.legDistKm || d;
        if (Math.max(d, ld) > lookAheadKm) lookAheadKm = Math.max(d, ld);
      }
      const spanKm = haversineKm(
        cur.lat,
        cur.lng,
        state.track[aheadEnd].lat,
        state.track[aheadEnd].lng
      );
      const effectiveKm = Math.max(lookAheadKm, spanKm * 0.7);

      let targetZoom =
        effectiveKm > 250
          ? 5.4
          : effectiveKm > 100
          ? 6.1
          : effectiveKm > 50
          ? 7.2
          : effectiveKm > 18
          ? 8.3
          : 9.5; // Comfortable steady city framing (not too zoomed-in)

      if (cur.stepDist > 15) {
        targetZoom -= Math.sin(cur.segT * Math.PI) * 0.65;
      }

      const targetPitch = state.cameraMode === 'follow' ? 34 : 0;

      // Camera Deadzone + Gentle Deceleration on >100km departures so camera never jolts
      const camGapKm = haversineKm(state.currentCam.lat, state.currentCam.lng, cur.lat, cur.lng);
      const deadzoneKm = Math.max(3.5, 4200 / Math.pow(2, state.currentCam.zoom));
      const isLongHaul = effectiveKm >= 100;

      let posSpeed = 0.35; // Ultra-calm breathing inside city deadzone
      if (camGapKm > deadzoneKm) {
        const excess = (camGapKm - deadzoneKm) / deadzoneKm;
        // Smoother, more cushioned acceleration/deceleration on >100km trips
        posSpeed = isLongHaul
          ? Math.min(11.0, 2.2 + excess * 4.2)
          : Math.min(15.0, 2.5 + excess * 5.5);
      }

      const zoomSpeed = isLongHaul ? 1.85 : effectiveKm > 20 ? 3.0 : 0.9;

      const posAlpha = instantCam ? 1 : 1 - Math.exp(-posSpeed * dtSec);
      const zoomAlpha = instantCam ? 1 : 1 - Math.exp(-zoomSpeed * dtSec);

      state.currentCam.lng += (cur.lng - state.currentCam.lng) * posAlpha;
      state.currentCam.lat += (cur.lat - state.currentCam.lat) * posAlpha;
      state.currentCam.zoom += (targetZoom - state.currentCam.zoom) * zoomAlpha;
      state.currentCam.pitch += (targetPitch - state.currentCam.pitch) * zoomAlpha;
    } else if (state.overviewCam) {
      // Capture exact camera right as outro begins (no dead pause/freeze!)
      if (!state.outroStartCam) {
        state.outroStartCam = { ...state.currentCam };
      }
      // Smooth immediate drone pull-back (outroT 0..0.78) with easeInOutSine, then gentle hold (0.78..1.0)
      const pullT = Math.min(outroT / 0.78, 1);
      const eased = easeInOutSine(pullT);
      const s = state.outroStartCam;
      const e = state.overviewCam;

      const z = s.zoom + (e.zoom - s.zoom) * eased;
      // Scale-compensated pan so sideways motion stays smooth while zooming out
      let panT = eased;
      if (Math.abs(e.zoom - s.zoom) > 0.25) {
        const sScale = Math.pow(2, -s.zoom);
        const eScale = Math.pow(2, -e.zoom);
        const curScale = Math.pow(2, -z);
        panT = (curScale - sScale) / (eScale - sScale);
      }

      state.currentCam.zoom = z;
      state.currentCam.lng = s.lng + (e.lng - s.lng) * panT;
      state.currentCam.lat = s.lat + (e.lat - s.lat) * panT;
      state.currentCam.pitch = s.pitch + (e.pitch - s.pitch) * eased;
    }

    map.jumpTo({
      center: [state.currentCam.lng, state.currentCam.lat],
      zoom: state.currentCam.zoom,
      pitch: state.currentCam.pitch,
    });
  }

  renderLiveCityLabels(cur.ts, travelProgress);

  return { cur, travelProgress };
}

function drawCompositeFrame(cur, progress, travelProgress = progress) {
  const canvas = state.recordCanvas;
  const ctx = state.recordCtx;
  const W = canvas.width;
  const H = canvas.height;

  // 1. Draw MapLibre WebGL canvas (aspect-fill)
  const mapCanvas = map.getCanvas();
  ctx.drawImage(mapCanvas, 0, 0, W, H);

  // 1b. Draw visited city name labels onto exported MP4 frame
  drawVisitedCityLabels(ctx, W, H, cur.ts, travelProgress);

  if (!state.showHud) return;

  // 2. Top & bottom cinematic gradient scrim
  const scrimRgb = state.isLightTheme ? '248, 250, 252' : '5, 7, 13';
  const mainText = state.isLightTheme ? '#0f172a' : '#ffffff';
  const subText = state.isLightTheme ? 'rgba(15, 23, 42, 0.65)' : 'rgba(255, 255, 255, 0.6)';

  const topGrad = ctx.createLinearGradient(0, 0, 0, H * 0.28);
  topGrad.addColorStop(0, `rgba(${scrimRgb}, 0.85)`);
  topGrad.addColorStop(1, `rgba(${scrimRgb}, 0)`);
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, W, H * 0.28);

  const botGrad = ctx.createLinearGradient(0, H * 0.68, 0, H);
  botGrad.addColorStop(0, `rgba(${scrimRgb}, 0)`);
  botGrad.addColorStop(1, `rgba(${scrimRgb}, 0.9)`);
  ctx.fillStyle = botGrad;
  ctx.fillRect(0, H * 0.68, W, H * 0.32);

  // 3. Top typography (scales cleanly for 1080x1920 Full HD)
  const s = W / 720;
  const padX = Math.round(56 * s);
  ctx.textBaseline = 'top';
  ctx.fillStyle = state.isLightTheme ? state.trailGlow : state.trailColor;
  ctx.font = `600 ${Math.round(22 * s)}px Inter, sans-serif`;
  ctx.fillText('TIMELINE RECAP', padX, Math.round(72 * s));

  ctx.fillStyle = mainText;
  ctx.font = `800 ${Math.round(46 * s)}px Inter, sans-serif`;
  ctx.fillText(state.title, padX, Math.round(108 * s));

  // 4. Bottom Date & Stats
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = mainText;
  ctx.font = `700 ${Math.round(48 * s)}px "JetBrains Mono", monospace`;
  ctx.fillText(formatDateID(cur.ts), padX, H - Math.round(235 * s));

  ctx.fillStyle = subText;
  ctx.font = `500 ${Math.round(22 * s)}px "JetBrains Mono", monospace`;
  const coordText = `${cur.lat.toFixed(3)}, ${cur.lng.toFixed(3)}`;
  const coordW = ctx.measureText(coordText).width;
  ctx.fillText(coordText, W - padX - coordW, H - Math.round(242 * s));

  // Stat cards
  const gap = Math.round(24 * s);
  const cardW = (W - padX * 2 - gap) / 2;
  const cardH = Math.round(110 * s);
  const cardY = H - Math.round(200 * s);

  const drawCard = (x, label, value) => {
    ctx.fillStyle = state.isLightTheme ? 'rgba(255, 255, 255, 0.8)' : 'rgba(10, 14, 24, 0.65)';
    ctx.strokeStyle = state.isLightTheme ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = Math.max(2, Math.round(2 * s));
    ctx.beginPath();
    ctx.roundRect(x, cardY, cardW, cardH, Math.round(22 * s));
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = subText;
    ctx.font = `600 ${Math.round(20 * s)}px Inter, sans-serif`;
    ctx.fillText(label, x + Math.round(26 * s), cardY + Math.round(38 * s));

    ctx.fillStyle = mainText;
    ctx.font = `700 ${Math.round(38 * s)}px "JetBrains Mono", monospace`;
    ctx.fillText(value, x + Math.round(26 * s), cardY + Math.round(86 * s));
  };

  drawCard(padX, 'TOTAL JARAK', `${Math.round(cur.cumKm).toLocaleString('id-ID')} KM`);
  const activeDays = Math.max(1, Math.round(state.totalDays * travelProgress));
  drawCard(padX + cardW + gap, 'HARI AKTIF', `${activeDays} HARI`);

  // Progress bar
  const barY = H - Math.round(56 * s);
  const barW = W - padX * 2;
  const barH = Math.round(8 * s);
  ctx.fillStyle = state.isLightTheme ? 'rgba(15, 23, 42, 0.16)' : 'rgba(255,255,255,0.18)';
  ctx.beginPath();
  ctx.roundRect(padX, barY, barW, barH, 99);
  ctx.fill();

  ctx.fillStyle = state.trailColor;
  ctx.beginPath();
  ctx.roundRect(padX, barY, Math.max(barH, barW * progress), barH, 99);
  ctx.fill();
}

function setPlaying(playing) {
  state.isPlaying = playing;
  el.btnPlay.textContent = playing ? '❚❚' : '▶';
  if (playing) {
    if (state.progress >= 1) state.progress = 0;
    state.lastFrameTime = performance.now();
    requestAnimationFrame(tick);
  }
}

function tick(now) {
  if (!state.isPlaying) return;
  const dtSec = Math.min((now - state.lastFrameTime) / 1000, 0.05);
  state.lastFrameTime = now;

  state.progress += dtSec / state.durationSec;
  if (state.progress >= 1) {
    state.progress = 1;
    renderAtProgress(1, false, dtSec);
    setPlaying(false);
    if (state.isRecording) {
      stopRecording();
    }
    return;
  }

  renderAtProgress(state.progress, false, dtSec);
  requestAnimationFrame(tick);
}

function waitForMapFrame(waitTiles = false) {
  return new Promise((resolve) => {
    map.triggerRepaint();
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    map.once('render', () => {
      if (!waitTiles || map.areTilesLoaded()) {
        requestAnimationFrame(finish);
      } else {
        const timer = setTimeout(finish, 260);
        map.once('idle', () => {
          clearTimeout(timer);
          requestAnimationFrame(finish);
        });
      }
    });
    setTimeout(finish, 300);
  });
}

// Offline Frame-by-Frame Deterministic MP4 Renderer (WebCodecs VideoEncoder + mp4-muxer)
async function startRecording() {
  if (state.track.length < 2 || state.isRecording) return;

  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    el.renderStatus.style.display = 'block';
    el.renderStatus.className = 'file-status error';
    el.renderStatus.textContent = 'Browser ini belum mendukung WebCodecs VideoEncoder. Gunakan Chrome atau Edge terbaru.';
    return;
  }

  setPlaying(false);
  state.isRecording = true;
  state.cancelRender = false;
  el.recBadge.classList.add('active');
  el.recBadge.innerHTML = '<span class="rec-dot"></span> RENDER MP4';
  el.btnRecord.classList.add('recording');
  el.btnRecord.textContent = '✕ Batalkan Render';
  el.renderStatus.style.display = 'block';
  el.renderStatus.className = 'file-status';
  el.renderStatus.textContent = 'Menyiapkan encoder H.264 MP4...';

  const W = 1080;
  const H = 1920;
  const FPS = 30;
  const BITRATE = 14_000_000;
  const totalFrames = Math.max(60, Math.round(state.durationSec * FPS));

  try {
    const { Muxer, ArrayBufferTarget } = await import(
      'https://cdn.jsdelivr.net/npm/mp4-muxer@5.1.3/build/mp4-muxer.mjs'
    );

    const codecs = ['avc1.64002a', 'avc1.4d002a', 'avc1.42002a', 'avc1.640028', 'avc1.420028'];
    let chosenCodec = null;
    for (const c of codecs) {
      const sup = await VideoEncoder.isConfigSupported({
        codec: c,
        width: W,
        height: H,
        bitrate: BITRATE,
        framerate: FPS,
        avc: { format: 'avc' },
      });
      if (sup.supported) {
        chosenCodec = c;
        break;
      }
    }
    if (!chosenCodec) {
      throw new Error('Codec H.264 1080p tidak didukung di browser ini.');
    }

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    state.recordCanvas = canvas;
    state.recordCtx = canvas.getContext('2d');

    const muxer = new Muxer({
      target: new ArrayBufferTarget(),
      video: { codec: 'avc', width: W, height: H },
      fastStart: 'in-memory',
      firstTimestampBehavior: 'offset',
    });

    const encoder = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: (e) => {
        console.error('VideoEncoder error:', e);
      },
    });

    encoder.configure({
      codec: chosenCodec,
      width: W,
      height: H,
      bitrate: BITRATE,
      framerate: FPS,
      avc: { format: 'avc' },
    });

    // Reset to start
    state.progress = 0;
    state.outroStartCam = null;
    fitOverviewOrStart();
    await waitForMapFrame(true);

    const dtSec = 1 / FPS;
    const frameDurUs = Math.round(1_000_000 / FPS);

    for (let i = 0; i < totalFrames; i++) {
      if (state.cancelRender) break;

      const prog = i / (totalFrames - 1);
      state.progress = prog;
      const res = renderAtProgress(prog, i === 0, dtSec);

      // Wait for tiles periodically (first frame & every 15 frames) so map tiles are crisp
      await waitForMapFrame(i === 0 || i % 15 === 0);

      if (res && res.cur) {
        drawCompositeFrame(res.cur, prog, res.travelProgress);
      }

      // Backpressure so GPU encoder queue stays healthy
      while (encoder.encodeQueueSize > 8) {
        await new Promise((r) => setTimeout(r, 8));
      }

      const vf = new VideoFrame(canvas, {
        timestamp: i * frameDurUs,
        duration: frameDurUs,
      });
      encoder.encode(vf, { keyFrame: i % FPS === 0 });
      vf.close();

      if (i % 5 === 0 || i === totalFrames - 1) {
        const pct = Math.round(((i + 1) / totalFrames) * 100);
        el.renderStatus.textContent = `Merender MP4 1080p... ${pct}% (${i + 1}/${totalFrames} frame)`;
      }
    }

    if (!state.cancelRender) {
      el.renderStatus.textContent = 'Menyusun file MP4 1080p...';
      await encoder.flush();
      encoder.close();
      muxer.finalize();

      const blob = new Blob([muxer.target.buffer], { type: 'video/mp4' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'jejak-perjalanan-1080p-9x16.mp4';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);

      const mb = (blob.size / (1024 * 1024)).toFixed(1);
      el.renderStatus.textContent = `Selesai! jejak-perjalanan-1080p-9x16.mp4 (${mb} MB) berhasil diunduh.`;
    } else {
      encoder.close();
      el.renderStatus.textContent = 'Render dibatalkan.';
    }
  } catch (err) {
    console.error(err);
    el.renderStatus.className = 'file-status error';
    el.renderStatus.textContent = `Gagal render MP4: ${err.message}`;
  } finally {
    state.isRecording = false;
    state.cancelRender = false;
    el.recBadge.classList.remove('active');
    el.btnRecord.classList.remove('recording');
    el.btnRecord.textContent = '🎬 Render & Download MP4 1080p';
  }
}

function stopRecording() {
  if (!state.isRecording) return;
  state.cancelRender = true;
}

// File handler
async function handleFile(file) {
  if (!file) return;
  el.fileStatus.className = 'file-status';
  el.fileStatus.textContent = `Membaca ${file.name}...`;
  try {
    const text = await file.text();
    const json = JSON.parse(text);
    const parsed = parseTimelineJson(json);
    loadParsedDataset(parsed, true);
  } catch (err) {
    el.fileStatus.className = 'file-status error';
    el.fileStatus.textContent = `Gagal membaca file: ${err.message}`;
  }
}

// Wire UI events
el.dropzone.addEventListener('click', () => el.fileInput.click());
el.fileInput.addEventListener('change', (e) => handleFile(e.target.files[0]));
el.dropzone.addEventListener('dragover', (e) => {
  e.preventDefault();
  el.dropzone.classList.add('dragover');
});
el.dropzone.addEventListener('dragleave', () => el.dropzone.classList.remove('dragover'));
el.dropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  el.dropzone.classList.remove('dragover');
  handleFile(e.dataTransfer.files[0]);
});

el.btnPlay.addEventListener('click', () => setPlaying(!state.isPlaying));
el.btnRestart.addEventListener('click', () => {
  state.progress = 0;
  fitOverviewOrStart();
  renderAtProgress(0, true);
  setPlaying(true);
});

el.scrubber.addEventListener('input', (e) => {
  setPlaying(false);
  state.progress = Number(e.target.value) / 1000;
  renderAtProgress(state.progress, true);
});

el.datePresets.addEventListener('click', (e) => {
  const btn = e.target.closest('.pill');
  if (!btn || state.rawPoints.length === 0) return;
  el.datePresets.querySelectorAll('.pill').forEach((p) => p.classList.remove('active'));
  btn.classList.add('active');

  const maxTs = state.rawPoints[state.rawPoints.length - 1].ts;
  const minTs = state.rawPoints[0].ts;
  const range = btn.dataset.range;
  const dayMs = 86400000;
  let fromTs = minTs;
  if (range === '1y') fromTs = Math.max(minTs, maxTs - 365 * dayMs);
  if (range === '90d') fromTs = Math.max(minTs, maxTs - 90 * dayMs);
  if (range === '30d') fromTs = Math.max(minTs, maxTs - 30 * dayMs);

  el.dateFrom.value = toInputDate(fromTs);
  el.dateTo.value = toInputDate(maxTs);
  applyFiltersAndReset(true);
});

el.dateFrom.addEventListener('change', () => applyFiltersAndReset(false));
el.dateTo.addEventListener('change', () => applyFiltersAndReset(false));

el.titleInput.addEventListener('input', (e) => {
  state.title = e.target.value;
  el.hudTitle.textContent = state.title;
});

el.colorSwatches.addEventListener('click', (e) => {
  const sw = e.target.closest('.swatch');
  if (!sw) return;
  el.colorSwatches.querySelectorAll('.swatch').forEach((s) => s.classList.remove('active'));
  sw.classList.add('active');
  state.trailColor = sw.dataset.color;
  state.trailGlow = sw.dataset.glow;
  updateLayerColors();
});

function buildBasemapStyle(id) {
  if (CARTO_STYLES[id]) {
    return CARTO_STYLES[id];
  }
  return BASEMAPS[id] || BASEMAPS['openfreemap-dark'];
}

function applyBasemap(id) {
  const isCarto = Boolean(CARTO_STYLES[id]);
  state.isLightTheme = id === 'carto-light' || id === 'carto-light-nolabels' || id === 'carto-voyager';
  el.hudOverlay.classList.toggle('light-theme', state.isLightTheme);
  el.cartoKeyField.style.display = isCarto ? 'flex' : 'none';
  if (isCarto && !(el.cartoKeyInput.value || DEFAULT_CARTO_KEY).trim()) {
    return;
  }

  const wasPlaying = state.isPlaying;
  setPlaying(false);

  let restored = false;
  const restoreLayers = () => {
    if (restored) return;
    if (!map.isStyleLoaded()) return;
    restored = true;
    applyCleanMapFilter();
    setupMapLayers();
    updateLayerColors();
    renderAtProgress(state.progress, true, 1 / 60);
    if (wasPlaying) setPlaying(true);
  };

  map.setStyle(buildBasemapStyle(id));
  map.once('style.load', restoreLayers);
  map.once('idle', restoreLayers);
  setTimeout(restoreLayers, 450);
}

// Restore saved CARTO key if present (or use default)
el.cartoKeyInput.value = localStorage.getItem('carto_api_key') || DEFAULT_CARTO_KEY;
el.cartoKeyField.style.display = el.basemapSelect.value.startsWith('carto-') ? 'flex' : 'none';

el.basemapSelect.addEventListener('change', (e) => {
  applyBasemap(e.target.value);
});

el.cartoKeyInput.addEventListener('change', () => {
  const key = el.cartoKeyInput.value.trim();
  localStorage.setItem('carto_api_key', key);
  if (el.basemapSelect.value.startsWith('carto-') && key) {
    applyBasemap(el.basemapSelect.value);
  }
});

el.cameraMode.addEventListener('change', (e) => {
  state.cameraMode = e.target.value;
  fitOverviewOrStart();
  renderAtProgress(state.progress, true);
});

el.durationSelect.addEventListener('change', (e) => {
  state.durationSec = Number(e.target.value);
});

el.toggleVisits.addEventListener('change', (e) => {
  state.showVisits = e.target.checked;
  renderAtProgress(state.progress, true, 1 / 60);
});

el.toggleCleanMap.addEventListener('change', (e) => {
  state.cleanMap = e.target.checked;
  applyCleanMapFilter();
});

el.toggleHud.addEventListener('change', (e) => {
  state.showHud = e.target.checked;
  el.hudOverlay.classList.toggle('hidden', !state.showHud);
});

el.togglePrivacy.addEventListener('change', (e) => {
  state.hideHome = e.target.checked;
  applyFiltersAndReset(false);
});

el.btnRecord.addEventListener('click', () => {
  if (state.isRecording) {
    stopRecording();
  } else {
    startRecording();
  }
});

el.btnDemo.addEventListener('click', () => {
  loadParsedDataset(generateDemoData(), true);
});

// Boot with Demo Jawa-Bali 2026 (all user Timeline JSON files stay 100% private in their browser)
map.on('load', () => {
  applyCleanMapFilter();
  setupMapLayers();
  updateLayerColors();
  loadParsedDataset(generateDemoData(), true);
});
