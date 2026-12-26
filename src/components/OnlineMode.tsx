import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Loader2,
  Maximize2,
  Minimize2,
  Navigation,
  Radio,
  Shield,
  Users,
  Wifi,
} from 'lucide-react';
import { User, signInWithPopup } from 'firebase/auth';
import {
  AGENCIES,
  Agency,
  Game,
  Pos,
  addCall,
  answerSupport,
  dispatch,
  formatClock,
  newGame,
  tickWithEvents,
} from '../game/engine';
import {
  CITY_PRESETS,
  CityMap,
  CityPreset,
  buildCityMapForPreset,
  findRoute,
  makeCustomPreset,
  pickRandomCallLocation,
  searchBrazilianCity,
} from '../game/cities';
import {
  StreetSample,
  fetchRealCityPlaces,
  fetchRealCityStreets,
  fetchRealRoute,
} from '../game/osmServices';
import { MapLibreView } from '../game/MapLibreView';
import { TacticalMapHandle } from '../game/TacticalMapCanvas';
import { Skin } from '../game/skins';
import { VehicleSkin } from '../game/vehicleSkins';
import {
  OnlinePlayerRecord,
  OnlineRole,
  OnlineRoomRecord,
  auth,
  confirmOnlineMission,
  createOnlineRoom,
  googleProvider,
  joinOnlineRoom,
  leaveOnlineRoom,
  listVehicleSkinsForState,
  sanitizeOnlineRoomCode,
  subscribeOnlineRoom,
  subscribeOnlineRoomPlayers,
  updateOnlineRoomState,
} from '../firebase';
import { RadioPTT } from './RadioPTT';

const FIELD_ROLES: Exclude<OnlineRole, 'OPERADOR'>[] = [
  'PM',
  'PC',
  'BOMBEIROS',
  'SAMU',
  'DC',
  'GM',
];

// Toque de chamado (3 bipes de 950 Hz)
let callAlertAudio: AudioContext | undefined;
function unlockCallAudio() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    callAlertAudio ??= new AudioCtx();
    void callAlertAudio.resume();
  } catch {
    // Ignore audio context restrictions
  }
}

function ringCallAlert() {
  try {
    unlockCallAudio();
    if (!callAlertAudio) return;
    [0, 0.35, 0.7].forEach(delay => {
      const tone = callAlertAudio!.createOscillator();
      tone.frequency.value = 950;
      tone.connect(callAlertAudio!.destination);
      tone.start(callAlertAudio!.currentTime + delay);
      tone.stop(callAlertAudio!.currentTime + delay + 0.2);
    });
  } catch {
    // Ignore autoplay restrictions
  }
}

const STATUS_LABEL: Record<string, string> = {
  disponivel: 'Disponível',
  deslocando: 'Em deslocamento',
  no_local: 'No local',
  retornando: 'Retornando',
  transportando: 'Transportando',
  manutencao: 'Manutenção',
};

const unitId = (p: OnlinePlayerRecord): string =>
  `${p.role}-${p.name}-${p.uid.slice(0, 3)}`;

function generateRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 5; i++) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
}

interface OnlineModeProps {
  currentUser: User | null;
  skinLibrary: Skin[];
  onExit: () => void;
}

