import { Place, Pos, distance } from './engine';

export interface StreetSample {
  street: string;
  pos: Pos;
}

const routeCache = new Map<string, Pos[]>();
const streetsCache = new Map<string, StreetSample[]>();
const placesCache = new Map<string, Place[]>();

function coordKey(pos: Pos): string {
  return `${pos[0].toFixed(4)},${pos[1].toFixed(4)}`;
}

async function fetchJsonWithTimeout(url: string, timeoutMs: number): Promise<unknown> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Fetches a real driving route along OpenStreetMap roads using OSRM.
 * Returns null if the network request times out or fails so callers keep the instant fallback route.
 */
export async function fetchRealRoute(from: Pos, to: Pos): Promise<Pos[] | null> {
  if (distance(from, to) < 35) return [to];
  const key = `${coordKey(from)}->${coordKey(to)}`;
  const cached = routeCache.get(key);
  if (cached) return cached.map(p => [p[0], p[1]] as Pos);

  const url = `https://router.project-osrm.org/route/v1/driving/${from[0].toFixed(6)},${from[1].toFixed(6)};${to[0].toFixed(6)},${to[1].toFixed(6)}?overview=simplified&geometries=geojson`;
  const data = (await fetchJsonWithTimeout(url, 3200)) as {
    routes?: { geometry?: { coordinates?: [number, number][] } }[];
  } | null;

  const coords = data?.routes?.[0]?.geometry?.coordinates;
  if (!Array.isArray(coords) || coords.length < 2) return null;

  const path: Pos[] = coords.map(([lon, lat]) => [Number(lon), Number(lat)]);
  if (routeCache.size > 300) {
    const firstKey = routeCache.keys().next().value;
    if (firstKey) routeCache.delete(firstKey);
  }
  routeCache.set(key, path);
  return path.map(p => [p[0], p[1]] as Pos);
}

/**
 * Queries OpenStreetMap Overpass API for real hospitals, UPAs/clinics, and schools near the city center.
 * Always guarantees at least 1 hospital, 1 UPA, and 2 schools by blending with fallback landmarks if sparse.
 */
export async function fetchRealCityPlaces(center: Pos, fallback: Place[]): Promise<Place[]> {
  const key = coordKey(center);
  const cached = placesCache.get(key);
  if (cached) return structuredClone(cached);

  const [lon, lat] = center;
  const query = `[out:json][timeout:6];(node["amenity"~"hospital|clinic|school"](around:4200,${lat.toFixed(5)},${lon.toFixed(5)});way["amenity"~"hospital|clinic|school"](around:4200,${lat.toFixed(5)},${lon.toFixed(5)}););out center 40;`;
  const url = `https://overpass-api.de/api/interpreter?data=${encodeURIComponent(query)}`;

  const data = (await fetchJsonWithTimeout(url, 5500)) as {
    elements?: {
      id: number;
      lat?: number;
      lon?: number;
      center?: { lat: number; lon: number };
      tags?: { amenity?: string; name?: string };
    }[];
  } | null;

  if (!data?.elements || data.elements.length === 0) {
    return structuredClone(fallback);
  }

  const seenNames = new Set<string>();
  const hospitals: Place[] = [];
  const upas: Place[] = [];
  const schools: Place[] = [];

  for (const el of data.elements) {
    const name = el.tags?.name?.trim();
    const amenity = el.tags?.amenity;
    const pLat = el.lat ?? el.center?.lat;
    const pLon = el.lon ?? el.center?.lon;
    if (!name || pLat === undefined || pLon === undefined) continue;
    const norm = name.toLowerCase();
    if (seenNames.has(norm)) continue;
    seenNames.add(norm);

    const isUpaName = /\bupa\b|pronto[- ]?atendimento|ubs|posto de sa[uú]de/i.test(name);
    if (amenity === 'hospital' && !isUpaName && hospitals.length < 3) {
      hospitals.push({
        id: `H${hospitals.length + 1}`,
        kind: 'hospital',
        name,
        pos: [pLon, pLat],
        capacity: 14,
        free: 14,
      });
    } else if ((amenity === 'clinic' || isUpaName) && upas.length < 2) {
      upas.push({
        id: `U${upas.length + 1}`,
        kind: 'upa',
        name,
        pos: [pLon, pLat],
        capacity: 8,
        free: 8,
      });
    } else if (amenity === 'school' && schools.length < 4) {
      schools.push({
        id: `E${schools.length + 1}`,
        kind: 'escola',
        name,
        pos: [pLon, pLat],
        capacity: 40,
        free: 40,
      });
    }
  }

  // Fill any missing essential categories from fallback so gameplay mechanics always have targets
  if (hospitals.length === 0) {
    hospitals.push(...fallback.filter(p => p.kind === 'hospital').slice(0, 2));
  }
  if (upas.length === 0) {
    upas.push(...fallback.filter(p => p.kind === 'upa').slice(0, 2));
  }
  if (schools.length < 2) {
    const fbSchools = fallback.filter(p => p.kind === 'escola');
    for (const s of fbSchools) {
      if (schools.length >= 3) break;
      schools.push({ ...s, id: `E${schools.length + 1}` });
    }
  }

  const combined = [...hospitals, ...upas, ...schools];
  placesCache.set(key, combined);
  return structuredClone(combined);
}

/**
 * Fetches real named streets around the city center from OpenStreetMap Overpass API
 * so emergency calls spawn on authentic local streets of the searched Brazilian city.
 */
export async function fetchRealCityStreets(center: Pos): Promise<StreetSample[]> {
  const key = coordKey(center);
  const cached = streetsCache.get(key);
  if (cached) return cached;

  const [lon, lat] = center;
  const query = `[out:json][timeout:6];way["highway"~"primary|secondary|tertiary|residential"]["name"](around:2800,${lat.toFixed(5)},${lon.toFixed(5)});out center 60;`;
  const url = `https://overpass-api.de/api/interpreter?data=${encodeURIComponent(query)}`;

  const data = (await fetchJsonWithTimeout(url, 5500)) as {
    elements?: {
      center?: { lat: number; lon: number };
      tags?: { name?: string };
    }[];
  } | null;

  if (!data?.elements || data.elements.length === 0) return [];

  const seen = new Set<string>();
  const samples: StreetSample[] = [];
  for (const el of data.elements) {
    const name = el.tags?.name?.trim();
    if (!name || !el.center) continue;
    const norm = name.toLowerCase();
    if (seen.has(norm)) continue;
    seen.add(norm);
    samples.push({
      street: name,
      pos: [el.center.lon, el.center.lat],
    });
    if (samples.length >= 45) break;
  }

  if (samples.length > 0) {
    streetsCache.set(key, samples);
  }
  return samples;
}
