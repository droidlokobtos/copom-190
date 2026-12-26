import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { CityMap } from './cities';
import {
  AGENCIES,
  Agency,
  CALL_WORK_TOTAL,
  FLOOD_RADIUS_METERS,
  Game,
  Pos,
  resolveVehicleSkin,
} from './engine';
import { Skin } from './skins';
import { VehicleSkin } from './vehicleSkins';
import { TacticalMapCanvas, TacticalMapHandle } from './TacticalMapCanvas';

interface MapLibreViewProps {
  cityMap: CityMap;
  gameRef: React.MutableRefObject<Game>;
  buildMode: Agency | null;
  eagleBaseMode?: boolean;
  selectedCallId: string | null;
  selectedBaseId: string | null;
  selectedPlaceId: string | null;
  hoveredCallId: string | null;
  previewRoute: Pos[] | null;
  skinLibrary: Skin[];
  vehicleSkins?: VehicleSkin[];
  cityState?: string;
  tilt: boolean;
  isPaused: boolean;
  onMapClickEmpty: (pos: Pos, street: string) => void;
  onSelectCall: (callId: string) => void;
  onSelectBase: (baseId: string) => void;
  onSelectPlace: (placeId: string) => void;
}

const LIBERTY_STYLE = 'https://tiles.openfreemap.org/styles/liberty';

function createCirclePolygon(center: Pos, radiusMeters: number, steps = 36): Pos[] {
  const cosLat = Math.cos((center[1] * Math.PI) / 180);
  const dLon = radiusMeters / (111320 * cosLat);
  const dLat = radiusMeters / 111320;
  const ring: Pos[] = [];
  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * Math.PI * 2;
    ring.push([center[0] + Math.cos(theta) * dLon, center[1] + Math.sin(theta) * dLat]);
  }
  return ring;
}