export const OnlineMode: React.FC<OnlineModeProps> = ({
  currentUser,
  skinLibrary,
  onExit,
}) => {
  const [name, setName] = useState(() =>
    currentUser?.displayName ? currentUser.displayName.split(' ')[0].slice(0, 24) : ''
  );
  const [cityQuery, setCityQuery] = useState('Barretos, SP');
  const [roomCodeInput, setRoomCodeInput] = useState(() => {
    try {
      return localStorage.getItem('copom-sala') ?? '';
    } catch {
      return '';
    }
  });
  const [role, setRole] = useState<Exclude<OnlineRole, 'OPERADOR'>>('PM');

  const [me, setMe] = useState<OnlinePlayerRecord | null>(null);
  const [roomCode, setRoomCode] = useState('');
  const [roomMeta, setRoomMeta] = useState<OnlineRoomRecord | null>(null);
  const [game, setGame] = useState<Game | null>(null);
  const [orders, setOrders] = useState<Record<string, string>>({});
  const [players, setPlayers] = useState<OnlinePlayerRecord[]>([]);
  const [selectedCallId, setSelectedCallId] = useState<string | null>(null);
  const [vehicleSkins, setVehicleSkins] = useState<VehicleSkin[]>([]);
  const [tilt, setTilt] = useState(false);
  const [wide, setWide] = useState(false);
  const [busyAction, setBusyAction] = useState<'create' | 'join' | null>(null);
  const [confirmingGo, setConfirmingGo] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  const mapRef = useRef<TacticalMapHandle | null>(null);
  const gameRef = useRef<Game>(newGame('Brasil', [-48.5678, -20.5571], undefined, 'SP'));
  const ordersRef = useRef<Record<string, string>>({});
  const playersRef = useRef<OnlinePlayerRecord[]>([]);
  const streetsRef = useRef<StreetSample[]>([]);
  const cityMapRef = useRef<CityMap | null>(null);
  const pendingRoutesRef = useRef<Set<string>>(new Set());
  const syncingRef = useRef(false);
  const lastSyncedHashRef = useRef('');
  const lastSyncMsRef = useRef(0);

  useEffect(() => {
    if (!name && currentUser?.displayName) {
      setName(currentUser.displayName.split(' ')[0].slice(0, 24));
    }
  }, [currentUser, name]);

  const activePreset: CityPreset = useMemo(() => {
    if (!roomMeta) return CITY_PRESETS[0];
    const match = CITY_PRESETS.find(
      c =>
        c.name.toLowerCase() === roomMeta.city.toLowerCase() &&
        c.state.toUpperCase() === roomMeta.uf.toUpperCase()
    );
    if (match) return match;
    return makeCustomPreset(roomMeta.city, roomMeta.uf, roomMeta.center);
  }, [roomMeta]);

  const cityMap: CityMap = useMemo(() => {
    const built = buildCityMapForPreset(activePreset);
    cityMapRef.current = built;
    return built;
  }, [activePreset]);

  // Load official individualized vehicle skins for room state
  useEffect(() => {
    if (!roomMeta?.uf) return;
    let cancelled = false;
    void listVehicleSkinsForState(roomMeta.uf)
      .then(list => {
        if (!cancelled) setVehicleSkins(list);
      })
      .catch(() => {
        if (!cancelled) setVehicleSkins([]);
      });
    return () => {
      cancelled = true;
    };
  }, [roomMeta?.uf]);

  // Fetch real OSM streets for host call generation
  useEffect(() => {
    if (!roomMeta || me?.role !== 'OPERADOR') return;
    let cancelled = false;
    streetsRef.current = [];
    void fetchRealCityStreets(roomMeta.center).then(list => {
      if (!cancelled && list.length > 0) {
        streetsRef.current = list;
      }
    });
    return () => {
      cancelled = true;
    };
  }, [roomMeta?.roomCode, roomMeta?.center, me?.role]);

  const ensureSignedInUser = useCallback(async (): Promise<User> => {
    if (auth.currentUser) {
      return auth.currentUser;
    }
    const cred = await signInWithPopup(auth, googleProvider);
    return cred.user;
  }, []);

  const assignMissingRoutes = useCallback((g: Game, map: CityMap) => {
    for (const v of g.vehicles) {
      if (!v.dest || (v.path && v.path.length > 0)) continue;
      v.path = findRoute(map, v.pos, v.dest);
      const routeKey = `${v.id}:${v.dest[0].toFixed(4)},${v.dest[1].toFixed(4)}`;
      if (pendingRoutesRef.current.has(routeKey)) continue;
      pendingRoutesRef.current.add(routeKey);
      const startPos: Pos = [v.pos[0], v.pos[1]];
      const endPos: Pos = [v.dest[0], v.dest[1]];
      const vehicleId = v.id;
      void fetchRealRoute(startPos, endPos)
        .then(realPath => {
          if (!realPath || realPath.length === 0) return;
          const liveV = gameRef.current.vehicles.find(x => x.id === vehicleId);
          if (
            liveV &&
            liveV.dest &&
            Math.abs(liveV.dest[0] - endPos[0]) < 1e-5 &&
            Math.abs(liveV.dest[1] - endPos[1]) < 1e-5
          ) {
            liveV.path = realPath;
          }
        })
        .finally(() => {
          pendingRoutesRef.current.delete(routeKey);
        });
    }
  }, []);

  const pushRoomStateNow = useCallback(
    async (codeToSync: string, nextGame: Game, nextOrders: Record<string, string>, force = false) => {
      if (!codeToSync || syncingRef.current) return;
      const hash = JSON.stringify({
        t: Math.floor(nextGame.time),
        r: nextGame.resolved,
        v: nextGame.vehicles.map(x => [x.id, x.status, x.call, x.pos[0].toFixed(4), x.pos[1].toFixed(4)]),
        c: nextGame.calls.map(x => [x.id, x.done, Math.floor(x.work), x.request?.agency]),
        o: nextOrders,
        l: nextGame.log[0],
      });
      if (!force && hash === lastSyncedHashRef.current) return;
      syncingRef.current = true;
      try {
        await updateOnlineRoomState(codeToSync, nextGame, nextOrders);
        lastSyncedHashRef.current = hash;
        lastSyncMsRef.current = Date.now();
      } catch (err) {
        console.error('Online sync error:', err);
      } finally {
        syncingRef.current = false;
      }
    },
    []
  );

  // Create room as Operador COPOM
  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyAction) return;
    unlockCallAudio();
    setError('');
    setBusyAction('create');
    try {
      const user = await ensureSignedInUser();
      const playerName = (name.trim() || user.displayName?.split(' ')[0] || 'Operador').slice(0, 40);
      setName(playerName);

      const preset = await searchBrazilianCity(cityQuery);
      const localMap = buildCityMapForPreset(preset);
      const [rawPlaces, realStreets] = await Promise.all([
        fetchRealCityPlaces(preset.center, localMap.places).catch(() => localMap.places),
        fetchRealCityStreets(preset.center).catch(() => [] as StreetSample[]),
      ]);
      const places = rawPlaces.filter(p => p.kind !== 'escola');
      if (realStreets.length > 0) {
        streetsRef.current = realStreets;
      }

      // Todas as sedes já nascem prontas em ruas distribuídas pela cidade
      const usedBasePositions: Pos[] = [];
      const bases = FIELD_ROLES.map(agency => {
        let pos: Pos;
        if (realStreets.length > 0) {
          const sample = realStreets[Math.floor(Math.random() * realStreets.length)];
          pos = [sample.pos[0], sample.pos[1]];
        } else {
          const picked = pickRandomCallLocation(localMap, usedBasePositions, [preset.center], true);
          pos = picked.pos;
        }
        usedBasePositions.push(pos);
        return {
          id: `Sede-${agency}`,
          agency: agency as Agency,
          pos,
          name: `Sede ${AGENCIES[agency].short}`,
        };
      });

      const initialGame = newGame(preset.name, preset.center, places, preset.state);
      initialGame.resolved = 10;
      initialGame.bases = bases;
      initialGame.log = [
        `Sala operacional iniciada em ${preset.name}/${preset.state} com todas as sedes ativas.`,
      ];
      initialGame.nextCallAt = initialGame.time + 40;

      const generatedCode = generateRoomCode();
      const created = await createOnlineRoom(user, {
        roomCode: generatedCode,
        hostName: playerName,
        city: preset.name,
        uf: preset.state,
        center: preset.center,
        game: initialGame,
      });

      gameRef.current = created.room.game;
      ordersRef.current = {};
      playersRef.current = [created.player];

      try {
        localStorage.setItem('copom-sala', created.room.roomCode);
      } catch {
        // Ignore storage restrictions
      }
      setRoomCodeInput(created.room.roomCode);
      setRoomCode(created.room.roomCode);
      setRoomMeta(created.room);
      setGame(created.room.game);
      setOrders({});
      setPlayers([created.player]);
      setMe(created.player);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível criar a sala. Verifique sua conexão e tente novamente.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  // Join existing room as field unit
  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyAction) return;
    unlockCallAudio();
    const normalizedCode = sanitizeOnlineRoomCode(roomCodeInput);
    if (normalizedCode.length < 4) {
      setError('Digite o código da sala para entrar.');
      return;
    }
    setError('');
    setBusyAction('join');
    try {
      const user = await ensureSignedInUser();
      const playerName = (name.trim() || user.displayName?.split(' ')[0] || 'Viatura').slice(0, 40);
      setName(playerName);

      const joined = await joinOnlineRoom(user, {
        roomCode: normalizedCode,
        name: playerName,
        role,
      });

      gameRef.current = joined.room.game;
      ordersRef.current = joined.room.orders;

      try {
        localStorage.setItem('copom-sala', joined.room.roomCode);
      } catch {
        // Ignore storage restrictions
      }
      setRoomCodeInput(joined.room.roomCode);
      setRoomCode(joined.room.roomCode);
      setRoomMeta(joined.room);
      setGame(joined.room.game);
      setOrders(joined.room.orders);
      setMe(joined.player);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível entrar na sala. Confira o código e tente novamente.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const isHost = me?.role === 'OPERADOR';

  // Real-time Firestore listeners for room state & players
  useEffect(() => {
    if (!me || !roomCode) return;

    const unsubPlayers = subscribeOnlineRoomPlayers(
      roomCode,
      list => {
        playersRef.current = list;
        setPlayers(list);
        const updatedMe = list.find(p => p.uid === me.uid);
        if (updatedMe) {
          setMe(prev =>
            prev && prev.go === updatedMe.go && prev.name === updatedMe.name
              ? prev
              : updatedMe
          );
        }
      },
      () => {
        setError('Conexão instável com a lista de equipes da sala.');
      }
    );

    const unsubRoom = subscribeOnlineRoom(
      roomCode,
      room => {
        if (!room) {
          setError('A sala foi removida pelo Operador.');
          return;
        }
        setRoomMeta(room);
        if (room.status === 'closed') {
          setError('O Operador encerrou esta sala cooperativa.');
          return;
        }
        // Non-host clients receive authoritative game state & orders from host
        if (!isHost) {
          const nextGame = structuredClone(room.game);
          if (cityMapRef.current) {
            assignMissingRoutes(nextGame, cityMapRef.current);
          }
          gameRef.current = nextGame;
          ordersRef.current = room.orders;
          setGame(nextGame);
          setOrders(room.orders);
        }
      },
      () => {
        setError('Erro ao sincronizar o estado da sala em tempo real.');
      }
    );

    return () => {
      unsubPlayers();
      unsubRoom();
    };
  }, [me?.uid, roomCode, isHost, assignMissingRoutes]);

  // Host simulation + Firestore sync loop
  useEffect(() => {
    if (!isHost || !roomCode || !roomMeta || roomMeta.status === 'closed') return;

    const intervalId = window.setInterval(() => {
      const currentMap = cityMapRef.current;
      if (!currentMap) return;

      let n = structuredClone(gameRef.current);
      const nextOrders: Record<string, string> = { ...ordersRef.current };
      let immediateSync = false;

      // 0. Remove vehicles of players who left the room (bases stay permanently on the map)
      if (playersRef.current.length > 0) {
        const crew = playersRef.current.filter(p => p.role !== 'OPERADOR');
        const activeIds = new Set(crew.map(p => unitId(p)));
        const beforeVehicles = n.vehicles.length;
        n.vehicles = n.vehicles.filter(v => activeIds.has(v.id));
        if (n.vehicles.length !== beforeVehicles) {
          immediateSync = true;
        }
      }

      // 1. Spawn connected field players at their agency headquarters
      for (const p of playersRef.current) {
        if (p.role === 'OPERADOR') continue;
        const id = unitId(p);
        const agency = p.role as Agency;
        const baseId = `Sede-${agency}`;
        const existingBase = n.bases.find(b => b.id === baseId);

        if (!existingBase) {
          n.bases.push({
            id: baseId,
            agency,
            pos: [n.center[0], n.center[1]],
            name: `Sede ${AGENCIES[agency].short}`,
          });
          immediateSync = true;
        }
        if (!n.vehicles.some(v => v.id === id)) {
          const baseObj = n.bases.find(b => b.id === baseId);
          n.vehicles.push({
            id,
            agency,
            base: baseId,
            pos: baseObj ? [baseObj.pos[0], baseObj.pos[1]] : [n.center[0], n.center[1]],
            status: 'disponivel',
            fuel: 100,
            km: 0,
          });
          n.log = [
            `${formatClock(n.time)}  Equipe ${p.name} (${AGENCIES[agency].short}) entrou em patrulha.`,
            ...n.log,
          ].slice(0, 40);
          immediateSync = true;
        }

        // 2. If field player confirmed mission (`p.go === nextOrders[id]`), dispatch unit!
        if (p.go && nextOrders[id] === p.go) {
          const dispatched = dispatch(n, id, p.go, { operatorLabel: me?.name || 'COPOM' });
          if (dispatched !== n) {
            n = dispatched;
            delete nextOrders[id];
            immediateSync = true;
          }
        }
      }

      // Clean stale orders referencing completed/missing calls or departed units
      for (const [vid, cid] of Object.entries(nextOrders)) {
        const call = n.calls.find(c => c.id === cid && !c.done);
        const unitExists = n.vehicles.some(v => v.id === vid);
        if (!call || !unitExists) {
          delete nextOrders[vid];
        }
      }

      // 3. Advance simulation tick (10 sim-seconds per real second)
      const { game: ticked } = tickWithEvents(n, 10);
      n = ticked;

      // 4. Spawn new calls (when teams are present, only open calls they can handle)
      const openCalls = n.calls.filter(c => !c.done);
      if (n.pendingFlood || (n.time >= n.nextCallAt && openCalls.length < 5)) {
        let street = 'Av. Central';
        let pos: Pos = n.center;
        if (streetsRef.current.length > 0) {
          const sample = streetsRef.current[Math.floor(Math.random() * streetsRef.current.length)];
          street = sample.street;
          pos = [sample.pos[0], sample.pos[1]];
        } else {
          const picked = pickRandomCallLocation(
            currentMap,
            openCalls.map(c => c.pos),
            n.bases.map(b => b.pos),
            true
          );
          street = picked.street;
          pos = picked.pos;
        }
        let spawned = false;
        for (let attempt = 0; attempt < 30; attempt++) {
          const candidate = addCall(n, street, pos, Boolean(n.pendingFlood));
          const latest = candidate.calls[candidate.calls.length - 1];
          if (
            latest &&
            (n.vehicles.length === 0 ||
              latest.needs.every(a => n.vehicles.some(v => v.agency === a)))
          ) {
            n = candidate;
            spawned = true;
            break;
          }
        }
        if (!spawned) {
          n.pendingFlood = 0;
        }
        n.nextCallAt = n.time + 300;
        immediateSync = true;
      }

      // Keep completed calls trimmed for lean Firestore docs
      const doneCalls = n.calls.filter(c => c.done);
      if (doneCalls.length > 20) {
        const keepDoneIds = new Set(doneCalls.slice(-20).map(c => c.id));
        n.calls = n.calls.filter(c => !c.done || keepDoneIds.has(c.id));
      }

      // 5. Assign instant + OSRM driving routes to moving vehicles
      assignMissingRoutes(n, currentMap);

      gameRef.current = n;
      ordersRef.current = nextOrders;
      setGame(n);
      setOrders(nextOrders);

      // 6. Sync to Firestore every ~2 seconds or immediately on key operational events
      const now = Date.now();
      if (immediateSync || now - lastSyncMsRef.current >= 2000) {
        void pushRoomStateNow(roomCode, n, nextOrders, immediateSync);
      }
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, [isHost, roomCode, roomMeta?.status, me?.name, assignMissingRoutes, pushRoomStateNow]);

  // Host: designate a unit to a call (awaits field player confirmation)
  const handleAssignUnit = (vehicleId: string, callId: string) => {
    if (!isHost || !roomCode) return;
    const nextOrders = { ...ordersRef.current, [vehicleId]: callId };
    const nextGame = structuredClone(gameRef.current);
    nextGame.log = [
      `${formatClock(nextGame.time)}  COPOM: ${vehicleId} designada para ${callId}. Aguardando confirmação.`,
      ...nextGame.log,
    ].slice(0, 40);

    gameRef.current = nextGame;
    ordersRef.current = nextOrders;
    setGame(nextGame);
    setOrders(nextOrders);
    void pushRoomStateNow(roomCode, nextGame, nextOrders, true);
  };

  // Host: answer support request
  const handleAnswerSupport = (callId: string, approve: boolean) => {
    if (!isHost || !roomCode) return;
    const after = answerSupport(gameRef.current, callId, approve);
    if (after === gameRef.current) return;
    gameRef.current = after;
    setGame(after);
    void pushRoomStateNow(roomCode, after, ordersRef.current, true);
  };

  // Host: spawn a manual emergency call immediately
  const handleSpawnCallNow = () => {
    if (!isHost || !roomCode || !cityMapRef.current) return;
    let street = 'Av. Central';
    let pos: Pos = gameRef.current.center;
    if (streetsRef.current.length > 0) {
      const sample = streetsRef.current[Math.floor(Math.random() * streetsRef.current.length)];
      street = sample.street;
      pos = [sample.pos[0], sample.pos[1]];
    } else {
      const picked = pickRandomCallLocation(
        cityMapRef.current,
        gameRef.current.calls.filter(c => !c.done).map(c => c.pos),
        gameRef.current.bases.map(b => b.pos),
        true
      );
      street = picked.street;
      pos = picked.pos;
    }
    const after = addCall(gameRef.current, street, pos);
    after.nextCallAt = after.time + 220;
    gameRef.current = after;
    setGame(after);
    const newest = after.calls[after.calls.length - 1];
    if (newest) {
      setSelectedCallId(newest.id);
      mapRef.current?.panTo(newest.pos);
    }
    void pushRoomStateNow(roomCode, after, ordersRef.current, true);
  };

  // Field player: confirm mission and depart
  const handleConfirmGo = async (callId: string) => {
    if (!me || !roomCode || confirmingGo) return;
    setConfirmingGo(true);
    setError('');
    try {
      await confirmOnlineMission(roomCode, me.uid, callId);
      setMe(prev => (prev ? { ...prev, go: callId } : prev));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Falha ao confirmar deslocamento.'
      );
    } finally {
      setConfirmingGo(false);
    }
  };

  const handleCopyCode = async () => {
    if (!roomCode) return;
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API fallback ignored
    }
  };

  // O chamado toca no operador; a missão toca na equipe
  const alertSignal = !me
    ? ''
    : isHost
      ? game?.calls.filter(c => !c.done).slice(-1)[0]?.id ?? ''
      : orders[unitId(me)] ?? '';

  useEffect(() => {
    if (!alertSignal) return;
    navigator.vibrate?.([300, 100, 300]);
    ringCallAlert();
  }, [alertSignal]);

  const handleExitRoom = async () => {
    // Field players remove their unit on leave; host keeps room active so they can reconnect
    if (me && roomCode && !isHost) {
      await leaveOnlineRoom(roomCode, me.uid);
    }
    onExit();
  };

  /* ==========================================
     LOBBY SCREEN (CRIAR OU ENTRAR EM SALA)
     ========================================== */
  if (!me || !game || !roomMeta) {
    return (
      <div className="relative w-full h-full overflow-y-auto bg-[#0b1b33] text-[#e8eef7] flex flex-col">
        <header className="flex items-center justify-between gap-3 px-5 py-3.5 bg-[#081326] border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <Wifi className="w-5 h-5 text-blue-400" />
            <span className="font-bold tracking-wide text-sm uppercase">
              Central 190 · Modo Online Cooperativo
            </span>
          </div>
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#12294d] hover:bg-[#1a3868] border border-white/15 text-xs font-medium text-slate-200 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Voltar ao Menu
          </button>
        </header>

        <div className="flex-1 flex items-center justify-center p-5">
          <div className="w-full max-w-3xl space-y-5">
            <div className="space-y-1.5">
              <h1 className="text-2xl font-bold tracking-tight text-slate-50">
                Operação Integrada em Tempo Real
              </h1>
              <p className="text-sm text-slate-300">
                Um jogador atua como <strong className="text-blue-300">Operador COPOM</strong>{' '}
                coordenando os chamados da cidade, enquanto as equipes em campo recebem designações
                e confirmam o deslocamento ao vivo no mapa.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                onClick={() => setError('')}
                className="px-4 py-3 rounded-lg bg-amber-500/15 border border-amber-400/50 text-amber-200 text-xs cursor-pointer"
              >
                {error}
              </div>
            )}

            {/* Player callsign */}
            <div className="p-4 rounded-xl bg-[#0e203d] border border-white/10 space-y-2">
              <label htmlFor="online-player-name" className="block text-xs font-semibold text-slate-300">
                Seu indicativo / nome na rede rádio
              </label>
              <input
                id="online-player-name"
                type="text"
                maxLength={40}
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="Ex: Sgt. Silva, Equipe Alpha..."
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#081326] border border-white/15 focus:border-blue-500 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500"
              />
              {!currentUser && (
                <p className="text-[11px] text-slate-400">
                  Ao criar ou entrar na sala, será solicitado login rápido com sua conta Google.
                </p>
              )}
            </div>

            {/* Two modes side by side */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Create Room as Operador */}
              <form
                onSubmit={handleCreateRoom}
                className="p-5 rounded-xl bg-[#102444] border border-blue-500/30 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-blue-300">
                    <Radio className="w-4 h-4" />
                    <h2 className="text-base font-bold text-slate-50">
                      Criar sala (Operador COPOM)
                    </h2>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Escolha qualquer cidade do Brasil, gere um código de sala e coordene as equipes
                    conectadas em tempo real.
                  </p>
                  <div>
                    <label
                      htmlFor="online-city-input"
                      className="block text-xs font-medium text-slate-300 mb-1"
                    >
                      Cidade da operação
                    </label>
                    <input
                      id="online-city-input"
                      type="text"
                      value={cityQuery}
                      onChange={e => setCityQuery(e.target.value)}
                      placeholder="Ex: Barretos, SP"
                      className="w-full px-3 py-2 rounded-lg bg-[#081326] border border-white/15 focus:border-blue-500 focus:outline-none text-sm text-slate-100"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busyAction !== null}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  {busyAction === 'create' ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Abrindo sala...
                    </>
                  ) : (
                    'Criar sala como Operador'
                  )}
                </button>
              </form>

              {/* Join Room as Field Unit */}
              <form
                onSubmit={handleJoinRoom}
                className="p-5 rounded-xl bg-[#102444] border border-teal-500/30 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-teal-300">
                    <Shield className="w-4 h-4" />
                    <h2 className="text-base font-bold text-slate-50">
                      Entrar em sala (Equipe em Campo)
                    </h2>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Digite o código informado pelo Operador COPOM e escolha sua força de segurança ou
                    resgate.
                  </p>
                  <div>
                    <label
                      htmlFor="online-code-input"
                      className="block text-xs font-medium text-slate-300 mb-1"
                    >
                      Código da sala
                    </label>
                    <input
                      id="online-code-input"
                      type="text"
                      value={roomCodeInput}
                      onChange={e => setRoomCodeInput(sanitizeOnlineRoomCode(e.target.value))}
                      placeholder="Ex: K7P4M"
                      className="w-full px-3 py-2 rounded-lg bg-[#081326] border border-white/15 focus:border-teal-400 focus:outline-none text-sm font-mono tracking-widest uppercase text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="online-role-select"
                      className="block text-xs font-medium text-slate-300 mb-1"
                    >
                      Corporação / Força
                    </label>
                    <select
                      id="online-role-select"
                      value={role}
                      onChange={e => setRole(e.target.value as Exclude<OnlineRole, 'OPERADOR'>)}
                      className="w-full px-3 py-2 rounded-lg bg-[#081326] border border-white/15 focus:border-teal-400 focus:outline-none text-sm text-slate-100"
                    >
                      {FIELD_ROLES.map(a => (
                        <option key={a} value={a}>
                          {AGENCIES[a].name} ({AGENCIES[a].phone})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busyAction !== null}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-500 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  {busyAction === 'join' ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Conectando...
                    </>
                  ) : (
                    'Entrar na sala'
                  )}
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* ==========================================
     ACTIVE COOPERATIVE ROOM
     ========================================== */
  const openCalls = game.calls.filter(c => !c.done);
  const selectedCall = openCalls.find(c => c.id === selectedCallId) ?? openCalls[0] ?? null;
  const myUnitId = unitId(me);
  const myVehicle = game.vehicles.find(v => v.id === myUnitId);
  const myAssignedCallId = orders[myUnitId];
  const myOrder = openCalls.find(c => c.id === myAssignedCallId) ?? null;
  const fieldPlayersCount = players.filter(p => p.role !== 'OPERADOR').length;

  return (
    <div
      className={`online-shell h-full w-full grid bg-[#0b1b33] text-[#e8eef7] overflow-hidden ${
        wide
          ? 'online-wide grid-rows-[auto_1fr] grid-cols-1'
          : 'grid-rows-[auto_1fr_auto] grid-cols-1 md:grid-cols-[290px_1fr_240px]'
      }`}
    >
      {/* Top Bar */}
      <header className="col-span-full flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 bg-[#081326] border-b border-white/10">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-blue-600/20 border border-blue-500/40 text-blue-200 font-mono text-xs font-bold">
            <span>Sala {roomCode}</span>
            <button
              type="button"
              onClick={handleCopyCode}
              title="Copiar código da sala"
              className="p-0.5 hover:text-white cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
          <strong className="text-sm font-semibold text-slate-100">
            {roomMeta.city}, {roomMeta.uf}
          </strong>
          <span className="text-xs font-mono text-slate-400">{formatClock(game.time)}</span>
          <span className="text-xs text-emerald-300 font-medium">
            {game.resolved} concluídas
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs px-2.5 py-1 rounded bg-[#12294d] border border-white/10 text-slate-200">
            {me.name} ·{' '}
            <strong className="text-blue-300">
              {me.role === 'OPERADOR' ? 'OPERADOR COPOM' : AGENCIES[me.role].short}
            </strong>
          </span>
          <button
            type="button"
            onClick={() => setTilt(t => !t)}
            className={`px-2.5 py-1 rounded text-xs font-medium border cursor-pointer ${
              tilt
                ? 'bg-blue-600 border-blue-400 text-white'
                : 'bg-[#12294d] border-white/15 text-slate-200 hover:bg-[#1a3868]'
            }`}
          >
            {tilt ? '2D' : '3D'}
          </button>
          <button
            type="button"
            onClick={() => setWide(w => !w)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium bg-[#12294d] hover:bg-[#1a3868] border border-white/15 text-slate-200 cursor-pointer"
          >
            {wide ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            {wide ? 'Mostrar painéis' : 'Ampliar mapa'}
          </button>
          <button
            type="button"
            onClick={handleExitRoom}
            className="px-2.5 py-1 rounded text-xs font-semibold bg-red-600/20 hover:bg-red-600/35 border border-red-500/40 text-red-200 cursor-pointer"
          >
            Sair
          </button>
        </div>
      </header>

      {/* Left Panel: COPOM Dispatch (Host) or Assigned Mission (Field Player) */}
      {!wide && (
        <aside className="online-panel-main overflow-y-auto p-3 bg-[#152236] border-r border-white/10 space-y-3">
          {error && (
            <div
              role="alert"
              onClick={() => setError('')}
              className="p-2.5 rounded-lg bg-amber-500/15 border border-amber-400/50 text-amber-200 text-xs cursor-pointer"
            >
              {error}
            </div>
          )}

          {isHost ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-blue-300">
                  COPOM · Ocorrências ({openCalls.length})
                </h2>
                <button
                  type="button"
                  onClick={handleSpawnCallNow}
                  title="Gerar nova ocorrência agora"
                  className="px-2 py-1 rounded text-[11px] font-semibold bg-blue-600/25 hover:bg-blue-600/40 border border-blue-500/40 text-blue-200 cursor-pointer"
                >
                  + Chamado
                </button>
              </div>

              {fieldPlayersCount === 0 && (
                <div className="p-3 rounded-lg bg-[#0d192b] border border-blue-500/30 text-xs text-slate-300 space-y-1">
                  <p className="font-semibold text-blue-200">Aguardando equipes…</p>
                  <p>
                    Compartilhe o código <strong className="font-mono text-white">{roomCode}</strong>{' '}
                    para que jogadores entrem como PM, GCM, Bombeiros, SAMU, PC ou Defesa Civil.
                  </p>
                </div>
              )}

              {openCalls.length === 0 && fieldPlayersCount > 0 && (
                <p className="text-xs text-slate-400">
                  Nenhuma ocorrência aberta no momento. Novos chamados chegam automaticamente ou clique
                  em “+ Chamado”.
                </p>
              )}

              <div className="space-y-2">
                {openCalls.map(c => {
                  const isSel = selectedCall?.id === c.id;
                  return (
                    <div
                      key={c.id}
                      onClick={() => {
                        setSelectedCallId(c.id);
                        mapRef.current?.panTo(c.pos);
                      }}
                      className={`p-2.5 rounded-lg border transition-colors cursor-pointer space-y-1.5 ${
                        isSel
                          ? 'bg-[#1d3354] border-blue-400'
                          : 'bg-[#0e1b2f] border-white/10 hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-100">
                          {c.id} · {c.title}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                            c.priority === 'Crítica'
                              ? 'bg-red-500/25 text-red-200'
                              : c.priority === 'Alta'
                                ? 'bg-amber-500/25 text-amber-200'
                                : 'bg-blue-500/20 text-blue-200'
                          }`}
                        >
                          {c.priority}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-300">{c.street}</div>
                      <div className="flex flex-wrap gap-1">
                        {c.needs.map(a => (
                          <span
                            key={a}
                            className="text-[10px] font-bold px-1.5 py-0.5 rounded text-white"
                            style={{ background: AGENCIES[a].color }}
                          >
                            {AGENCIES[a].short}
                          </span>
                        ))}
                      </div>

                      {c.request && (
                        <div className="pt-1.5 mt-1 border-t border-white/10 space-y-1.5">
                          <div className="text-[11px] text-amber-300 font-medium">
                            Apoio solicitado: {AGENCIES[c.request.agency].name}
                          </div>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={ev => {
                                ev.stopPropagation();
                                handleAnswerSupport(c.id, true);
                              }}
                              className="flex-1 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Autorizar
                            </button>
                            <button
                              type="button"
                              onClick={ev => {
                                ev.stopPropagation();
                                handleAnswerSupport(c.id, false);
                              }}
                              className="flex-1 py-1 rounded bg-slate-700 hover:bg-slate-600 text-slate-200 text-[11px] font-semibold cursor-pointer"
                            >
                              Negar
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Assign available units matching needed agencies to selected call */}
              {selectedCall && (() => {
                const matchingAvailable = game.vehicles.filter(
                  v => v.status === 'disponivel' && selectedCall.needs.includes(v.agency)
                );
                return (
                  <div className="pt-2 border-t border-white/10 space-y-2">
                    <div className="text-xs font-bold text-slate-200">
                      Designar equipe para {selectedCall.id}
                    </div>
                    {matchingAvailable.length === 0 ? (
                      <p className="text-xs text-slate-400">
                        Nenhuma viatura disponível das forças solicitadas ({selectedCall.needs.map(a => AGENCIES[a].short).join(', ')}).
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {matchingAvailable.map(v => {
                          const alreadyAssigned = orders[v.id] === selectedCall.id;
                          return (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() => handleAssignUnit(v.id, selectedCall.id)}
                              className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                                alreadyAssigned
                                  ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                                  : 'bg-[#0f223d] hover:bg-[#19355e] border-white/15 text-slate-100'
                              }`}
                            >
                              <span className="truncate">{v.id}</span>
                              <span className="text-[10px] font-semibold shrink-0">
                                {alreadyAssigned ? 'Aguardando equipe' : 'Designar'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}
            </>
          ) : (
            /* Field Team View */
            <div className="space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-teal-300">
                Sua Missão · {AGENCIES[me.role as Agency].short}
              </h2>

              <div className="p-3 rounded-lg bg-[#0e1b2f] border border-white/10 text-xs space-y-1">
                <div className="text-slate-400">Unidade</div>
                <div className="font-mono font-bold text-slate-100">{myUnitId}</div>
                <div className="text-slate-300">
                  Situação:{' '}
                  <strong className="text-blue-300">
                    {myVehicle ? STATUS_LABEL[myVehicle.status] ?? myVehicle.status : 'Aguardando entrada no mapa'}
                  </strong>
                </div>
              </div>

              {myOrder ? (
                <div className="p-3.5 rounded-xl bg-blue-600/20 border border-blue-400 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-blue-200 uppercase">
                      Chamado Designado · {myOrder.id}
                    </span>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-500/30 text-red-100">
                      {myOrder.priority}
                    </span>
                  </div>
                  <div className="text-sm font-bold text-white">{myOrder.title}</div>
                  <div className="text-xs text-slate-200">{myOrder.street}</div>
                  <button
                    type="button"
                    disabled={confirmingGo || me.go === myOrder.id}
                    onClick={() => {
                      mapRef.current?.panTo(myOrder.pos);
                      void handleConfirmGo(myOrder.id);
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-bold transition-colors cursor-pointer"
                  >
                    <Navigation className="w-4 h-4" />
                    {me.go === myOrder.id ? 'Deslocamento confirmado' : 'Ir para o local'}
                  </button>
                </div>
              ) : (
                <div className="p-3 rounded-lg bg-[#0d192b] border border-white/10 text-xs text-slate-300">
                  {myVehicle?.call
                    ? `Em atendimento da ocorrência ${myVehicle.call}.`
                    : 'Sem chamado designado no momento. Aguarde orientação do Operador COPOM.'}
                </div>
              )}

              {/* Situational awareness list of open calls */}
              {openCalls.length > 0 && (
                <div className="pt-2 border-t border-white/10 space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-400 uppercase">
                    Ocorrências ativas ({openCalls.length})
                  </div>
                  {openCalls.map(c => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setSelectedCallId(c.id);
                        mapRef.current?.panTo(c.pos);
                      }}
                      className="w-full text-left p-2 rounded-lg bg-[#0e1b2f] hover:bg-[#162846] border border-white/10 text-xs cursor-pointer"
                    >
                      <div className="font-semibold text-slate-200">
                        {c.id} · {c.title}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">{c.street}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </aside>
      )}

      {/* Center Live MapLibre View */}
      <div className="online-map relative min-h-0 min-w-0 bg-[#0b111a]">
        <MapLibreView
          ref={mapRef}
          cityMap={cityMap}
          gameRef={gameRef}
          buildMode={null}
          selectedCallId={selectedCall?.id ?? null}
          selectedBaseId={null}
          selectedPlaceId={null}
          hoveredCallId={null}
          previewRoute={null}
          skinLibrary={skinLibrary}
          vehicleSkins={vehicleSkins}
          cityState={roomMeta.uf}
          tilt={tilt}
          isPaused={false}
          onMapClickEmpty={() => {}}
          onSelectCall={id => setSelectedCallId(id)}
          onSelectBase={() => {}}
          onSelectPlace={() => {}}
        />
      </div>

      {/* Right Panel: Radio PTT & Connected Team Roster */}
      {!wide && (
        <aside className="online-panel-team overflow-y-auto p-3 bg-[#152236] border-l border-white/10 space-y-2.5">
          <RadioPTT code={roomCode} name={me.name} />

          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
            <Users className="w-3.5 h-3.5 text-blue-400" />
            <span>Equipe ({players.length})</span>
          </div>

          <div className="space-y-1.5">
            {players.map(p => {
              const id = unitId(p);
              const v = p.role === 'OPERADOR' ? null : game.vehicles.find(x => x.id === id);
              const pendingOrder = p.role === 'OPERADOR' ? null : orders[id];
              return (
                <button
                  key={p.uid}
                  type="button"
                  onClick={() => {
                    if (v) mapRef.current?.panTo(v.pos);
                  }}
                  className="w-full text-left p-2.5 rounded-lg bg-[#0e1b2f] hover:bg-[#172a47] border border-white/10 space-y-1 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-semibold text-slate-100 truncate">
                      {p.name}
                      {p.uid === me.uid ? ' (você)' : ''}
                    </span>
                    <span
                      className="text-[10px] font-bold px-1.5 py-0.5 rounded text-white shrink-0"
                      style={{
                        background:
                          p.role === 'OPERADOR' ? '#2563eb' : AGENCIES[p.role as Agency].color,
                      }}
                    >
                      {p.role === 'OPERADOR' ? 'COPOM' : AGENCIES[p.role as Agency].short}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {p.role === 'OPERADOR'
                      ? 'Coordenação geral'
                      : pendingOrder
                        ? `Designado: ${pendingOrder}`
                        : v
                          ? STATUS_LABEL[v.status] ?? v.status
                          : 'Conectando viatura…'}
                  </div>
                </button>
              );
            })}
          </div>
        </aside>
      )}

      {/* Bottom Radio Log */}
      {!wide && (
        <footer className="col-span-full px-3.5 py-2 bg-[#081326] border-t border-white/10 max-h-24 overflow-y-auto font-mono text-[11px] text-slate-300 space-y-0.5">
          {game.log.slice(0, 4).map((line, idx) => (
            <p key={idx} className="truncate">
              {line}
            </p>
          ))}
        </footer>
      )}
    </div>
  );
};
