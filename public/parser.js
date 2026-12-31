/**
 * Universal Google Maps Timeline JSON Parser
 * Supports:
 * 1. Android on-device export (semanticSegments + rawSignals)
 * 2. iOS on-device export (top-level array with geo:lat,lng & durationMinutesOffsetFromStartTime)
 * 3. Legacy Google Takeout Records.json (locations[] with latitudeE7/longitudeE7)
 * 4. Legacy Google Takeout Semantic Location History (timelineObjects[])
 */

function parseLatLngString(val) {
  if (!val || typeof val !== 'string') return null;
  const cleaned = val.replace(/^geo:/i, '').replace(/°/g, '').trim();
  const parts = cleaned.split(',');
  if (parts.length < 2) return null;
  const lat = parseFloat(parts[0].trim());
  const lng = parseFloat(parts[1].trim());
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  if (lat === 0 && lng === 0) return null;
  return { lat, lng };
}

function parseTimestamp(val) {
  if (val == null) return null;
  if (typeof val === 'number') {
    return val > 1e12 ? val : val * 1000;
  }
  if (typeof val === 'string') {
    if (/^\d+$/.test(val)) {
      const n = Number(val);
      return n > 1e12 ? n : n * 1000;
    }
    const ms = Date.parse(val);
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

export function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function extractSegmentPoints(segments, outPoints) {
  const pathPoints = [];
  const fallbackPoints = [];

  for (const seg of segments) {
    if (!seg || typeof seg !== 'object') continue;
    const segStart = parseTimestamp(seg.startTime);
    const segEnd = parseTimestamp(seg.endTime);

    // 1. timelinePath (primary, cleanest chronological route track)
    if (Array.isArray(seg.timelinePath) && seg.timelinePath.length > 0) {
      for (const p of seg.timelinePath) {
        const coords = parseLatLngString(p.point || p.latLng);
        if (!coords) continue;
        let ts = parseTimestamp(p.time || p.timestamp);
        if (ts == null && segStart != null && p.durationMinutesOffsetFromStartTime != null) {
          ts = segStart + Number(p.durationMinutesOffsetFromStartTime) * 60000;
        }
        if (ts == null) ts = segStart || segEnd;
        if (ts != null) {
          pathPoints.push({ lat: coords.lat, lng: coords.lng, ts, type: 'path' });
        }
      }
      continue;
    }

    // 2. Fallback: visit & activity only for segments without timelinePath
    if (seg.visit) {
      const cand = seg.visit.topCandidate || seg.visit;
      const locStr =
        typeof cand.placeLocation === 'string'
          ? cand.placeLocation
          : cand.placeLocation?.latLng;
      const coords = parseLatLngString(locStr);
      if (coords && segStart != null) {
        fallbackPoints.push({
          lat: coords.lat,
          lng: coords.lng,
          ts: segStart,
          type: 'visit',
          placeId: cand.placeId || null,
        });
      }
    }

    if (seg.activity) {
      const startStr =
        typeof seg.activity.start === 'string'
          ? seg.activity.start
          : seg.activity.start?.latLng;
      const endStr =
        typeof seg.activity.end === 'string'
          ? seg.activity.end
          : seg.activity.end?.latLng;
      const sCoords = parseLatLngString(startStr);
      const eCoords = parseLatLngString(endStr);
      if (sCoords && segStart != null) {
        fallbackPoints.push({ lat: sCoords.lat, lng: sCoords.lng, ts: segStart, type: 'activity' });
      }
      if (eCoords && segEnd != null) {
        fallbackPoints.push({ lat: eCoords.lat, lng: eCoords.lng, ts: segEnd, type: 'activity' });
      }
    }
  }

  // If timelinePath is rich, use it exclusively to avoid overlapping visit/activity zigzags
  if (pathPoints.length >= 20) {
    for (const p of pathPoints) outPoints.push(p);
  } else {
    for (const p of pathPoints) outPoints.push(p);
    for (const p of fallbackPoints) outPoints.push(p);
  }
}

function extractVisits(segments, outVisits) {
  for (const seg of segments) {
    if (!seg || typeof seg !== 'object' || !seg.visit) continue;
    const startTs = parseTimestamp(seg.startTime);
    const endTs = parseTimestamp(seg.endTime);
    if (startTs == null) continue;
    const durMin = endTs != null ? (endTs - startTs) / 60000 : 15;
    if (durMin < 8) continue; // skip brief traffic/transit stops

    const prob = seg.visit.probability ?? seg.visit.topCandidate?.probability ?? 1;
    if (prob < 0.45) continue;

    const cand = seg.visit.topCandidate || seg.visit;
    const locStr =
      typeof cand.placeLocation === 'string'
        ? cand.placeLocation
        : cand.placeLocation?.latLng;
    const coords = parseLatLngString(locStr);
    if (!coords) continue;

    outVisits.push({
      lat: coords.lat,
      lng: coords.lng,
      ts: startTs,
      placeId: cand.placeId || null,
    });
  }
}

export function parseTimelineJson(rawData) {
  const rawPoints = [];
  const rawVisits = [];
  let formatName = 'Unknown';

  if (Array.isArray(rawData)) {
    // iOS on-device export
    formatName = 'Google Maps Timeline (iOS)';
    extractSegmentPoints(rawData, rawPoints);
    extractVisits(rawData, rawVisits);
  } else if (rawData && typeof rawData === 'object') {
    if (Array.isArray(rawData.semanticSegments)) {
      formatName = 'Google Maps Timeline (Android)';
      extractSegmentPoints(rawData.semanticSegments, rawPoints);
      extractVisits(rawData.semanticSegments, rawVisits);
    }

    // Also inspect rawSignals if semanticSegments had few points
    if (Array.isArray(rawData.rawSignals) && rawPoints.length < 50) {
      formatName = formatName === 'Unknown' ? 'Google Maps Raw Signals' : formatName;
      for (const sig of rawData.rawSignals) {
        const pos = sig?.position;
        if (!pos) continue;
        const coords = parseLatLngString(pos.LatLng || pos.latLng);
        const ts = parseTimestamp(pos.timestamp);
        if (coords && ts != null) {
          rawPoints.push({ lat: coords.lat, lng: coords.lng, ts, type: 'raw' });
        }
      }
    }

    // Legacy Takeout Records.json
    if (Array.isArray(rawData.locations)) {
      formatName = 'Google Takeout (Records.json)';
      for (const loc of rawData.locations) {
        if (loc.latitudeE7 == null || loc.longitudeE7 == null) continue;
        const lat = loc.latitudeE7 / 1e7;
        const lng = loc.longitudeE7 / 1e7;
        const ts = parseTimestamp(loc.timestamp || loc.timestampMs);
        if (ts != null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
          rawPoints.push({ lat, lng, ts, type: 'record' });
        }
      }
    }

    // Legacy Takeout Semantic Location History
    if (Array.isArray(rawData.timelineObjects)) {
      formatName = 'Google Takeout (Semantic History)';
      for (const obj of rawData.timelineObjects) {
        if (obj.placeVisit?.location) {
          const loc = obj.placeVisit.location;
          const ts = parseTimestamp(obj.placeVisit.duration?.startTimestamp);
          if (loc.latitudeE7 != null && loc.longitudeE7 != null && ts != null) {
            const pt = {
              lat: loc.latitudeE7 / 1e7,
              lng: loc.longitudeE7 / 1e7,
              ts,
              type: 'visit',
              placeId: loc.placeId || null,
            };
            rawPoints.push(pt);
            rawVisits.push(pt);
          }
        }
        if (obj.activitySegment) {
          const act = obj.activitySegment;
          const sTs = parseTimestamp(act.duration?.startTimestamp);
          const eTs = parseTimestamp(act.duration?.endTimestamp);
          if (act.startLocation?.latitudeE7 != null && sTs != null) {
            rawPoints.push({
              lat: act.startLocation.latitudeE7 / 1e7,
              lng: act.startLocation.longitudeE7 / 1e7,
              ts: sTs,
              type: 'activity',
            });
          }
          if (Array.isArray(act.simplifiedRawPath?.points)) {
            for (const p of act.simplifiedRawPath.points) {
              const ts = parseTimestamp(p.timestamp);
              if (p.latE7 != null && p.lngE7 != null && ts != null) {
                rawPoints.push({ lat: p.latE7 / 1e7, lng: p.lngE7 / 1e7, ts, type: 'path' });
              }
            }
          }
          if (act.endLocation?.latitudeE7 != null && eTs != null) {
            rawPoints.push({
              lat: act.endLocation.latitudeE7 / 1e7,
              lng: act.endLocation.longitudeE7 / 1e7,
              ts: eTs,
              type: 'activity',
            });
          }
        }
      }
    }
  }

  if (rawPoints.length === 0) {
    throw new Error(
      'Tidak ditemukan titik koordinat di file JSON ini. Pastikan file berasal dari ekspor Linimasa Google Maps.'
    );
  }

  // Sort chronologically
  rawPoints.sort((a, b) => a.ts - b.ts);

  // Deduplicate stationary jitter (< 50m regardless of time) & filter GPS glitches
  const cleaned = [];
  for (let i = 0; i < rawPoints.length; i++) {
    const cur = rawPoints[i];
    if (cleaned.length === 0) {
      cleaned.push(cur);
      continue;
    }
    const prev = cleaned[cleaned.length - 1];
    const dtHours = Math.max((cur.ts - prev.ts) / 3600000, 1 / 3600);
    const distKm = haversineKm(prev.lat, prev.lng, cur.lat, cur.lng);

    // Collapse stationary points (< 50 meters from previous point)
    if (distKm < 0.05) continue;

    // Filter impossible GPS teleport (> 1100 km/h and > 50 km jump)
    const speedKmh = distKm / dtHours;
    if (speedKmh > 1100 && distKm > 50) continue;

    cleaned.push(cur);
  }

  // Snap frequent dwell locations (~150m grid) to their exact centroid so repeated trips converge neatly
  const grid = new Map();
  for (const p of cleaned) {
    const key = `${Math.round(p.lat * 700)}_${Math.round(p.lng * 700)}`;
    const cell = grid.get(key) || { count: 0, latSum: 0, lngSum: 0 };
    cell.count++;
    cell.latSum += p.lat;
    cell.lngSum += p.lng;
    grid.set(key, cell);
  }
  const snapped = cleaned.map((p) => {
    const key = `${Math.round(p.lat * 700)}_${Math.round(p.lng * 700)}`;
    const cell = grid.get(key);
    if (cell && cell.count >= 6) {
      return { ...p, lat: cell.latSum / cell.count, lng: cell.lngSum / cell.count };
    }
    return p;
  });

  // Remove consecutive duplicates created after snapping
  const finalClean = [snapped[0]];
  for (let i = 1; i < snapped.length; i++) {
    const prev = finalClean[finalClean.length - 1];
    if (haversineKm(prev.lat, prev.lng, snapped[i].lat, snapped[i].lng) >= 0.04) {
      finalClean.push(snapped[i]);
    }
  }

  rawVisits.sort((a, b) => a.ts - b.ts);

  return {
    formatName,
    totalRaw: rawPoints.length,
    points: finalClean,
    visits: rawVisits,
  };
}

/**
 * Deduplicate visits within date range into unique places with first arrival timestamp & visit count
 */
export function prepareVisits(visits, { startMs, endMs, hideHome = false, homeCluster = null } = {}) {
  if (!Array.isArray(visits) || visits.length === 0) return [];

  const filtered = visits.filter((v) => {
    if (startMs != null && v.ts < startMs) return false;
    if (endMs != null && v.ts > endMs) return false;
    if (hideHome && homeCluster && haversineKm(v.lat, v.lng, homeCluster.lat, homeCluster.lng) <= 1.2) {
      return false;
    }
    return true;
  });

  // Group by placeId or ~250m grid cell so each visited place gets 1 clean dot appearing on first visit
  const byPlace = new Map();
  for (const v of filtered) {
    const key = v.placeId || `${Math.round(v.lat * 400)}_${Math.round(v.lng * 400)}`;
    const existing = byPlace.get(key);
    if (!existing) {
      byPlace.set(key, { lat: v.lat, lng: v.lng, ts: v.ts, count: 1 });
    } else {
      existing.count++;
      if (v.ts < existing.ts) existing.ts = v.ts;
    }
  }

  return Array.from(byPlace.values()).sort((a, b) => a.ts - b.ts);
}

/**
 * Filter points by date range, optional privacy mask around most-frequent home cluster,
 * and downsample to a smooth animation track.
 */
export function prepareTrack(points, { startMs, endMs, hideHome = false, maxPoints = 9000 } = {}) {
  let filtered = points.filter((p) => {
    if (startMs != null && p.ts < startMs) return false;
    if (endMs != null && p.ts > endMs) return false;
    return true;
  });

  if (filtered.length < 2) return { points: filtered, totalKm: 0, days: 0, homeCluster: null };

  // Detect most frequent 0.005 deg (~500m) grid cell as approximate home
  let homeCluster = null;
  if (hideHome) {
    const buckets = new Map();
    for (const p of filtered) {
      const key = `${Math.round(p.lat * 200)}_${Math.round(p.lng * 200)}`;
      const b = buckets.get(key) || { count: 0, latSum: 0, lngSum: 0 };
      b.count++;
      b.latSum += p.lat;
      b.lngSum += p.lng;
      buckets.set(key, b);
    }
    let best = null;
    for (const b of buckets.values()) {
      if (!best || b.count > best.count) best = b;
    }
    if (best) {
      homeCluster = { lat: best.latSum / best.count, lng: best.lngSum / best.count };
      filtered = filtered.filter((p) => haversineKm(p.lat, p.lng, homeCluster.lat, homeCluster.lng) > 1.2);
    }
  }

  // Smart distance-based simplification so we keep turns & routes crisp without thousands of redundant points
  if (filtered.length > maxPoints) {
    const simplified = [filtered[0]];
    const minDistKm = filtered.length > 12000 ? 0.35 : 0.15;
    for (let i = 1; i < filtered.length - 1; i++) {
      const prev = simplified[simplified.length - 1];
      const cur = filtered[i];
      if (haversineKm(prev.lat, prev.lng, cur.lat, cur.lng) >= minDistKm) {
        simplified.push(cur);
      }
    }
    simplified.push(filtered[filtered.length - 1]);
    filtered = simplified;

    // If still above maxPoints, uniformly sample
    if (filtered.length > maxPoints) {
      const step = filtered.length / maxPoints;
      const sampled = [];
      for (let i = 0; i < maxPoints - 1; i++) {
        sampled.push(filtered[Math.floor(i * step)]);
      }
      sampled.push(filtered[filtered.length - 1]);
      filtered = sampled;
    }
  }

  // Subdivide long segments (> 12 km) into intermediate points so lines never clip/break across map tiles
  // Preserve original leg distance (legDistKm) so >100km out-of-town trips get extra-smooth deceleration
  const subdivided = [{ ...filtered[0], legDistKm: 0, legT: 0 }];
  for (let i = 1; i < filtered.length; i++) {
    const a = filtered[i - 1];
    const b = filtered[i];
    const dist = haversineKm(a.lat, a.lng, b.lat, b.lng);
    if (dist > 12) {
      const pieces = Math.min(Math.ceil(dist / 8), 32);
      for (let k = 1; k < pieces; k++) {
        const f = k / pieces;
        subdivided.push({
          lat: a.lat + (b.lat - a.lat) * f,
          lng: a.lng + (b.lng - a.lng) * f,
          ts: Math.round(a.ts + (b.ts - a.ts) * f),
          type: 'interp',
          legDistKm: dist,
          legT: f,
        });
      }
    }
    subdivided.push({ ...b, legDistKm: dist, legT: 1 });
  }
  filtered = subdivided;

  // Compute cumulative distance
  let totalKm = 0;
  const daySet = new Set();
  const track = filtered.map((p, idx) => {
    if (idx > 0) {
      totalKm += haversineKm(filtered[idx - 1].lat, filtered[idx - 1].lng, p.lat, p.lng);
    }
    const d = new Date(p.ts);
    daySet.add(`${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`);
    return {
      ...p,
      cumKm: totalKm,
    };
  });

  return {
    points: track,
    totalKm,
    days: daySet.size,
    homeCluster,
  };
}

/**
 * Generates a realistic demo Java-Bali travel dataset for instant preview
 */
export function generateDemoData() {
  const waypoints = [
    { name: 'Jakarta', lat: -6.2088, lng: 106.8456, date: '2026-01-12T08:00:00+07:00' },
    { name: 'Bogor', lat: -6.5971, lng: 106.806, date: '2026-01-25T10:30:00+07:00' },
    { name: 'Bandung', lat: -6.9175, lng: 107.6191, date: '2026-02-14T14:00:00+07:00' },
    { name: 'Garut', lat: -7.2279, lng: 107.9087, date: '2026-03-08T11:00:00+07:00' },
    { name: 'Purwokerto', lat: -7.4243, lng: 109.2396, date: '2026-04-18T09:00:00+07:00' },
    { name: 'Yogyakarta', lat: -7.7956, lng: 110.3695, date: '2026-05-22T16:00:00+07:00' },
    { name: 'Solo', lat: -7.5755, lng: 110.8243, date: '2026-06-15T13:00:00+07:00' },
    { name: 'Semarang', lat: -6.9667, lng: 110.4167, date: '2026-07-19T10:00:00+07:00' },
    { name: 'Surabaya', lat: -7.2575, lng: 112.7521, date: '2026-08-27T18:00:00+07:00' },
    { name: 'Malang', lat: -7.9666, lng: 112.6326, date: '2026-09-14T12:00:00+07:00' },
    { name: 'Bromo', lat: -7.9425, lng: 112.953, date: '2026-10-03T05:30:00+07:00' },
    { name: 'Banyuwangi', lat: -8.2192, lng: 114.3691, date: '2026-11-11T15:00:00+07:00' },
    { name: 'Ubud, Bali', lat: -8.5069, lng: 115.2625, date: '2026-12-05T14:00:00+07:00' },
    { name: 'Uluwatu, Bali', lat: -8.8291, lng: 115.0849, date: '2026-12-24T17:30:00+07:00' },
  ];

  const points = [];
  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i];
    const b = waypoints[i + 1];
    const t0 = Date.parse(a.date);
    const t1 = Date.parse(b.date);
    const steps = 28;
    for (let s = 0; s < steps; s++) {
      const f = s / steps;
      // Add slight natural road curvature
      const curve = Math.sin(f * Math.PI) * 0.08 * (i % 2 === 0 ? 1 : -1);
      points.push({
        lat: a.lat + (b.lat - a.lat) * f + curve * 0.4,
        lng: a.lng + (b.lng - a.lng) * f + curve * 0.6,
        ts: Math.round(t0 + (t1 - t0) * f),
        type: 'demo',
      });
    }
  }
  const last = waypoints[waypoints.length - 1];
  points.push({ lat: last.lat, lng: last.lng, ts: Date.parse(last.date), type: 'demo' });

  const visits = waypoints.map((w) => ({
    lat: w.lat,
    lng: w.lng,
    ts: Date.parse(w.date),
    placeId: w.name,
  }));

  return {
    formatName: 'Demo Perjalanan Jawa–Bali 2026',
    totalRaw: points.length,
    points,
    visits,
  };
}
