import React, { useEffect, useImperativeHandle, useRef } from 'react';
import { CityMap, snapToStreet } from './cities';
import {
  AGENCIES,
  Agency,
  Base,
  CALL_WORK_TOTAL,
  Call,
  FLOOD_RADIUS_METERS,
  Game,
  Place,
  Pos,
  SCHOOL_GUARD_DURATION,
  isFloodActive,
  resolveVehicleSkin,
} from './engine';
import { Skin } from './skins';

export interface MapEffectBurst {
  pos: Pos;
  color: string;
  label?: string;
  age: number;
  duration: number;
}

export interface TacticalMapHandle {
  panTo: (pos: Pos) => void;
  zoomBy: (factor: number) => void;
  resetView: () => void;
  spawnEffect: (pos: Pos, color: string, label?: string) => void;
  triggerShake: (intensity?: number) => void;
}

interface TacticalMapCanvasProps {
  cityMap: CityMap;
  gameRef: React.MutableRefObject<Game>;
  buildMode: Agency | null;
  selectedCallId: string | null;
  selectedBaseId: string | null;
  selectedPlaceId: string | null;
  hoveredCallId: string | null;
  previewRoute: Pos[] | null;
  skinLibrary: Skin[];
  tilt: boolean;
  isPaused: boolean;
  onMapClickEmpty: (pos: Pos, street: string) => void;
  onSelectCall: (callId: string) => void;
  onSelectBase: (baseId: string) => void;
  onSelectPlace: (placeId: string) => void;
}

interface Camera {
  lon: number;
  lat: number;
  targetLon: number;
  targetLat: number;
  scale: number; // pixels per meter
  targetScale: number;
  tiltFactor: number; // 0 = 2D top-down, 1 = 3D tilted view
}