export const MapLibreView = React.forwardRef<TacticalMapHandle, MapLibreViewProps>(
  function MapLibreView(props, ref) {
    const {
      cityMap,
      gameRef,
      buildMode,
      eagleBaseMode,
      selectedCallId,
      selectedBaseId,
      selectedPlaceId,
      previewRoute,
      skinLibrary,
      tilt,
      onMapClickEmpty,
      onSelectCall,
      onSelectBase,
      onSelectPlace,
    } = props;

    const [fallbackCanvas, setFallbackCanvas] = useState(false);
    const fallbackRef = useRef<TacticalMapHandle | null>(null);
    const containerRef = useRef<HTMLDivElement | null>(null);
    const mapRef = useRef<maplibregl.Map | null>(null);
    const mapLoadedRef = useRef(false);
    const markersRef = useRef<Map<string, maplibregl.Marker>>(new Map());

    const propsRef = useRef(props);
    propsRef.current = props;

    useImperativeHandle(ref, () => ({
      panTo(pos: Pos) {
        if (fallbackCanvas) {
          fallbackRef.current?.panTo(pos);
          return;
        }
        mapRef.current?.easeTo({ center: pos, duration: 480 });
      },
      zoomBy(factor: number) {
        if (fallbackCanvas) {
          fallbackRef.current?.zoomBy(factor);
          return;
        }
        const m = mapRef.current;
        if (!m) return;
        const delta = factor >= 1 ? 0.85 : -0.85;
        m.easeTo({ zoom: Math.max(10.5, Math.min(18.5, m.getZoom() + delta)), duration: 240 });
      },
      resetView() {
        if (fallbackCanvas) {
          fallbackRef.current?.resetView();
          return;
        }
        const m = mapRef.current;
        if (!m) return;
        const isTilted = propsRef.current.tilt;
        m.easeTo({
          center: propsRef.current.cityMap.preset.center,
          zoom: isTilted ? 15.5 : 13.4,
          pitch: isTilted ? 60 : 0,
          bearing: isTilted ? -20 : 0,
          duration: 550,
        });
      },
      spawnEffect(pos: Pos, color: string, label?: string) {
        if (fallbackCanvas) {
          fallbackRef.current?.spawnEffect(pos, color, label);
          return;
        }
        const m = mapRef.current;
        if (!m || !label) return;
        const el = document.createElement('div');
        el.className = 'ops-map-burst';
        el.style.borderColor = color;
        el.style.color = '#f8fafc';
        el.textContent = label;
        const mk = new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat(pos).addTo(m);
        window.setTimeout(() => mk.remove(), 1700);
      },
      triggerShake(intensity = 5) {
        if (fallbackCanvas) {
          fallbackRef.current?.triggerShake(intensity);
          return;
        }
        const container = containerRef.current;
        if (!container) return;
        const px = Math.min(5, Math.max(2, intensity * 0.65));
        container.animate(
          [
            { transform: 'translate3d(0, 0, 0)' },
            { transform: `translate3d(${-px}px, ${px * 0.5}px, 0)` },
            { transform: `translate3d(${px}px, ${-px * 0.5}px, 0)` },
            { transform: `translate3d(${-px * 0.5}px, 0, 0)` },
            { transform: 'translate3d(0, 0, 0)' },
          ],
          { duration: 220, easing: 'ease-out' }
        );
      },
    }), [fallbackCanvas]);

    // Initialize MapLibre GL map instance when city center changes
    const centerLon = cityMap.preset.center[0];
    const centerLat = cityMap.preset.center[1];

    useEffect(() => {
      if (fallbackCanvas) return;
      const container = containerRef.current;
      if (!container) return;

      let m: maplibregl.Map;
      try {
        m = new maplibregl.Map({
          container,
          center: [centerLon, centerLat],
          zoom: propsRef.current.tilt ? 15.5 : 13.4,
          pitch: propsRef.current.tilt ? 60 : 0,
          bearing: propsRef.current.tilt ? -20 : 0,
          style: LIBERTY_STYLE,
          attributionControl: { compact: true },
        });
      } catch {
        setFallbackCanvas(true);
        return;
      }

      mapRef.current = m;
      mapLoadedRef.current = false;
      let disposed = false;
      const loadingStyleImages = new Set<string>();

      m.on('styleimagemissing', async (e: maplibregl.MapStyleImageMissingEvent) => {
        const id = e.id;
        if (!id || m.hasImage(id) || loadingStyleImages.has(id)) return;
        if (id === 'basin') {
          loadingStyleImages.add(id);
          try {
            const { data } = await m.loadImage('/images/basin.png');
            if (!disposed && !m.hasImage(id)) {
              m.addImage(id, data);
            }
          } catch {
            if (!disposed && !m.hasImage(id)) {
              m.addImage(id, {
                width: 1,
                height: 1,
                data: new Uint8Array([170, 218, 242, 95]),
              });
            }
          } finally {
            loadingStyleImages.delete(id);
          }
          return;
        }
        m.addImage(id, {
          width: 1,
          height: 1,
          data: new Uint8Array([0, 0, 0, 0]),
        });
      });

      m.on('load', () => {
        mapLoadedRef.current = true;

        // 400m flood slowdown zones source & layers
        if (!m.getSource('ops-floods')) {
          m.addSource('ops-floods', {
            type: 'geojson',
            data: { type: 'FeatureCollection', features: [] },
          });
          m.addLayer({
            id: 'ops-floods-fill',
            type: 'fill',
            source: 'ops-floods',
            paint: {
              'fill-color': '#0ea5e9',
              'fill-opacity': 0.2,
            },
          });
          m.addLayer({
            id: 'ops-floods-outline',
            type: 'line',
            source: 'ops-floods',
            paint: {
              'line-color': '#38bdf8',
              'line-width': 2,
              'line-dasharray': [3, 2],
            },
          });
        }

        // Active vehicle routes source & layer
        if (!m.getSource('ops-routes')) {
          m.addSource('ops-routes', {
            type: 'geojson',
            data: { type: 'FeatureCollection', features: [] },
          });
          m.addLayer({
            id: 'ops-routes-line',
            type: 'line',
            source: 'ops-routes',
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: {
              'line-color': ['get', 'color'],
              'line-width': ['get', 'width'],
              'line-opacity': ['get', 'opacity'],
              'line-dasharray': [2.5, 1.8],
            },
          });
        }

        // Hover/selection dispatch preview route source & layer
        if (!m.getSource('ops-preview')) {
          m.addSource('ops-preview', {
            type: 'geojson',
            data: { type: 'FeatureCollection', features: [] },
          });
          m.addLayer({
            id: 'ops-preview-line',
            type: 'line',
            source: 'ops-preview',
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: {
              'line-color': '#1d4ed8',
              'line-width': 3.5,
              'line-opacity': 0.72,
              'line-dasharray': [2, 2],
            },
          });
        }
      });

      m.on('click', (e: maplibregl.MapMouseEvent) => {
        const target = e.originalEvent.target as HTMLElement | null;
        if (target && target.closest('.mk')) return;
        propsRef.current.onMapClickEmpty([e.lngLat.lng, e.lngLat.lat], '');
      });

      m.on('error', (e: maplibregl.ErrorEvent) => {
        const msg = String(e.error?.message ?? '');
        if (msg.toLowerCase().includes('webgl')) {
          setFallbackCanvas(true);
        }
      });

      return () => {
        disposed = true;
        mapLoadedRef.current = false;
        markersRef.current.forEach(mk => mk.remove());
        markersRef.current.clear();
        m.remove();
        mapRef.current = null;
      };
    }, [centerLon, centerLat, fallbackCanvas]);

    // Update cursor style when in base-building or Águia helipad placement mode
    useEffect(() => {
      const m = mapRef.current;
      if (!m) return;
      m.getCanvas().style.cursor = buildMode || eagleBaseMode ? 'crosshair' : '';
    }, [buildMode, eagleBaseMode]);

    // Smooth 2D / 3D pitch & bearing camera transition
    useEffect(() => {
      const m = mapRef.current;
      if (!m) return;
      m.easeTo({
        pitch: tilt ? 60 : 0,
        bearing: tilt ? -20 : 0,
        zoom: tilt ? Math.max(m.getZoom(), 15.5) : Math.min(m.getZoom(), 14.2),
        duration: 650,
      });
    }, [tilt]);

    // Keyboard WASD/Arrows pan support for MapLibre
    useEffect(() => {
      if (fallbackCanvas) return;
      const keys = new Set<string>();
      const panKeys = new Set([
        'KeyW',
        'KeyA',
        'KeyS',
        'KeyD',
        'ArrowUp',
        'ArrowDown',
        'ArrowLeft',
        'ArrowRight',
      ]);
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
        if (panKeys.has(e.code)) keys.add(e.code);
      };
      const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code);
      const onBlur = () => keys.clear();

      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      window.addEventListener('blur', onBlur);

      let rafId = 0;
      let lastGeoSync = 0;

      const syncFrame = (ts: number) => {
        const m = mapRef.current;
        if (m) {
          // Smooth keyboard pan
          if (keys.size > 0) {
            let dx = 0;
            let dy = 0;
            if (keys.has('KeyA') || keys.has('ArrowLeft')) dx -= 9;
            if (keys.has('KeyD') || keys.has('ArrowRight')) dx += 9;
            if (keys.has('KeyW') || keys.has('ArrowUp')) dy -= 9;
            if (keys.has('KeyS') || keys.has('ArrowDown')) dy += 9;
            if (dx !== 0 || dy !== 0) {
              m.panBy([dx, dy], { animate: false });
            }
          }

          const g = gameRef.current;
          const {
            skinLibrary: skinsLib,
            vehicleSkins: indivSkins,
            selectedCallId: selCallId,
            selectedBaseId: selBaseId,
            selectedPlaceId: selPlaceId,
            previewRoute: prevRoute,
          } = propsRef.current;

          const activeIds = new Set<string>();

          // 1. Places (Schools, Hospitals, UPAs)
          for (const p of g.places ?? []) {
            const key = `place:${p.id}`;
            activeIds.add(key);
            const color = p.shelter ? '#ea580c' : p.kind === 'escola' ? '#7c3aed' : p.kind === 'upa' ? '#d97706' : '#0891b2';
            const label = p.shelter ? 'A' : p.kind === 'escola' ? 'E' : p.kind === 'upa' ? 'U' : 'H';
            const isSelected = selPlaceId === p.id;
            const titleText =
              p.kind === 'escola'
                ? `${p.name}${p.shelter ? ` · Abrigo (${Math.floor(p.free)}/${p.capacity})` : ''}`
                : `${p.name} · ${Math.floor(p.free)}/${p.capacity} leitos`;

            let mk = markersRef.current.get(key);
            if (!mk) {
              const d = document.createElement('div');
              d.className = 'mk place';
              d.addEventListener('click', ev => {
                ev.stopPropagation();
                propsRef.current.onSelectPlace(p.id);
              });
              mk = new maplibregl.Marker({ element: d }).setLngLat(p.pos).addTo(m);
              markersRef.current.set(key, mk);
            }
            const d = mk.getElement();
            if (d.textContent !== label) d.textContent = label;
            if (d.style.background !== color) d.style.background = color;
            if (d.title !== titleText) d.title = titleText;
            d.classList.toggle('mk-selected', isSelected);
            mk.setLngLat(p.pos);
          }

          // 2. Bases
          for (const b of g.bases) {
            const key = `base:${b.id}`;
            activeIds.add(key);
            const meta = AGENCIES[b.agency];
            const isSelected = selBaseId === b.id;

            let mk = markersRef.current.get(key);
            if (!mk) {
              const d = document.createElement('div');
              d.className = 'mk base';
              d.addEventListener('click', ev => {
                ev.stopPropagation();
                propsRef.current.onSelectBase(b.id);
              });
              mk = new maplibregl.Marker({ element: d }).setLngLat(b.pos).addTo(m);
              markersRef.current.set(key, mk);
            }
            const d = mk.getElement();
            const baseLabel = b.agency === 'AGUIA' ? 'H-AG' : b.id;
            if (d.textContent !== baseLabel) d.textContent = baseLabel;
            if (d.style.background !== meta.color) d.style.background = meta.color;
            d.style.borderColor = b.agency === 'AGUIA' ? '#67e8f9' : '';
            d.title = b.name ? `${b.name} (${b.id})` : `Base ${meta.name} (${b.id})`;
            d.classList.toggle('mk-selected', isSelected);
            mk.setLngLat(b.pos);
          }

          // 3. Vehicles (with native DOM <img> animated GIF / PNG / WebP skins!)
          const activeUf = propsRef.current.cityState || g.uf || '';
          for (const v of g.vehicles) {
            const key = `car:${v.id}`;
            activeIds.add(key);
            const resolved = resolveVehicleSkin(v, skinsLib, indivSkins, g.vehicles, activeUf);
            const src = resolved.imageUrl ?? '';
            const isEagle = v.agency === 'AGUIA';
            const isActive =
              v.status === 'deslocando' || v.status === 'no_local' || v.status === 'transportando';
            const isMaint = v.status === 'manutencao';

            // Offset parked vehicles slightly around base so they don't completely stack
            let lng = v.pos[0];
            let lat = v.pos[1];
            if (v.status === 'disponivel' || v.status === 'manutencao') {
              const siblings = g.vehicles.filter(
                s => s.base === v.base && (s.status === 'disponivel' || s.status === 'manutencao')
              );
              const idx = siblings.findIndex(s => s.id === v.id);
              const angle = (idx / Math.max(1, siblings.length)) * Math.PI * 2 + Math.PI / 4;
              lng += Math.cos(angle) * 0.00028;
              lat += Math.sin(angle) * 0.00022;
            }

            let mk = markersRef.current.get(key);
            if (!mk) {
              const d = document.createElement('div');
              d.className = 'mk car';
              d.addEventListener('click', ev => {
                ev.stopPropagation();
                if (v.call) {
                  propsRef.current.onSelectCall(v.call);
                } else {
                  propsRef.current.onSelectBase(v.base);
                }
              });
              mk = new maplibregl.Marker({ element: d }).setLngLat([lng, lat]).addTo(m);
              markersRef.current.set(key, mk);
            }

            const d = mk.getElement();
            if (d.dataset.skin !== src) {
              d.dataset.skin = src;
              if (src) {
                const img = document.createElement('img');
                img.src = src;
                img.alt = v.id;
                img.referrerPolicy = 'no-referrer';
                img.onerror = () => {
                  d.textContent = isEagle ? `✈${v.id}` : v.id;
                  d.classList.remove('skin');
                  d.style.background = resolved.body;
                };
                d.replaceChildren(img);
              } else {
                d.textContent = isEagle ? `✈${v.id}` : v.id;
              }
              d.classList.toggle('skin', !!src);
            } else if (!src) {
              const expectedLabel = isEagle ? `✈${v.id}` : v.id;
              if (d.textContent !== expectedLabel) d.textContent = expectedLabel;
            }
            d.style.background = src ? 'transparent' : resolved.body;
            d.style.borderColor = isEagle && !src ? '#67e8f9' : '';
            d.style.opacity = isMaint ? '0.6' : '1';
            d.classList.toggle('mk-active-car', isActive && !src);
            d.title = `${v.id} · ${v.vehicleType || AGENCIES[v.agency].short}${isEagle ? ' (Aéreo)' : ''} · ${resolved.name} · ${v.status}`;
            mk.setLngLat([lng, lat]);
          }

          // 4. Active Calls
          for (const c of g.calls) {
            if (c.done) continue;
            const key = `call:${c.id}`;
            activeIds.add(key);
            const hasRequest = Boolean(c.request);
            const isSelected = selCallId === c.id;
            const workPct = Math.round(((CALL_WORK_TOTAL - c.work) / CALL_WORK_TOTAL) * 100);
            const color = hasRequest
              ? '#d97706'
              : c.displaced
                ? '#0284c7'
                : c.priority === 'Crítica'
                  ? '#dc2626'
                  : c.priority === 'Alta'
                    ? '#ea580c'
                    : '#2563eb';
            const label = hasRequest ? `${c.id}?` : c.id;

            let mk = markersRef.current.get(key);
            if (!mk) {
              const d = document.createElement('div');
              d.className = 'mk call';
              const span = document.createElement('span');
              d.appendChild(span);
              d.addEventListener('click', ev => {
                ev.stopPropagation();
                propsRef.current.onSelectCall(c.id);
              });
              mk = new maplibregl.Marker({ element: d, anchor: 'bottom' }).setLngLat(c.pos).addTo(m);
              markersRef.current.set(key, mk);
            }
            const d = mk.getElement();
            const span = d.firstElementChild as HTMLElement | null;
            if (span && span.textContent !== label) span.textContent = label;
            d.style.background = color;
            d.classList.toggle('mk-selected', isSelected);
            d.classList.toggle('mk-request', hasRequest);
            d.title = `${c.id} · ${c.title} (${c.priority})${workPct > 0 ? ` · ${workPct}%` : ''}`;
            mk.setLngLat(c.pos);
          }

          // Remove stale markers
          markersRef.current.forEach((mk, key) => {
            if (!activeIds.has(key)) {
              mk.remove();
              markersRef.current.delete(key);
            }
          });

          // Update GeoJSON routes & flood zones at ~10Hz (plenty smooth & super light on GPU)
          if (mapLoadedRef.current && ts - lastGeoSync >= 100) {
            lastGeoSync = ts;

            const floodSrc = m.getSource('ops-floods') as maplibregl.GeoJSONSource | undefined;
            if (floodSrc) {
              const floodFeatures = g.calls
                .filter(c => !c.done && c.displaced)
                .map(c => ({
                  type: 'Feature' as const,
                  properties: { id: c.id },
                  geometry: {
                    type: 'Polygon' as const,
                    coordinates: [createCirclePolygon(c.pos, FLOOD_RADIUS_METERS)],
                  },
                }));
              floodSrc.setData({ type: 'FeatureCollection', features: floodFeatures });
            }

            const routeSrc = m.getSource('ops-routes') as maplibregl.GeoJSONSource | undefined;
            if (routeSrc) {
              const routeFeatures = g.vehicles
                .filter(v => v.path && v.path.length > 0)
                .map(v => {
                  const isReturning = v.status === 'retornando';
                  const isTransport = v.status === 'transportando';
                  return {
                    type: 'Feature' as const,
                    properties: {
                      color: isTransport ? '#fb7185' : AGENCIES[v.agency].color,
                      width: isReturning ? 2.2 : isTransport ? 4 : 3.5,
                      opacity: isReturning ? 0.45 : 0.9,
                    },
                    geometry: {
                      type: 'LineString' as const,
                      coordinates: [v.pos, ...(v.path ?? [])],
                    },
                  };
                });
              routeSrc.setData({ type: 'FeatureCollection', features: routeFeatures });
            }

            const prevSrc = m.getSource('ops-preview') as maplibregl.GeoJSONSource | undefined;
            if (prevSrc) {
              prevSrc.setData({
                type: 'FeatureCollection',
                features:
                  prevRoute && prevRoute.length > 1
                    ? [
                        {
                          type: 'Feature',
                          properties: {},
                          geometry: { type: 'LineString', coordinates: prevRoute },
                        },
                      ]
                    : [],
              });
            }
          }
        }

        rafId = requestAnimationFrame(syncFrame);
      };

      rafId = requestAnimationFrame(syncFrame);
      return () => {
        cancelAnimationFrame(rafId);
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('blur', onBlur);
      };
    }, [fallbackCanvas, gameRef]);

    if (fallbackCanvas) {
      return <TacticalMapCanvas ref={fallbackRef} {...props} />;
    }

    return (
      <div
        ref={containerRef}
        className="w-full h-full bg-[#0b1b33]"
        aria-label="Mapa tático interativo da cidade"
      />
    );
  }
);