export const TacticalMapCanvas = React.forwardRef<TacticalMapHandle, TacticalMapCanvasProps>(
  function TacticalMapCanvas(
    {
      cityMap,
      gameRef,
      buildMode,
      selectedCallId,
      selectedBaseId,
      selectedPlaceId,
      hoveredCallId,
      previewRoute,
      skinLibrary,
      tilt,
      isPaused,
      onMapClickEmpty,
      onSelectCall,
      onSelectBase,
      onSelectPlace,
    },
    ref
  ) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const cameraRef = useRef<Camera>({
      lon: cityMap.preset.center[0],
      lat: cityMap.preset.center[1],
      targetLon: cityMap.preset.center[0],
      targetLat: cityMap.preset.center[1],
      scale: 0.42,
      targetScale: 0.42,
      tiltFactor: tilt ? 1 : 0,
    });

    const propsRef = useRef({
      cityMap,
      buildMode,
      selectedCallId,
      selectedBaseId,
      selectedPlaceId,
      hoveredCallId,
      previewRoute,
      skinLibrary,
      tilt,
      isPaused,
      onMapClickEmpty,
      onSelectCall,
      onSelectBase,
      onSelectPlace,
    });
    propsRef.current = {
      cityMap,
      buildMode,
      selectedCallId,
      selectedBaseId,
      selectedPlaceId,
      hoveredCallId,
      previewRoute,
      skinLibrary,
      tilt,
      isPaused,
      onMapClickEmpty,
      onSelectCall,
      onSelectBase,
      onSelectPlace,
    };

    const effectsRef = useRef<MapEffectBurst[]>([]);
    const shakeRef = useRef(0);
    const pointerRef = useRef<{
      x: number;
      y: number;
      inside: boolean;
      dragging: boolean;
      moved: boolean;
      startX: number;
      startY: number;
      startLon: number;
      startLat: number;
    }>({
      x: 0,
      y: 0,
      inside: false,
      dragging: false,
      moved: false,
      startX: 0,
      startY: 0,
      startLon: 0,
      startLat: 0,
    });

    const heldKeysRef = useRef<Set<string>>(new Set());
    const headingsRef = useRef<Map<string, number>>(new Map());
    const prevPosRef = useRef<Map<string, Pos>>(new Map());
    const skinImagesRef = useRef<Map<string, HTMLImageElement>>(new Map());

    // Reset camera when city changes
    useEffect(() => {
      const c = cityMap.preset.center;
      cameraRef.current = {
        lon: c[0],
        lat: c[1],
        targetLon: c[0],
        targetLat: c[1],
        scale: 0.42,
        targetScale: 0.42,
        tiltFactor: propsRef.current.tilt ? 1 : 0,
      };
      effectsRef.current = [];
      headingsRef.current.clear();
      prevPosRef.current.clear();
    }, [cityMap]);

    useImperativeHandle(ref, () => ({
      panTo(pos: Pos) {
        cameraRef.current.targetLon = pos[0];
        cameraRef.current.targetLat = pos[1];
      },
      zoomBy(factor: number) {
        cameraRef.current.targetScale = Math.max(
          0.24,
          Math.min(1.45, cameraRef.current.targetScale * factor)
        );
      },
      resetView() {
        const c = propsRef.current.cityMap.preset.center;
        cameraRef.current.targetLon = c[0];
        cameraRef.current.targetLat = c[1];
        cameraRef.current.targetScale = 0.42;
      },
      spawnEffect(pos: Pos, color: string, label?: string) {
        effectsRef.current.push({ pos: [...pos], color, label, age: 0, duration: 1.65 });
        if (effectsRef.current.length > 24) effectsRef.current.shift();
      },
      triggerShake(intensity = 5) {
        shakeRef.current = Math.max(shakeRef.current, intensity);
      },
    }));

    // Coordinate conversions (with smooth 3D pitch foreshortening)
    const project = (pos: Pos, width: number, height: number, cam: Camera, shakeX = 0, shakeY = 0): [number, number] => {
      const cosLat = Math.cos((cam.lat * Math.PI) / 180);
      const yScale = 1 - cam.tiltFactor * 0.42;
      const dxMeters = (pos[0] - cam.lon) * 111320 * cosLat;
      const dyMeters = (pos[1] - cam.lat) * 111320;
      return [
        width / 2 + dxMeters * cam.scale + shakeX,
        height / 2 - dyMeters * cam.scale * yScale + shakeY,
      ];
    };

    const unproject = (sx: number, sy: number, width: number, height: number, cam: Camera): Pos => {
      const cosLat = Math.cos((cam.lat * Math.PI) / 180);
      const yScale = 1 - cam.tiltFactor * 0.42;
      const dxMeters = (sx - width / 2) / cam.scale;
      const dyMeters = -(sy - height / 2) / (cam.scale * yScale);
      return [
        cam.lon + dxMeters / (111320 * cosLat),
        cam.lat + dyMeters / 111320,
      ];
    };

    // Keyboard pan + clear on window blur
    useEffect(() => {
      const panKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
        if (panKeys.has(e.code)) {
          heldKeysRef.current.add(e.code);
        }
      };
      const onKeyUp = (e: KeyboardEvent) => {
        heldKeysRef.current.delete(e.code);
      };
      const onBlur = () => {
        heldKeysRef.current.clear();
        pointerRef.current.dragging = false;
      };
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      window.addEventListener('blur', onBlur);
      return () => {
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('blur', onBlur);
      };
    }, []);

    // Pointer & Wheel Handlers
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const onPointerDown = (e: PointerEvent) => {
        if (e.button !== 0) return;
        const rect = canvas.getBoundingClientRect();
        pointerRef.current.dragging = true;
        pointerRef.current.moved = false;
        pointerRef.current.startX = e.clientX - rect.left;
        pointerRef.current.startY = e.clientY - rect.top;
        pointerRef.current.x = pointerRef.current.startX;
        pointerRef.current.y = pointerRef.current.startY;
        pointerRef.current.startLon = cameraRef.current.targetLon;
        pointerRef.current.startLat = cameraRef.current.targetLat;
        canvas.setPointerCapture(e.pointerId);
      };

      const onPointerMove = (e: PointerEvent) => {
        const rect = canvas.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        pointerRef.current.x = x;
        pointerRef.current.y = y;
        pointerRef.current.inside = true;

        if (!pointerRef.current.dragging) return;
        const dx = x - pointerRef.current.startX;
        const dy = y - pointerRef.current.startY;
        if (Math.hypot(dx, dy) > 5) {
          pointerRef.current.moved = true;
        }
        if (pointerRef.current.moved) {
          const cam = cameraRef.current;
          const cosLat = Math.cos((cam.lat * Math.PI) / 180);
          const yScale = 1 - cam.tiltFactor * 0.42;
          const dLon = -(dx / cam.scale) / (111320 * cosLat);
          const dLat = (dy / (cam.scale * yScale)) / 111320;
          cam.targetLon = pointerRef.current.startLon + dLon;
          cam.targetLat = pointerRef.current.startLat + dLat;
          cam.lon = cam.targetLon;
          cam.lat = cam.targetLat;
        }
      };

      const onPointerUp = (e: PointerEvent) => {
        if (!pointerRef.current.dragging) return;
        pointerRef.current.dragging = false;
        if (canvas.hasPointerCapture(e.pointerId)) {
          canvas.releasePointerCapture(e.pointerId);
        }
        if (pointerRef.current.moved) return;

        const rect = canvas.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        const {
          cityMap: map,
          buildMode: bm,
          onMapClickEmpty: onEmpty,
          onSelectCall: selCall,
          onSelectBase: selBase,
          onSelectPlace: selPlace,
        } = propsRef.current;
        const cam = cameraRef.current;

        // If building a base, click immediately places snapped to nearest street
        if (bm) {
          const rawPos = unproject(x, y, rect.width, rect.height, cam);
          const snapped = snapToStreet(map, rawPos);
          onEmpty(snapped.pos, snapped.street);
          return;
        }

        // Hit-test active calls first (highest priority interactive markers)
        const game = gameRef.current;
        let hitCall: Call | null = null;
        let bestCallDist = 28;
        for (const call of game.calls) {
          if (call.done) continue;
          const [cx, cy] = project(call.pos, rect.width, rect.height, cam);
          const d = Math.hypot(cx - x, cy - y);
          if (d < bestCallDist) {
            bestCallDist = d;
            hitCall = call;
          }
        }
        if (hitCall) {
          selCall(hitCall.id);
          return;
        }

        // Hit-test bases
        let hitBase: Base | null = null;
        let bestBaseDist = 26;
        for (const base of game.bases) {
          const [bx, by] = project(base.pos, rect.width, rect.height, cam);
          const d = Math.hypot(bx - x, by - y);
          if (d < bestBaseDist) {
            bestBaseDist = d;
            hitBase = base;
          }
        }
        if (hitBase) {
          selBase(hitBase.id);
          return;
        }

        // Hit-test public places (hospitals, UPAs, schools)
        let hitPlace: Place | null = null;
        let bestPlaceDist = 24;
        for (const place of game.places ?? []) {
          const [px, py] = project(place.pos, rect.width, rect.height, cam);
          const d = Math.hypot(px - x, py - y);
          if (d < bestPlaceDist) {
            bestPlaceDist = d;
            hitPlace = place;
          }
        }
        if (hitPlace) {
          selPlace(hitPlace.id);
          return;
        }

        // Empty map click clears selection
        const rawPos = unproject(x, y, rect.width, rect.height, cam);
        const snapped = snapToStreet(map, rawPos);
        onEmpty(snapped.pos, snapped.street);
      };

      const onPointerLeave = () => {
        pointerRef.current.inside = false;
      };

      const onWheel = (e: WheelEvent) => {
        e.preventDefault();
        const rect = canvas.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        const cam = cameraRef.current;
        const before = unproject(mx, my, rect.width, rect.height, cam);
        const zoomFactor = e.deltaY < 0 ? 1.14 : 0.88;
        const nextScale = Math.max(0.24, Math.min(1.45, cam.targetScale * zoomFactor));
        cam.targetScale = nextScale;
        cam.scale = nextScale;
        const after = unproject(mx, my, rect.width, rect.height, cam);
        cam.targetLon += before[0] - after[0];
        cam.targetLat += before[1] - after[1];
        cam.lon = cam.targetLon;
        cam.lat = cam.targetLat;
      };

      canvas.addEventListener('pointerdown', onPointerDown);
      canvas.addEventListener('pointermove', onPointerMove);
      canvas.addEventListener('pointerup', onPointerUp);
      canvas.addEventListener('pointerleave', onPointerLeave);
      canvas.addEventListener('wheel', onWheel, { passive: false });

      return () => {
        canvas.removeEventListener('pointerdown', onPointerDown);
        canvas.removeEventListener('pointermove', onPointerMove);
        canvas.removeEventListener('pointerup', onPointerUp);
        canvas.removeEventListener('pointerleave', onPointerLeave);
        canvas.removeEventListener('wheel', onWheel);
      };
    }, [gameRef]);

    // Dedicated 60fps Canvas Render Loop
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      let rafId = 0;
      let lastTs = performance.now();

      const draw = (ts: number) => {
        const dt = Math.min((ts - lastTs) / 1000, 0.05);
        lastTs = ts;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const width = canvas.clientWidth;
        const height = canvas.clientHeight;
        if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
          canvas.width = Math.round(width * dpr);
          canvas.height = Math.round(height * dpr);
        }

        const cam = cameraRef.current;
        const {
          cityMap: map,
          buildMode: bm,
          selectedCallId: selCallId,
          selectedBaseId: selBaseId,
          selectedPlaceId: selPlaceId,
          hoveredCallId: hovCallId,
          previewRoute: prevRoute,
          skinLibrary: skinsLib,
        } = propsRef.current;

        // Keyboard smooth pan
        const keys = heldKeysRef.current;
        const panMetersPerSec = 520 / Math.max(0.3, cam.scale);
        const cosLat = Math.cos((cam.lat * Math.PI) / 180);
        if (keys.has('KeyW') || keys.has('ArrowUp')) cam.targetLat += (panMetersPerSec * dt) / 111320;
        if (keys.has('KeyS') || keys.has('ArrowDown')) cam.targetLat -= (panMetersPerSec * dt) / 111320;
        if (keys.has('KeyD') || keys.has('ArrowRight'))
          cam.targetLon += (panMetersPerSec * dt) / (111320 * cosLat);
        if (keys.has('KeyA') || keys.has('ArrowLeft'))
          cam.targetLon -= (panMetersPerSec * dt) / (111320 * cosLat);

        // Clamp camera reasonably around city bounds
        const padLon = 0.015;
        const padLat = 0.012;
        cam.targetLon = Math.max(map.bounds.minLon - padLon, Math.min(map.bounds.maxLon + padLon, cam.targetLon));
        cam.targetLat = Math.max(map.bounds.minLat - padLat, Math.min(map.bounds.maxLat + padLat, cam.targetLat));

        // Smooth camera interpolation
        const lerp = 1 - Math.exp(-12 * dt);
        const tiltLerp = 1 - Math.exp(-10 * dt);
        cam.lon += (cam.targetLon - cam.lon) * lerp;
        cam.lat += (cam.targetLat - cam.lat) * lerp;
        cam.scale += (cam.targetScale - cam.scale) * lerp;
        cam.tiltFactor += ((propsRef.current.tilt ? 1 : 0) - cam.tiltFactor) * tiltLerp;
        if (Math.abs(cam.tiltFactor) < 0.001) cam.tiltFactor = 0;
        if (Math.abs(1 - cam.tiltFactor) < 0.001) cam.tiltFactor = 1;
        const yScale = 1 - cam.tiltFactor * 0.42;
        const zoomFactor = Math.max(0.65, Math.min(2.2, cam.scale / 0.42));

        // Micro camera shake decay
        let shakeX = 0;
        let shakeY = 0;
        if (shakeRef.current > 0.08) {
          shakeX = (Math.random() - 0.5) * 2 * shakeRef.current;
          shakeY = (Math.random() - 0.5) * 2 * shakeRef.current;
          shakeRef.current *= Math.exp(-10 * dt);
        } else {
          shakeRef.current = 0;
        }

        ctx.save();
        ctx.scale(dpr, dpr);

        // 1. Base cartographic background
        ctx.fillStyle = '#0b111a';
        ctx.fillRect(0, 0, width, height);

        // Subtle tactical coordinate grid (every 500m)
        const gridStepPx = 500 * cam.scale;
        const gridStepY = gridStepPx * yScale;
        if (gridStepPx > 32) {
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.04)';
          ctx.lineWidth = 1;
          const [ox, oy] = project(map.preset.center, width, height, cam, shakeX, shakeY);
          const startX = ((ox % gridStepPx) + gridStepPx) % gridStepPx;
          const startY = ((oy % gridStepY) + gridStepY) % gridStepY;
          ctx.beginPath();
          for (let x = startX; x < width; x += gridStepPx) {
            ctx.moveTo(x, 0);
            ctx.lineTo(x, height);
          }
          for (let y = startY; y < height; y += gridStepY) {
            ctx.moveTo(0, y);
            ctx.lineTo(width, y);
          }
          ctx.stroke();
        }

        // 2. Parks & water (ground plane)
        for (const poly of map.polygons) {
          if (poly.kind === 'block') continue;
          ctx.beginPath();
          poly.points.forEach((p, idx) => {
            const [sx, sy] = project(p, width, height, cam, shakeX, shakeY);
            if (idx === 0) ctx.moveTo(sx, sy);
            else ctx.lineTo(sx, sy);
          });
          ctx.closePath();

          if (poly.kind === 'park') {
            ctx.fillStyle = '#0d221c';
            ctx.fill();
            ctx.strokeStyle = 'rgba(16, 185, 129, 0.16)';
            ctx.lineWidth = 1;
            ctx.stroke();
          } else if (poly.kind === 'water') {
            ctx.fillStyle = '#0a1c30';
            ctx.fill();
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.18)';
            ctx.lineWidth = 1.2;
            ctx.stroke();
          }
        }

        // 2.5 City blocks (flat in 2D, 3D architectural extrusions in tilted view)
        if (cam.tiltFactor <= 0.015) {
          for (const poly of map.polygons) {
            if (poly.kind !== 'block') continue;
            ctx.beginPath();
            poly.points.forEach((p, idx) => {
              const [sx, sy] = project(p, width, height, cam, shakeX, shakeY);
              if (idx === 0) ctx.moveTo(sx, sy);
              else ctx.lineTo(sx, sy);
            });
            ctx.closePath();
            ctx.fillStyle = '#101826';
            ctx.fill();
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.05)';
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        } else {
          // Sort blocks north-to-south (descending lat) for clean 3D painter's order
          const blocks3D: { pts: [number, number][]; avgLat: number; h: number }[] = [];
          for (let bIdx = 0; bIdx < map.polygons.length; bIdx++) {
            const poly = map.polygons[bIdx];
            if (poly.kind !== 'block' || poly.points.length < 3) continue;
            let sumLat = 0;
            let sumLon = 0;
            let minX = Infinity;
            let maxX = -Infinity;
            let minY = Infinity;
            let maxY = -Infinity;
            const pts: [number, number][] = poly.points.map(p => {
              sumLon += p[0];
              sumLat += p[1];
              const pt = project(p, width, height, cam, shakeX, shakeY);
              if (pt[0] < minX) minX = pt[0];
              if (pt[0] > maxX) maxX = pt[0];
              if (pt[1] < minY) minY = pt[1];
              if (pt[1] > maxY) maxY = pt[1];
              return pt;
            });
            if (maxX < -40 || minX > width + 40 || maxY < -40 || minY > height + 60) continue;
            const avgLat = sumLat / poly.points.length;
            const avgLon = sumLon / poly.points.length;
            const seed = Math.abs(Math.round(avgLon * 17311 + avgLat * 13177 + bIdx * 19));
            const h = (7 + (seed % 19)) * cam.tiltFactor * zoomFactor;
            blocks3D.push({ pts, avgLat, h });
          }

          blocks3D.sort((a, b) => b.avgLat - a.avgLat);

          for (const b of blocks3D) {
            const { pts, h } = b;
            // Side extrusion faces
            for (let i = 0; i < pts.length; i++) {
              const a = pts[i];
              const c = pts[(i + 1) % pts.length];
              ctx.beginPath();
              ctx.moveTo(a[0], a[1]);
              ctx.lineTo(c[0], c[1]);
              ctx.lineTo(c[0], c[1] - h);
              ctx.lineTo(a[0], a[1] - h);
              ctx.closePath();
              const isHoriz = Math.abs(c[0] - a[0]) >= Math.abs(c[1] - a[1]);
              ctx.fillStyle = isHoriz ? '#122036' : '#0b1424';
              ctx.fill();
            }

            // Elevated rooftop cap
            ctx.beginPath();
            pts.forEach((pt, idx) => {
              if (idx === 0) ctx.moveTo(pt[0], pt[1] - h);
              else ctx.lineTo(pt[0], pt[1] - h);
            });
            ctx.closePath();
            ctx.fillStyle = '#182841';
            ctx.fill();
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        }

        // 3. Road network layered by tier
        const drawRoadTier = (tier: 'street' | 'avenue' | 'arterial', color: string, widthPx: number) => {
          ctx.strokeStyle = color;
          ctx.lineWidth = widthPx;
          ctx.lineCap = 'round';
          ctx.beginPath();
          for (const edge of map.edges) {
            if (edge.tier !== tier) continue;
            const [ax, ay] = project(map.nodes[edge.a].pos, width, height, cam, shakeX, shakeY);
            const [bx, by] = project(map.nodes[edge.b].pos, width, height, cam, shakeX, shakeY);
            ctx.moveTo(ax, ay);
            ctx.lineTo(bx, by);
          }
          ctx.stroke();
        };

        drawRoadTier('street', '#192536', 2.2 * zoomFactor);
        drawRoadTier('avenue', '#23344b', 4.0 * zoomFactor);
        drawRoadTier('arterial', '#314764', 6.4 * zoomFactor);

        // Subtle arterial center dashed stripe at mid/high zoom
        if (cam.scale >= 0.48) {
          ctx.save();
          ctx.strokeStyle = 'rgba(226, 232, 240, 0.12)';
          ctx.lineWidth = 1;
          ctx.setLineDash([7, 9]);
          ctx.beginPath();
          for (const edge of map.edges) {
            if (edge.tier !== 'arterial') continue;
            const [ax, ay] = project(map.nodes[edge.a].pos, width, height, cam, shakeX, shakeY);
            const [bx, by] = project(map.nodes[edge.b].pos, width, height, cam, shakeX, shakeY);
            ctx.moveTo(ax, ay);
            ctx.lineTo(bx, by);
          }
          ctx.stroke();
          ctx.restore();
        }

        // 4. Landmarks & deduplicated street labels
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (const lm of map.landmarks) {
          const [lx, ly] = project(lm.pos, width, height, cam, shakeX, shakeY);
          if (lx < -80 || lx > width + 80 || ly < -40 || ly > height + 40) continue;
          if (lm.kind === 'district') {
            ctx.font = '600 11px "IBM Plex Sans", sans-serif';
            ctx.fillStyle = 'rgba(148, 163, 184, 0.28)';
            ctx.fillText(lm.name.toUpperCase(), lx, ly);
          } else if (lm.kind === 'park') {
            ctx.font = '500 10px "IBM Plex Sans", sans-serif';
            ctx.fillStyle = 'rgba(52, 211, 153, 0.42)';
            ctx.fillText(lm.name, lx, ly);
          } else {
            ctx.font = '500 10px "IBM Plex Sans", sans-serif';
            ctx.fillStyle = 'rgba(56, 189, 248, 0.42)';
            ctx.fillText(lm.name, lx, ly);
          }
        }

        if (cam.scale >= 0.36) {
          const labeledStreets = new Set<string>();
          ctx.font = '500 10px "IBM Plex Sans", sans-serif';
          for (let i = 0; i < map.edges.length; i++) {
            const edge = map.edges[i];
            if (edge.tier === 'street' && cam.scale < 0.72) continue;
            if (edge.tier === 'avenue' && cam.scale < 0.46) continue;
            if (labeledStreets.has(edge.street)) continue;

            const [ax, ay] = project(map.nodes[edge.a].pos, width, height, cam, shakeX, shakeY);
            const [bx, by] = project(map.nodes[edge.b].pos, width, height, cam, shakeX, shakeY);
            const mx = (ax + bx) / 2;
            const my = (ay + by) / 2;
            if (mx < 80 || mx > width - 80 || my < 80 || my > height - 80) continue;
            const segLen = Math.hypot(bx - ax, by - ay);
            if (segLen < 68) continue;

            labeledStreets.add(edge.street);
            let angle = Math.atan2(by - ay, bx - ax);
            if (angle > Math.PI / 2 || angle < -Math.PI / 2) angle += Math.PI;

            ctx.save();
            ctx.translate(mx, my);
            ctx.rotate(angle);
            ctx.fillStyle = 'rgba(11, 17, 26, 0.72)';
            const tw = ctx.measureText(edge.street).width;
            ctx.fillRect(-tw / 2 - 4, -7, tw + 8, 14);
            ctx.fillStyle = edge.tier === 'arterial' ? 'rgba(203, 213, 225, 0.62)' : 'rgba(148, 163, 184, 0.45)';
            ctx.fillText(edge.street, 0, 0.5);
            ctx.restore();
          }
        }

        const game = gameRef.current;
        const nowSec = ts / 1000;

        // 4.5 Flooded 400m Slowdown Zones
        for (const call of game.calls) {
          if (call.done || !call.displaced) continue;
          const [fx, fy] = project(call.pos, width, height, cam, shakeX, shakeY);
          const floodR = FLOOD_RADIUS_METERS * cam.scale;
          const floodRY = floodR * yScale;

          ctx.save();
          ctx.beginPath();
          ctx.ellipse(fx, fy, floodR, floodRY, 0, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(14, 165, 233, 0.13)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
          ctx.lineWidth = 1.5;
          ctx.setLineDash([6, 6]);
          ctx.lineDashOffset = -nowSec * 14;
          ctx.stroke();
          ctx.setLineDash([]);

          // Expanding water ripple inside flood zone
          const ripplePhase = (nowSec * 0.45 + call.openedAt * 0.01) % 1;
          const rippleMult = 0.2 + ripplePhase * 0.8;
          ctx.beginPath();
          ctx.ellipse(fx, fy, floodR * rippleMult, floodRY * rippleMult, 0, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
          ctx.globalAlpha = 1 - ripplePhase;
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.globalAlpha = 1;

          if (floodR > 64) {
            ctx.font = '600 9.5px "JetBrains Mono", monospace';
            ctx.textAlign = 'center';
            ctx.fillStyle = 'rgba(125, 211, 252, 0.85)';
            ctx.fillText(`Alagamento · ${call.displaced} desalojados · 40% vel.`, fx, fy + floodRY - 12);
          }
          ctx.restore();
        }

        // 5. Preview route (on hover dispatch)
        if (prevRoute && prevRoute.length > 1) {
          ctx.save();
          ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
          ctx.lineWidth = 2.5;
          ctx.setLineDash([6, 6]);
          ctx.lineDashOffset = -nowSec * 28;
          ctx.beginPath();
          prevRoute.forEach((p, idx) => {
            const [sx, sy] = project(p, width, height, cam, shakeX, shakeY);
            if (idx === 0) ctx.moveTo(sx, sy);
            else ctx.lineTo(sx, sy);
          });
          ctx.stroke();
          ctx.restore();
        }

        // 6. Active vehicle routes
        for (const v of game.vehicles) {
          if (!v.path || v.path.length === 0) continue;
          const isReturning = v.status === 'retornando';
          const isTransporting = v.status === 'transportando';
          const color = isTransporting ? '#fb7185' : AGENCIES[v.agency].color;
          ctx.save();
          ctx.strokeStyle = isReturning ? `${color}44` : isTransporting ? '#fb7185dd' : `${color}bb`;
          ctx.lineWidth = isReturning ? 1.8 : isTransporting ? 3.1 : 2.8;
          ctx.setLineDash(isReturning ? [4, 6] : isTransporting ? [10, 5] : [8, 6]);
          ctx.lineDashOffset = -nowSec * (isReturning ? 14 : isTransporting ? 42 : 34);
          ctx.beginPath();
          const [vx, vy] = project(v.pos, width, height, cam, shakeX, shakeY);
          ctx.moveTo(vx, vy);
          for (const pt of v.path) {
            const [px, py] = project(pt, width, height, cam, shakeX, shakeY);
            ctx.lineTo(px, py);
          }
          ctx.stroke();
          ctx.restore();
        }

        // 6.5 Public Places (Hospitals, UPAs, Schools)
        for (const place of game.places ?? []) {
          const [px, py] = project(place.pos, width, height, cam, shakeX, shakeY);
          const isSelected = selPlaceId === place.id;
          const freeBeds = Math.floor(place.free);

          ctx.save();
          ctx.translate(px, py);

          if (place.kind === 'hospital' || place.kind === 'upa') {
            const isHosp = place.kind === 'hospital';
            const borderCol = freeBeds === 0 ? '#ef4444' : isHosp ? '#fb7185' : '#fbbf24';
            const box = isSelected ? 13.5 : 11.5;

            if (isSelected) {
              ctx.beginPath();
              ctx.arc(0, 0, 20, 0, Math.PI * 2);
              ctx.strokeStyle = '#ffffff';
              ctx.lineWidth = 1.6;
              ctx.stroke();
            }

            ctx.fillStyle = '#0f172a';
            ctx.beginPath();
            ctx.roundRect(-box, -box, box * 2, box * 2, 4);
            ctx.fill();
            ctx.strokeStyle = isSelected ? '#ffffff' : borderCol;
            ctx.lineWidth = isSelected ? 2 : 1.6;
            ctx.stroke();

            if (isHosp) {
              // Crisp medical cross
              ctx.fillStyle = borderCol;
              ctx.fillRect(-2, -6, 4, 12);
              ctx.fillRect(-6, -2, 12, 4);
            } else {
              ctx.fillStyle = borderCol;
              ctx.font = '700 8px "JetBrains Mono", monospace';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText('UPA', 0, 0.5);
            }

            // Live bed count strip underneath
            const bedTag = `${freeBeds}/${place.capacity}`;
            ctx.font = '600 8.5px "JetBrains Mono", monospace';
            const bw = ctx.measureText(bedTag).width;
            ctx.fillStyle = 'rgba(11, 17, 26, 0.85)';
            ctx.fillRect(-bw / 2 - 4, box + 2, bw + 8, 12);
            ctx.fillStyle = freeBeds === 0 ? '#f87171' : '#cbd5e1';
            ctx.fillText(bedTag, 0, box + 8);
          } else {
            // School marker (or open emergency Shelter) + active guard progress ring
            const guardUnit = game.vehicles.find(v => v.school === place.id);
            const isGuarding = guardUnit && guardUnit.status === 'no_local' && guardUnit.until !== undefined;
            const isShelter = Boolean(place.shelter);
            const accent = isShelter ? '#f97316' : guardUnit ? '#14b8a6' : '#64748b';
            const box = isSelected ? 13.5 : isShelter ? 12 : 11;

            if (isSelected) {
              ctx.beginPath();
              ctx.arc(0, 0, 20, 0, Math.PI * 2);
              ctx.strokeStyle = '#ffffff';
              ctx.lineWidth = 1.6;
              ctx.stroke();
            }

            ctx.fillStyle = '#0f172a';
            ctx.beginPath();
            ctx.roundRect(-box, -box, box * 2, box * 2, 4);
            ctx.fill();
            ctx.strokeStyle = isSelected ? '#ffffff' : accent;
            ctx.lineWidth = isSelected ? 2 : isShelter ? 1.8 : 1.5;
            ctx.stroke();

            // Active school protection countdown arc
            if (isGuarding && guardUnit.until !== undefined) {
              const remaining = Math.max(0, guardUnit.until - game.time);
              const pct = 1 - Math.min(1, remaining / SCHOOL_GUARD_DURATION);
              ctx.beginPath();
              ctx.arc(0, 0, 16, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
              ctx.strokeStyle = '#14b8a6';
              ctx.lineWidth = 2.6;
              ctx.stroke();
            }

            ctx.fillStyle = isShelter ? '#fb923c' : guardUnit ? '#2dd4bf' : '#94a3b8';
            ctx.font = '700 8px "JetBrains Mono", monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(isShelter ? 'ABR' : 'ESC', 0, 0.5);

            // Live shelter vacancies strip underneath when shelter is open
            if (isShelter) {
              const vacTag = `${freeBeds}/${place.capacity}`;
              ctx.font = '600 8.5px "JetBrains Mono", monospace';
              const vw = ctx.measureText(vacTag).width;
              ctx.fillStyle = 'rgba(11, 17, 26, 0.88)';
              ctx.fillRect(-vw / 2 - 4, box + 2, vw + 8, 12);
              ctx.fillStyle = freeBeds === 0 ? '#f87171' : '#fdba74';
              ctx.fillText(vacTag, 0, box + 8);
            }
          }

          // Place name label when selected or zoomed in
          if (isSelected || cam.scale >= 0.56) {
            ctx.font = '500 9.5px "Plus Jakarta Sans", sans-serif';
            const nw = ctx.measureText(place.name).width;
            ctx.fillStyle = 'rgba(11, 17, 26, 0.88)';
            ctx.fillRect(-nw / 2 - 5, -28, nw + 10, 14);
            ctx.fillStyle = '#e2e8f0';
            ctx.fillText(place.name, 0, -21);
          }

          ctx.restore();
        }

        // 7. Bases
        for (const base of game.bases) {
          const [bx, by] = project(base.pos, width, height, cam, shakeX, shakeY);
          const agencyMeta = AGENCIES[base.agency];
          const isSelected = selBaseId === base.id;
          const fleet = game.vehicles.filter(v => v.base === base.id);
          const availCount = fleet.filter(v => v.status === 'disponivel').length;

          // Subtle coverage ring when selected
          if (isSelected) {
            const covR = 650 * cam.scale;
            ctx.beginPath();
            ctx.arc(bx, by, covR, 0, Math.PI * 2);
            ctx.fillStyle = `${agencyMeta.color}12`;
            ctx.fill();
            ctx.strokeStyle = `${agencyMeta.color}55`;
            ctx.lineWidth = 1.2;
            ctx.stroke();
          }

          // Hexagonal station pad
          const r = isSelected ? 17 : 14.5;
          ctx.save();
          ctx.translate(bx, by);
          ctx.beginPath();
          for (let i = 0; i < 6; i++) {
            const a = (Math.PI / 3) * i - Math.PI / 6;
            const hx = Math.cos(a) * r;
            const hy = Math.sin(a) * r;
            if (i === 0) ctx.moveTo(hx, hy);
            else ctx.lineTo(hx, hy);
          }
          ctx.closePath();
          ctx.fillStyle = '#0f172a';
          ctx.fill();
          ctx.strokeStyle = isSelected ? '#ffffff' : agencyMeta.color;
          ctx.lineWidth = isSelected ? 2.5 : 2;
          ctx.stroke();

          // Inner agency diamond/core
          ctx.fillStyle = agencyMeta.color;
          ctx.font = '700 9.5px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(agencyMeta.short, 0, 0.5);

          // Fleet slots bar below base
          const pipW = 5;
          const pipGap = 3;
          const totalW = fleet.length * pipW + (fleet.length - 1) * pipGap;
          for (let i = 0; i < fleet.length; i++) {
            const px = -totalW / 2 + i * (pipW + pipGap);
            ctx.fillStyle = i < availCount ? agencyMeta.color : 'rgba(148, 163, 184, 0.28)';
            ctx.fillRect(px, r + 4, pipW, 3);
          }
          ctx.restore();
        }

        // 8. Emergency Calls
        for (const call of game.calls) {
          if (call.done) continue;
          const [cx, cy] = project(call.pos, width, height, cam, shakeX, shakeY);
          const isSelected = selCallId === call.id || hovCallId === call.id;
          const hasRequest = Boolean(call.request);
          const pColor = hasRequest
            ? '#f59e0b'
            : call.priority === 'Crítica'
              ? '#ef4444'
              : call.priority === 'Alta'
                ? '#f59e0b'
                : '#38bdf8';

          // Expanding radar pulse ring
          const pulseSpeed = hasRequest
            ? 2.1
            : call.priority === 'Crítica'
              ? 1.7
              : call.priority === 'Alta'
                ? 1.15
                : 0.8;
          const phase = (nowSec * pulseSpeed + call.openedAt * 0.01) % 1;
          const ringR = 14 + phase * (hasRequest || call.priority === 'Crítica' ? 32 : 22);
          ctx.beginPath();
          ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
          ctx.strokeStyle = pColor;
          ctx.globalAlpha = (1 - phase) * (hasRequest ? 0.72 : 0.55);
          ctx.lineWidth = hasRequest || call.priority === 'Crítica' ? 2.4 : 1.5;
          ctx.stroke();
          ctx.globalAlpha = 1;

          // Selection halo
          if (isSelected) {
            ctx.beginPath();
            ctx.arc(cx, cy, 22, 0, Math.PI * 2);
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.8;
            ctx.stroke();
          }

          // Call beacon core
          ctx.beginPath();
          ctx.arc(cx, cy, 13, 0, Math.PI * 2);
          ctx.fillStyle = hasRequest ? '#231607' : '#0f172a';
          ctx.fill();
          ctx.strokeStyle = pColor;
          ctx.lineWidth = hasRequest ? 2.6 : 2.2;
          ctx.stroke();

          // Work progress ring
          const workProgress = 1 - Math.max(0, call.work) / CALL_WORK_TOTAL;
          if (workProgress > 0.005) {
            ctx.beginPath();
            ctx.arc(cx, cy, 16.5, -Math.PI / 2, -Math.PI / 2 + workProgress * Math.PI * 2);
            ctx.strokeStyle = '#10b981';
            ctx.lineWidth = 3;
            ctx.stroke();
          }

          // Exclamation, Radio '?' or priority symbol inside beacon
          ctx.fillStyle = hasRequest ? '#fbbf24' : workProgress > 0.005 ? '#10b981' : pColor;
          ctx.font = '700 12px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(
            hasRequest
              ? '?'
              : call.priority === 'Crítica'
                ? '!'
                : call.priority === 'Alta'
                  ? '▲'
                  : '●',
            cx,
            cy + 0.5
          );

          // Compact call ID & needed agency dots below beacon
          ctx.font = '600 9.5px "JetBrains Mono", monospace';
          const tag = hasRequest
            ? `${call.id} · APOIO ${AGENCIES[call.request!.agency].short}?`
            : `${call.id} · ${call.needs.map(n => AGENCIES[n].short).join('+')}`;
          const tw = ctx.measureText(tag).width;
          ctx.fillStyle = hasRequest ? 'rgba(35, 22, 7, 0.94)' : 'rgba(11, 17, 26, 0.86)';
          ctx.fillRect(cx - tw / 2 - 5, cy + 17, tw + 10, 15);
          ctx.strokeStyle = hasRequest ? '#f59e0b' : `${pColor}55`;
          ctx.lineWidth = hasRequest ? 1.3 : 1;
          ctx.strokeRect(cx - tw / 2 - 5, cy + 17, tw + 10, 15);
          ctx.fillStyle = hasRequest ? '#fde68a' : '#e2e8f0';
          ctx.fillText(tag, cx, cy + 24.5);
        }

        // 9. Vehicles (oriented along travel path with flashing lightbars!)
        for (const v of game.vehicles) {
          const prev = prevPosRef.current.get(v.id);
          let heading = headingsRef.current.get(v.id) ?? 0;
          if (v.path && v.path.length > 0) {
            const [vx, vy] = project(v.pos, width, height, cam, shakeX, shakeY);
            const [nx, ny] = project(v.path[0], width, height, cam, shakeX, shakeY);
            if (Math.hypot(nx - vx, ny - vy) > 0.5) {
              heading = Math.atan2(ny - vy, nx - vx);
              headingsRef.current.set(v.id, heading);
            }
          } else if (prev && (prev[0] !== v.pos[0] || prev[1] !== v.pos[1])) {
            const [px, py] = project(prev, width, height, cam, shakeX, shakeY);
            const [vx, vy] = project(v.pos, width, height, cam, shakeX, shakeY);
            if (Math.hypot(vx - px, vy - py) > 0.3) {
              heading = Math.atan2(vy - py, vx - px);
              headingsRef.current.set(v.id, heading);
            }
          }
          prevPosRef.current.set(v.id, [...v.pos]);

          // Offset parked vehicles slightly around base so they remain visible when zoomed in
          let [vx, vy] = project(v.pos, width, height, cam, shakeX, shakeY);
          const isParked = v.status === 'disponivel' || v.status === 'manutencao';
          if (isParked) {
            const siblings = game.vehicles.filter(
              s => s.base === v.base && (s.status === 'disponivel' || s.status === 'manutencao')
            );
            const idx = siblings.findIndex(s => s.id === v.id);
            const angle = (idx / Math.max(1, siblings.length)) * Math.PI * 2 + Math.PI / 4;
            vx += Math.cos(angle) * 19;
            vy += Math.sin(angle) * 19;
          }

          const skin = resolveVehicleSkin(v, skinsLib, undefined, game.vehicles);
          const color = skin.body;
          const isMaintenance = v.status === 'manutencao';
          const activeLights =
            v.status === 'deslocando' || v.status === 'no_local' || v.status === 'transportando';

          ctx.save();
          ctx.translate(vx, vy);
          if (isMaintenance) {
            ctx.beginPath();
            ctx.arc(0, 0, 10, 0, Math.PI * 2);
            ctx.strokeStyle = '#f59e0b';
            ctx.lineWidth = 1.5;
            ctx.setLineDash([3, 3]);
            ctx.stroke();
            ctx.setLineDash([]);
          }
          ctx.rotate(heading);

          // Emergency lightbar glow
          if (activeLights) {
            const blink = Math.floor(nowSec * 9) % 2 === 0;
            const lightColor =
              v.agency === 'PM'
                ? blink
                  ? 'rgba(59, 130, 246, 0.55)'
                  : 'rgba(239, 68, 68, 0.55)'
                : v.agency === 'GM'
                  ? blink
                    ? 'rgba(20, 184, 166, 0.6)'
                    : 'rgba(59, 130, 246, 0.5)'
                  : v.agency === 'DC'
                    ? blink
                      ? 'rgba(234, 88, 12, 0.68)'
                      : 'rgba(255, 255, 255, 0.5)'
                    : v.agency === 'BOMBEIROS'
                      ? blink
                        ? 'rgba(239, 68, 68, 0.6)'
                        : 'rgba(255, 255, 255, 0.45)'
                      : blink
                        ? 'rgba(245, 158, 11, 0.6)'
                        : 'rgba(244, 63, 94, 0.55)';
            ctx.beginPath();
            ctx.arc(0, 0, 12, 0, Math.PI * 2);
            ctx.fillStyle = lightColor;
            ctx.fill();
          }

          // Top-down tactical vehicle chassis (or custom uploaded skin sprite)
          if (isMaintenance) ctx.globalAlpha = 0.55;
          let drewCustomSprite = false;
          if (skin.imageUrl) {
            let img = skinImagesRef.current.get(skin.imageUrl);
            if (!img) {
              img = new Image();
              img.src = skin.imageUrl;
              skinImagesRef.current.set(skin.imageUrl, img);
            }
            if (img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
              const maxDim = 44;
              const ratio = Math.min(maxDim / img.naturalWidth, maxDim / img.naturalHeight);
              const dw = img.naturalWidth * ratio;
              const dh = img.naturalHeight * ratio;
              ctx.save();
              ctx.rotate(-heading);
              if (Math.cos(heading) < -0.15) {
                ctx.scale(-1, 1);
              }
              ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
              ctx.restore();
              drewCustomSprite = true;
            }
          }

          if (!drewCustomSprite) {
            ctx.fillStyle = '#0b111a';
            ctx.beginPath();
            ctx.roundRect(-8, -4.5, 16, 9, 2.5);
            ctx.fill();

            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.roundRect(-7, -3.6, 14, 7.2, 2);
            ctx.fill();

            // Custom livery accent stripe along hood/roof when skin is applied
            if (skin.stripe) {
              ctx.fillStyle = skin.stripe;
              ctx.fillRect(-6.5, -1.1, 13, 2.2);
            }

            // Windshield & lightbar highlight
            ctx.fillStyle = '#0f172a';
            ctx.fillRect(1.5, -2.5, 3, 5);
            if (activeLights) {
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(-1.2, -2.6, 2, 5.2);
            }
          }

          ctx.restore();

          // Unit label when moving, in maintenance, or zoomed in
          if (
            v.status === 'deslocando' ||
            v.status === 'transportando' ||
            isMaintenance ||
            cam.scale >= 0.62
          ) {
            ctx.font = '600 9px "JetBrains Mono", monospace';
            ctx.textAlign = 'center';
            ctx.fillStyle = isMaintenance
              ? '#fbbf24'
              : v.status === 'transportando'
                ? '#fda4af'
                : '#e2e8f0';
            ctx.fillText(
              isMaintenance
                ? `${v.id} · MAN`
                : v.status === 'transportando'
                  ? `${v.id} · +`
                  : v.id,
              vx,
              vy - 11
            );
          }
        }

        // 10. Base build ghost preview
        if (bm && pointerRef.current.inside) {
          const rawPos = unproject(pointerRef.current.x, pointerRef.current.y, width, height, cam);
          const snapped = snapToStreet(map, rawPos);
          const [gx, gy] = project(snapped.pos, width, height, cam, shakeX, shakeY);
          const agencyMeta = AGENCIES[bm];
          const covR = 650 * cam.scale;

          ctx.beginPath();
          ctx.arc(gx, gy, covR, 0, Math.PI * 2);
          ctx.fillStyle = `${agencyMeta.color}16`;
          ctx.fill();
          ctx.strokeStyle = `${agencyMeta.color}88`;
          ctx.lineWidth = 1.5;
          ctx.setLineDash([5, 5]);
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.beginPath();
          ctx.arc(gx, gy, 15, 0, Math.PI * 2);
          ctx.fillStyle = `${agencyMeta.color}33`;
          ctx.fill();
          ctx.strokeStyle = agencyMeta.color;
          ctx.lineWidth = 2.2;
          ctx.stroke();

          ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
          ctx.textAlign = 'center';
          const lbl = `Construir Base ${agencyMeta.short} · ${snapped.street}`;
          const lw = ctx.measureText(lbl).width;
          ctx.fillStyle = 'rgba(11, 17, 26, 0.92)';
          ctx.fillRect(gx - lw / 2 - 8, gy - 36, lw + 16, 20);
          ctx.strokeStyle = agencyMeta.color;
          ctx.lineWidth = 1;
          ctx.strokeRect(gx - lw / 2 - 8, gy - 36, lw + 16, 20);
          ctx.fillStyle = '#f8fafc';
          ctx.fillText(lbl, gx, gy - 25.5);
        }

        // 11. Pooled VFX bursts & floating payouts
        for (let i = effectsRef.current.length - 1; i >= 0; i--) {
          const fx = effectsRef.current[i];
          fx.age += dt;
          if (fx.age >= fx.duration) {
            effectsRef.current.splice(i, 1);
            continue;
          }
          const t = fx.age / fx.duration;
          const [ex, ey] = project(fx.pos, width, height, cam, shakeX, shakeY);

          ctx.save();
          ctx.globalAlpha = Math.max(0, 1 - t);
          ctx.beginPath();
          ctx.arc(ex, ey, 12 + t * 44, 0, Math.PI * 2);
          ctx.strokeStyle = fx.color;
          ctx.lineWidth = 2.5 * (1 - t);
          ctx.stroke();

          if (fx.label) {
            ctx.font = '700 12px "JetBrains Mono", monospace';
            ctx.textAlign = 'center';
            ctx.fillStyle = fx.color;
            ctx.fillText(fx.label, ex, ey - 18 - t * 34);
          }
          ctx.restore();
        }

        // 12. Subtle Atmospheric Storm Rain Overlay during active flood alert
        if (isFloodActive(game)) {
          ctx.save();
          ctx.fillStyle = 'rgba(7, 24, 46, 0.14)';
          ctx.fillRect(0, 0, width, height);
          ctx.strokeStyle = 'rgba(125, 211, 252, 0.18)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          const dropCount = 52;
          for (let i = 0; i < dropCount; i++) {
            const seedX = ((i * 197.3) % 1) * (width + 180) - 90;
            const speedY = 480 + (i % 5) * 75;
            const y = ((nowSec * speedY + i * 131.7) % (height + 80)) - 40;
            const x = seedX - y * 0.22;
            ctx.moveTo(x, y);
            ctx.lineTo(x - 7, y + 26);
          }
          ctx.stroke();
          ctx.restore();
        }

        ctx.restore();
        rafId = requestAnimationFrame(draw);
      };

      rafId = requestAnimationFrame(draw);
      return () => cancelAnimationFrame(rafId);
    }, [gameRef]);

    return (
      <div className="absolute inset-0 w-full h-full overflow-hidden">
        <canvas
          ref={canvasRef}
          className={`w-full h-full block touch-none ${
            buildMode ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'
          }`}
        />
      </div>
    );
  }
);
