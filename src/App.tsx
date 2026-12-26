import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AGENCIES,
  Agency,
  CALL_WORK_TOTAL,
  FAST_RESPONSE_WINDOW,
  Game,
  Pos,
  VEHICLE_SKINS,
  addCall,
  answerSupport,
  assignInvestigationToCivilPolice,
  build,
  buyVehicle,
  cancelVehicleDispatch,
  configureEagleBase,
  deployEagleToCall,
  dispatch,
  findNearestAvailableVehicle,
  formatMoney,
  getMissingAgencies,
  guardSchool,
  newGame,
  openShelter,
  requestManualSupport,
  resolveVehicleSkin,
  setVehicleSkin,
  setVehicleType,
  startFlood,
  tickWithEvents,
  unlocked,
  updateInvestigation,
} from './game/engine';
import {
  CITY_PRESETS,
  CityPreset,
  buildCityMapForPreset,
  findRoute,
  pickRandomCallLocation,
} from './game/cities';
import {
  StreetSample,
  fetchRealCityPlaces,
  fetchRealCityStreets,
  fetchRealRoute,
} from './game/osmServices';
import { MapLibreView } from './game/MapLibreView';
import { TacticalMapHandle } from './game/TacticalMapCanvas';
import { soundFX } from './game/audio';
import { Skin, loadSkins } from './game/skins';
import {
  PlayerRecords,
  SavedSession,
  clearSavedSession,
  loadRecords,
  loadSavedSession,
  saveRecords,
  saveSession,
} from './game/storage';
import { TitleScreen } from './components/TitleScreen';
import { DispatchHUD, DrawerTab, SimSpeed } from './components/DispatchHUD';
import { EndModal, PauseModal } from './components/GameModals';
import { AdminMasterModal, AdminTab } from './components/AdminMasterModal';
import { ChatDrawer } from './components/ChatDrawer';
import { EmergencyOpsDrawer, OpsPanelTab } from './components/EmergencyOpsDrawer';
import { IntelligentDispatchDrawer } from './components/IntelligentDispatchDrawer';
import { OnlineMode } from './components/OnlineMode';
import { VoiceChatRooms } from './components/VoiceChatRooms';
import { User, onAuthStateChanged, signInWithPopup } from 'firebase/auth';
import {
  CloudGameSnapshot,
  assignMandatorySkin,
  auth,
  googleProvider,
  listVehicleSkinsForState,
  loadEmergencyConfig,
  loadMasterSettings,
  updateEmergencyConfig,
} from './firebase';
import {
  DEFAULT_MASTER_SETTINGS,
  MasterSettings,
  StateSkinRecord,
  canChangeSkin,
  canRemoveSkin,
  isAdminMaster,
  resolveMandatorySkinToken,
} from './game/adminConfig';
import {
  DEFAULT_EMERGENCY_CONFIG,
  EmergencySystemConfig,
  InvestigationStatus,
  resolveEagleBasePos,
} from './game/emergencySystem';
import {
  VehicleSkin,
  agencyToSkinOrganization,
  filterVehicleSkins,
  getDefaultVehicleType,
  getVehicleSkinToken,
} from './game/vehicleSkins';
import {
  DispatchRecord,
  authorizeDispatch,
  authorizeOccupiedVehicleReassignment,
  callNeedsIntelligentDispatch,
  confirmVehicleDispatch,
  toEmergencyOccurrence,
  toPatrolVehicle,
} from './game/intelligentDispatch';

type ScreenState =
  | 'TITLE_MENU'
  | 'ONLINE'
  | 'VOICE_CHAT'
  | 'PLAYING'
  | 'PAUSED'
  | 'VICTORY'
  | 'GAME_OVER';

const SIM_SECONDS_PER_REAL_SEC = 15;

export default function App() {
  const [records, setRecords] = useState<PlayerRecords>(() => loadRecords());
  const [savedSession, setSavedSession] = useState<SavedSession | null>(() => loadSavedSession());
  const [selectedCityId, setSelectedCityId] = useState<string>(() => records.lastCityId || 'sp');
  const [activePreset, setActivePreset] = useState<CityPreset>(
    () => CITY_PRESETS.find(c => c.id === (records.lastCityId || 'sp')) ?? CITY_PRESETS[0]
  );

  const [screen, setScreen] = useState<ScreenState>('TITLE_MENU');
  const [speed, setSpeed] = useState<SimSpeed>(1);
  const [muted, setMuted] = useState<boolean>(false);
  const [tilt, setTilt] = useState<boolean>(false);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(true);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('calls');
  const [buildMode, setBuildMode] = useState<Agency | null>(null);
  const [selectedCallId, setSelectedCallId] = useState<string | null>(null);
  const [hoveredCallId, setHoveredCallId] = useState<string | null>(null);
  const [selectedBaseId, setSelectedBaseId] = useState<string | null>(null);
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);
  const [phase2Banner, setPhase2Banner] = useState<boolean>(false);
  const [phase3Banner, setPhase3Banner] = useState<boolean>(false);
  const [skinLibrary, setSkinLibrary] = useState<Skin[]>(() => loadSkins());
  const [vehicleSkins, setVehicleSkins] = useState<VehicleSkin[]>([]);
  const [currentUser, setCurrentUser] = useState<User | null>(() => auth.currentUser);
  const [masterSettings, setMasterSettings] = useState<MasterSettings>(DEFAULT_MASTER_SETTINGS);
  const [mandatoryStateSkin, setMandatoryStateSkin] = useState<StateSkinRecord | null>(null);
  const [mandatorySkinNotice, setMandatorySkinNotice] = useState<string | null>(null);
  const [adminModalOpen, setAdminModalOpen] = useState<boolean>(false);
  const [adminInitialTab, setAdminInitialTab] = useState<AdminTab>('states');
  const [chatOpen, setChatOpen] = useState<boolean>(false);
  const [chatUnreadCount, setChatUnreadCount] = useState<number>(0);
  const [emergencyConfig, setEmergencyConfig] = useState<EmergencySystemConfig>(
    DEFAULT_EMERGENCY_CONFIG
  );
  const [opsOpen, setOpsOpen] = useState<boolean>(false);
  const [opsTab, setOpsTab] = useState<OpsPanelTab>('pc');
  const [eagleBaseMode, setEagleBaseMode] = useState<boolean>(false);
  const [copomOpen, setCopomOpen] = useState<boolean>(false);
  const [dispatchRecords, setDispatchRecords] = useState<DispatchRecord[]>([]);

  const isAdminMasterUser = isAdminMaster(currentUser);
  const operatorId = currentUser?.uid || currentUser?.email || 'OPERADOR-COPOM';
  const operatorLabel =
    currentUser?.displayName || currentUser?.email?.split('@')[0] || 'Operador COPOM';
  const allowChangeSkins = canChangeSkin(currentUser, masterSettings);
  const allowRemoveSkins = canRemoveSkin(currentUser, masterSettings);
  const shiftTarget = masterSettings.shiftTarget;

  const cityPreset = activePreset;
  const cityMap = useMemo(() => buildCityMapForPreset(activePreset), [activePreset]);

  // 60fps simulation refs (canvas reads directly from gameRef without React re-renders)
  const gameRef = useRef<Game>(
    newGame(cityPreset.name, cityPreset.center, cityMap.places, cityPreset.state)
  );
  const cityControlRef = useRef<number>(100);
  const fastResolvedRef = useRef<number>(0);
  const endlessRef = useRef<boolean>(false);

  // Throttled React UI snapshots
  const [uiGame, setUiGame] = useState<Game>(() => gameRef.current);
  const [uiControl, setUiControl] = useState<number>(100);
  const [uiFastResolved, setUiFastResolved] = useState<number>(0);
  const [uiEndless, setUiEndless] = useState<boolean>(false);

  const mapRef = useRef<TacticalMapHandle | null>(null);
  const lastSavedRef = useRef<number>(0);
  const realStreetsRef = useRef<StreetSample[]>([]);
  const inFlightRoutesRef = useRef<Set<string>>(new Set());

  const masterSettingsRef = useRef<MasterSettings>(DEFAULT_MASTER_SETTINGS);
  masterSettingsRef.current = masterSettings;
  const mandatoryStateSkinRef = useRef<StateSkinRecord | null>(null);
  mandatoryStateSkinRef.current = mandatoryStateSkin;
  const vehicleSkinsRef = useRef<VehicleSkin[]>([]);
  vehicleSkinsRef.current = vehicleSkins;
  const activeStateRef = useRef<string>(activePreset.state);
  activeStateRef.current = activePreset.state;

  const syncUI = useCallback(() => {
    setUiGame(gameRef.current);
    setUiControl(cityControlRef.current);
    setUiFastResolved(fastResolvedRef.current);
    setUiEndless(endlessRef.current);
  }, []);

  const applyMandatoryStateSkin = useCallback(
    (
      g: Game,
      stateSkin: StateSkinRecord | null,
      settings: MasterSettings,
      indivSkins: VehicleSkin[] = vehicleSkinsRef.current,
      stateCode: string = activeStateRef.current
    ): Game => {
      if (!settings.mandatorySkin || !settings.automaticSkinAssignment) return g;
      const fallbackToken = resolveMandatorySkinToken(stateSkin);
      let changed = false;
      const nextVehicles = g.vehicles.map(v => {
        const org = agencyToSkinOrganization(v.agency);
        const vType = v.vehicleType ?? getDefaultVehicleType(v.agency);
        const matchedIndiv = filterVehicleSkins(indivSkins, org, vType, stateCode)[0];
        const desiredToken = matchedIndiv ? getVehicleSkinToken(matchedIndiv.id) : fallbackToken;
        if (desiredToken && v.skin !== desiredToken) {
          changed = true;
          return { ...v, vehicleType: vType, skin: desiredToken };
        }
        return v;
      });
      if (!changed) return g;
      return {
        ...g,
        vehicles: nextVehicles,
      };
    },
    []
  );

  // Subscribe to Firebase Auth & load global MasterSettings
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, user => {
      setCurrentUser(user);
      if (!isAdminMaster(user)) {
        setAdminModalOpen(false);
      }
    });
    void loadMasterSettings().then(settings => {
      setMasterSettings(settings);
    });
    void loadEmergencyConfig().then(cfg => {
      setEmergencyConfig(cfg);
    });
    return unsubscribe;
  }, []);

  // Load individualized active VehicleSkins whenever active Brazilian state changes
  useEffect(() => {
    let cancelled = false;
    const stateCode = activePreset.state;
    void listVehicleSkinsForState(stateCode).then(list => {
      if (cancelled) return;
      setVehicleSkins(list);
      vehicleSkinsRef.current = list;
      const updated = applyMandatoryStateSkin(
        gameRef.current,
        mandatoryStateSkinRef.current,
        masterSettingsRef.current,
        list,
        stateCode
      );
      if (updated !== gameRef.current) {
        gameRef.current = updated;
        syncUI();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activePreset.state, applyMandatoryStateSkin, syncUI]);

  // Automatically fetch and assign mandatory state skin whenever active state or settings change
  useEffect(() => {
    let cancelled = false;
    if (!masterSettings.mandatorySkin || !masterSettings.automaticSkinAssignment) {
      setMandatoryStateSkin(null);
      setMandatorySkinNotice(null);
      return;
    }

    const stateCode = activePreset.state;
    void assignMandatorySkin({ id: currentUser?.uid, state: stateCode })
      .then(skin => {
        if (cancelled) return;
        setMandatoryStateSkin(skin);
        setMandatorySkinNotice(null);
        const updated = applyMandatoryStateSkin(gameRef.current, skin, masterSettings);
        if (updated !== gameRef.current) {
          gameRef.current = updated;
          syncUI();
        }
      })
      .catch(err => {
        if (cancelled) return;
        setMandatoryStateSkin(null);
        setMandatorySkinNotice(
          err instanceof Error
            ? err.message
            : 'Skin obrigatória ainda não configurada para este estado.'
        );
      });

    return () => {
      cancelled = true;
    };
  }, [activePreset.state, applyMandatoryStateSkin, currentUser?.uid, masterSettings, syncUI]);

  // Load real OpenStreetMap streets whenever the active city changes
  useEffect(() => {
    let cancelled = false;
    realStreetsRef.current = [];
    void fetchRealCityStreets(activePreset.center).then(samples => {
      if (!cancelled && samples.length > 0) {
        realStreetsRef.current = samples;
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activePreset.center]);

  const assignMissingRoutes = useCallback(
    (g: Game): Game => {
      for (const v of g.vehicles) {
        if (v.dest && !v.path) {
          const dest: Pos = [v.dest[0], v.dest[1]];
          const start: Pos = [v.pos[0], v.pos[1]];
          // Helicopter Águia flies direct aerial straight-line routes (ignores street graph & floods)
          if (v.agency === 'AGUIA') {
            v.path = [dest];
            continue;
          }
          // Instant local fallback path so the vehicle begins moving on frame 1
          v.path = findRoute(cityMap, start, dest);
          const reqKey = `${v.id}:${dest[0].toFixed(4)},${dest[1].toFixed(4)}`;
          if (!inFlightRoutesRef.current.has(reqKey)) {
            inFlightRoutesRef.current.add(reqKey);
            void fetchRealRoute(start, dest)
              .then(realPath => {
                if (!realPath || realPath.length < 2) return;
                const liveV = gameRef.current.vehicles.find(x => x.id === v.id);
                if (
                  liveV &&
                  liveV.dest &&
                  liveV.dest[0] === dest[0] &&
                  liveV.dest[1] === dest[1]
                ) {
                  liveV.path = realPath;
                }
              })
              .finally(() => {
                inFlightRoutesRef.current.delete(reqKey);
              });
          }
        }
      }
      return g;
    },
    [cityMap]
  );

  // Start fresh shift in any chosen preset or searched Brazilian city
  const startNewGameForPreset = useCallback(
    (preset: CityPreset) => {
      const mapForCity = buildCityMapForPreset(preset);
      setActivePreset(preset);
      if (CITY_PRESETS.some(c => c.id === preset.id)) {
        setSelectedCityId(preset.id);
      }
      const fresh = newGame(preset.name, preset.center, mapForCity.places, preset.state);
      fresh.money = masterSettingsRef.current.startingMoney;
      gameRef.current = applyMandatoryStateSkin(
        fresh,
        mandatoryStateSkinRef.current,
        masterSettingsRef.current
      );
      cityControlRef.current = 100;
      fastResolvedRef.current = 0;
      endlessRef.current = false;
      inFlightRoutesRef.current.clear();

      setSpeed(1);
      setBuildMode('PM');
      setSelectedCallId(null);
      setSelectedBaseId(null);
      setSelectedPlaceId(null);
      setHoveredCallId(null);
      setDrawerTab('calls');
      setDrawerOpen(true);
      setPhase2Banner(false);
      setPhase3Banner(false);
      setCopomOpen(false);
      setDispatchRecords([]);
      setScreen('PLAYING');
      clearSavedSession();
      setSavedSession(null);

      if (CITY_PRESETS.some(c => c.id === preset.id)) {
        const nextRecs = saveRecords({ lastCityId: preset.id });
        setRecords(nextRecs);
      }
      syncUI();
      setTimeout(() => mapRef.current?.resetView(), 30);

      // Hydrate real local hospitals, UPAs, and schools from OpenStreetMap in background
      void fetchRealCityPlaces(preset.center, mapForCity.places).then(realPlaces => {
        const cur = gameRef.current;
        if (
          cur.city === preset.name &&
          cur.calls.length === 0 &&
          !cur.vehicles.some(v => v.school || v.status === 'transportando')
        ) {
          cur.places = realPlaces;
          syncUI();
        }
      });
    },
    [applyMandatoryStateSkin, syncUI]
  );

  const startNewGame = useCallback(
    (cityId: string) => {
      const preset = CITY_PRESETS.find(c => c.id === cityId) ?? CITY_PRESETS[0];
      startNewGameForPreset(preset);
    },
    [startNewGameForPreset]
  );

  const resumeSavedGame = useCallback(() => {
    if (!savedSession) return;
    const preset =
      savedSession.customPreset ??
      CITY_PRESETS.find(c => c.id === savedSession.cityId) ??
      CITY_PRESETS[0];
    setActivePreset(preset);
    if (CITY_PRESETS.some(c => c.id === preset.id)) {
      setSelectedCityId(preset.id);
    }
    const restored = structuredClone(savedSession.game);
    if (!restored.places || restored.places.length === 0) {
      restored.places = structuredClone(buildCityMapForPreset(preset).places);
    }
    gameRef.current = applyMandatoryStateSkin(
      restored,
      mandatoryStateSkinRef.current,
      masterSettingsRef.current
    );
    cityControlRef.current = savedSession.cityControl;
    fastResolvedRef.current = savedSession.fastResolvedCount;
    endlessRef.current = savedSession.endlessMode;

    setSpeed(1);
    setBuildMode(restored.bases.length === 0 ? 'PM' : null);
    setSelectedCallId(null);
    setSelectedBaseId(null);
    setSelectedPlaceId(null);
    setPhase2Banner(false);
    setPhase3Banner(false);
    setScreen('PLAYING');
    syncUI();
    setTimeout(() => mapRef.current?.resetView(), 30);
  }, [applyMandatoryStateSkin, savedSession, syncUI]);

  const handleDeleteSave = useCallback(() => {
    clearSavedSession();
    setSavedSession(null);
    setRecords(loadRecords());
    setScreen('TITLE_MENU');
  }, []);

  const handleLoadCloud = useCallback(
    (snapshot: CloudGameSnapshot) => {
      const preset = snapshot.preset;
      setActivePreset(preset);
      if (CITY_PRESETS.some(c => c.id === preset.id)) {
        setSelectedCityId(preset.id);
      }
      const restored = structuredClone(snapshot.game);
      if (!restored.places || restored.places.length === 0) {
        restored.places = structuredClone(buildCityMapForPreset(preset).places);
      }
      gameRef.current = applyMandatoryStateSkin(
        restored,
        mandatoryStateSkinRef.current,
        masterSettingsRef.current
      );
      cityControlRef.current = snapshot.cityControl;
      fastResolvedRef.current = snapshot.fastResolvedCount;
      endlessRef.current = snapshot.endlessMode;

      setSpeed(1);
      setBuildMode(restored.bases.length === 0 ? 'PM' : null);
      setSelectedCallId(null);
      setSelectedBaseId(null);
      setSelectedPlaceId(null);
      setHoveredCallId(null);
      setPhase2Banner(false);
      setPhase3Banner(false);
      setScreen('PLAYING');

      const sess: SavedSession = {
        cityId: preset.id,
        customPreset: preset.id.startsWith('custom:') ? preset : undefined,
        game: restored,
        cityControl: snapshot.cityControl,
        fastResolvedCount: snapshot.fastResolvedCount,
        endlessMode: snapshot.endlessMode,
        savedAt: Date.now(),
      };
      saveSession(sess);
      setSavedSession(sess);
      syncUI();
      setTimeout(() => mapRef.current?.resetView(), 30);
    },
    [applyMandatoryStateSkin, syncUI]
  );

  const cloudSnapshot = useMemo<CloudGameSnapshot>(
    () => ({
      preset: activePreset,
      game: uiGame,
      cityControl: uiControl,
      fastResolvedCount: uiFastResolved,
      endlessMode: uiEndless,
      skinId: mandatoryStateSkin?.active ? mandatoryStateSkin.id : undefined,
      skinMandatory: Boolean(masterSettings.mandatorySkin && mandatoryStateSkin?.active),
    }),
    [
      activePreset,
      mandatoryStateSkin,
      masterSettings.mandatorySkin,
      uiControl,
      uiEndless,
      uiFastResolved,
      uiGame,
    ]
  );

  // Actions
  const handlePlaceBase = useCallback(
    (agency: Agency, pos: Pos) => {
      const before = gameRef.current;
      const after = build(before, agency, pos);
      if (after === before) {
        soundFX.playError();
        return;
      }
      if (before.bases.length === 0) {
        after.nextCallAt = Math.min(after.nextCallAt, after.time + 45);
      }
      gameRef.current = applyMandatoryStateSkin(
        after,
        mandatoryStateSkinRef.current,
        masterSettingsRef.current
      );
      setBuildMode(null);
      soundFX.playBuild();
      mapRef.current?.spawnEffect(pos, AGENCIES[agency].color, `Base ${AGENCIES[agency].short}`);
      syncUI();
    },
    [applyMandatoryStateSkin, syncUI]
  );

  const handleBuyVehicle = useCallback(
    (baseId: string) => {
      const before = gameRef.current;
      const after = buyVehicle(before, baseId);
      if (after === before) {
        soundFX.playError();
        return;
      }
      gameRef.current = applyMandatoryStateSkin(
        after,
        mandatoryStateSkinRef.current,
        masterSettingsRef.current
      );
      const base = after.bases.find(b => b.id === baseId);
      soundFX.playBuyVehicle();
      if (base) {
        mapRef.current?.spawnEffect(base.pos, AGENCIES[base.agency].color, '+1 Viatura');
      }
      syncUI();
    },
    [applyMandatoryStateSkin, syncUI]
  );

  const handleSetVehicleSkin = useCallback(
    (vehicleId: string, skin?: string) => {
      if (!canChangeSkin(auth.currentUser, masterSettingsRef.current)) {
        soundFX.playError();
        return;
      }
      const before = gameRef.current;
      const after = setVehicleSkin(before, vehicleId, skin, skinLibrary, vehicleSkinsRef.current);
      if (after === before) return;
      gameRef.current = after;
      const updated = after.vehicles.find(v => v.id === vehicleId);
      soundFX.playArrive();
      if (updated) {
        const resolved = resolveVehicleSkin(
          updated,
          skinLibrary,
          vehicleSkinsRef.current,
          after.vehicles,
          activeStateRef.current
        );
        mapRef.current?.spawnEffect(updated.pos, resolved.body, resolved.name);
      }
      syncUI();
    },
    [skinLibrary, syncUI]
  );

  const handleSetVehicleType = useCallback(
    (vehicleId: string, nextType: string) => {
      if (!canChangeSkin(auth.currentUser, masterSettingsRef.current)) {
        soundFX.playError();
        return;
      }
      const before = gameRef.current;
      let after = setVehicleType(before, vehicleId, nextType);
      if (after === before) return;
      const updatedVehicle = after.vehicles.find(v => v.id === vehicleId);
      if (updatedVehicle) {
        const org = agencyToSkinOrganization(updatedVehicle.agency);
        const compatible = filterVehicleSkins(
          vehicleSkinsRef.current,
          org,
          nextType,
          activeStateRef.current
        );
        if (compatible.length > 0) {
          after = setVehicleSkin(
            after,
            vehicleId,
            getVehicleSkinToken(compatible[0].id),
            skinLibrary,
            vehicleSkinsRef.current
          );
        }
      }
      gameRef.current = after;
      soundFX.playArrive();
      syncUI();
    },
    [skinLibrary, syncUI]
  );

  const handleSetSkinLibrary = useCallback(
    (nextLibrary: Skin[]) => {
      if (!canChangeSkin(auth.currentUser, masterSettingsRef.current)) {
        soundFX.playError();
        return;
      }
      setSkinLibrary(nextLibrary);
      const validIds = new Set(nextLibrary.map(k => k.id));
      const g = gameRef.current;
      let changed = false;
      for (const v of g.vehicles) {
        if (v.skin && v.skin.startsWith('S') && !validIds.has(v.skin)) {
          v.skin = undefined;
          changed = true;
        }
      }
      if (changed) syncUI();
    },
    [syncUI]
  );

  const handleDispatchVehicle = useCallback(
    (vehicleId: string, callId: string) => {
      const before = gameRef.current;
      const after = dispatch(before, vehicleId, callId);
      if (after === before) {
        soundFX.playError();
        return;
      }
      assignMissingRoutes(after);
      gameRef.current = after;
      const targetCall = after.calls.find(c => c.id === callId);
      soundFX.playDispatch(targetCall?.priority === 'Crítica');
      syncUI();
    },
    [assignMissingRoutes, syncUI]
  );

  const handleAuthorizeIntelligentDispatch = useCallback(
    (vehicleId: string, callId: string): string | null => {
      const current = gameRef.current;
      const simVehicle = current.vehicles.find(v => v.id === vehicleId);
      const simCall = current.calls.find(c => c.id === callId && !c.done);
      if (!simVehicle || !simCall) {
        soundFX.playError();
        return 'Viatura ou ocorrência não localizada.';
      }
      const patrolV = toPatrolVehicle(simVehicle);
      if (!patrolV) {
        soundFX.playError();
        return 'Instituição não habilitada para despacho inteligente.';
      }
      const occ = toEmergencyOccurrence(simCall);
      try {
        const authorized = authorizeDispatch(patrolV, occ, operatorId, true);
        const confirmed = confirmVehicleDispatch(authorized, patrolV);
        const after = dispatch(current, vehicleId, callId, {
          allowPatrolReturn: true,
          operatorLabel,
        });
        if (after === current) {
          soundFX.playError();
          return 'A disponibilidade da viatura mudou. Solicite nova decisão do operador.';
        }
        assignMissingRoutes(after);
        gameRef.current = after;
        setDispatchRecords(prev => [confirmed, ...prev].slice(0, 80));
        soundFX.playDispatch(simCall.priority === 'Crítica');
        mapRef.current?.spawnEffect(
          simCall.pos,
          AGENCIES[simVehicle.agency].color,
          `COPOM · ${simVehicle.id}`
        );
        syncUI();
        return null;
      } catch (err) {
        soundFX.playError();
        return err instanceof Error ? err.message : 'Falha ao autorizar despacho.';
      }
    },
    [assignMissingRoutes, operatorId, operatorLabel, syncUI]
  );

  const handleRefuseIntelligentDispatch = useCallback(
    (vehicleId: string, callId: string): string | null => {
      const current = gameRef.current;
      const simVehicle = current.vehicles.find(v => v.id === vehicleId);
      const simCall = current.calls.find(c => c.id === callId && !c.done);
      if (!simVehicle || !simCall) {
        soundFX.playError();
        return 'Viatura ou ocorrência não localizada.';
      }
      const patrolV = toPatrolVehicle(simVehicle);
      if (!patrolV) {
        soundFX.playError();
        return 'Instituição não habilitada para despacho inteligente.';
      }
      try {
        const refused = authorizeDispatch(
          patrolV,
          toEmergencyOccurrence(simCall),
          operatorId,
          false
        );
        setDispatchRecords(prev => [refused, ...prev].slice(0, 80));
        soundFX.playSupportDenied();
        return null;
      } catch (err) {
        soundFX.playError();
        return err instanceof Error ? err.message : 'Falha ao recusar recomendação.';
      }
    },
    [operatorId]
  );

  const handleReassignOccupiedVehicle = useCallback(
    (vehicleId: string, callId: string): string | null => {
      const current = gameRef.current;
      const simVehicle = current.vehicles.find(v => v.id === vehicleId);
      const simCall = current.calls.find(c => c.id === callId && !c.done);
      if (!simVehicle || !simCall) {
        soundFX.playError();
        return 'Viatura ou ocorrência não localizada.';
      }
      const patrolV = toPatrolVehicle(simVehicle);
      if (!patrolV) {
        soundFX.playError();
        return 'Instituição não habilitada para despacho inteligente.';
      }
      try {
        const reassigned = authorizeOccupiedVehicleReassignment(
          patrolV,
          toEmergencyOccurrence(simCall),
          operatorId
        );
        const after = dispatch(current, vehicleId, callId, {
          allowReassignOccupied: true,
          operatorLabel,
        });
        if (after === current) {
          soundFX.playError();
          return 'Não foi possível remanejar a viatura selecionada.';
        }
        assignMissingRoutes(after);
        gameRef.current = after;
        setDispatchRecords(prev => [
          reassigned,
          ...prev
            .map(r =>
              r.vehicleId === vehicleId &&
              (r.status === 'DESPACHADO' || r.status === 'EM_DESLOCAMENTO')
                ? { ...r, status: 'CANCELADO' as const }
                : r
            )
            .slice(0, 79),
        ]);
        soundFX.playDispatch(true);
        mapRef.current?.spawnEffect(
          simCall.pos,
          '#f59e0b',
          `Remanejada · ${simVehicle.id}`
        );
        syncUI();
        return null;
      } catch (err) {
        soundFX.playError();
        return err instanceof Error ? err.message : 'Falha ao remanejar viatura.';
      }
    },
    [assignMissingRoutes, operatorId, operatorLabel, syncUI]
  );

  const handleCancelDispatchRecord = useCallback(
    (recordId: string) => {
      const target = dispatchRecords.find(r => r.id === recordId);
      if (!target) return;
      const before = gameRef.current;
      const after = cancelVehicleDispatch(
        before,
        target.vehicleId,
        target.occurrenceId,
        operatorLabel
      );
      if (after !== before) {
        assignMissingRoutes(after);
        gameRef.current = after;
        syncUI();
      }
      setDispatchRecords(prev =>
        prev.map(r => (r.id === recordId ? { ...r, status: 'CANCELADO' } : r))
      );
      soundFX.playSupportDenied();
    },
    [assignMissingRoutes, dispatchRecords, operatorLabel, syncUI]
  );

  const handleQuickDispatchCall = useCallback(
    (callId: string) => {
      let current = gameRef.current;
      const call = current.calls.find(c => c.id === callId && !c.done);
      if (!call) return;
      const missing = getMissingAgencies(current, call);
      const missingCopom = callNeedsIntelligentDispatch(call, current.vehicles);
      const nonCopomMissing = missing.filter(a => a !== 'PM' && a !== 'GM');

      let dispatchedAny = false;
      for (const agency of nonCopomMissing) {
        const nearest = findNearestAvailableVehicle(current, agency, call.pos);
        if (nearest) {
          current = dispatch(current, nearest.id, call.id);
          dispatchedAny = true;
        }
      }
      if (dispatchedAny) {
        assignMissingRoutes(current);
        gameRef.current = current;
        soundFX.playDispatch(call.priority === 'Crítica');
        syncUI();
      }
      // Never auto-dispatch PM/GCM: open COPOM Assisted panel for operator confirmation
      if (missingCopom.length > 0) {
        setSelectedCallId(call.id);
        setOpsOpen(false);
        setChatOpen(false);
        setCopomOpen(true);
        return;
      }
      if (!dispatchedAny) {
        soundFX.playError();
      }
    },
    [assignMissingRoutes, syncUI]
  );

  const handleGuardSchool = useCallback(
    (vehicleId: string, schoolId: string) => {
      const before = gameRef.current;
      const after = guardSchool(before, vehicleId, schoolId);
      if (after === before) {
        soundFX.playError();
        return;
      }
      assignMissingRoutes(after);
      gameRef.current = after;
      soundFX.playDispatch();
      syncUI();
    },
    [assignMissingRoutes, syncUI]
  );

  const handleQuickGuardSchool = useCallback(
    (schoolId: string) => {
      const current = gameRef.current;
      const school = current.places?.find(p => p.id === schoolId && p.kind === 'escola');
      if (!school) return;
      const unit =
        findNearestAvailableVehicle(current, 'GM', school.pos) ??
        findNearestAvailableVehicle(current, 'PM', school.pos) ??
        findNearestAvailableVehicle(current, null, school.pos);
      if (!unit) {
        soundFX.playError();
        return;
      }
      handleGuardSchool(unit.id, schoolId);
    },
    [handleGuardSchool]
  );

  const handleOpenShelter = useCallback(
    (schoolId: string) => {
      const before = gameRef.current;
      const after = openShelter(before, schoolId);
      if (after === before) {
        soundFX.playError();
        return;
      }
      gameRef.current = after;
      const school = after.places?.find(p => p.id === schoolId);
      soundFX.playBuild();
      if (school) {
        mapRef.current?.spawnEffect(school.pos, '#f97316', 'Abrigo · 40 vagas');
      }
      syncUI();
    },
    [syncUI]
  );

  const handleTriggerFlood = useCallback(() => {
    const before = gameRef.current;
    const after = startFlood(before);
    if (after === before) {
      soundFX.playError();
      return;
    }
    after.nextCallAt = Math.min(after.nextCallAt, after.time + 50);
    gameRef.current = after;
    soundFX.playFloodAlert();
    mapRef.current?.triggerShake(5.5);
    syncUI();
  }, [syncUI]);

  const handleAnswerSupport = useCallback(
    (callId: string, approve: boolean) => {
      const before = gameRef.current;
      const callBefore = before.calls.find(c => c.id === callId);
      const req = callBefore?.request;
      const after = answerSupport(before, callId, approve);
      if (after === before) {
        soundFX.playError();
        return;
      }
      gameRef.current = after;
      if (approve) {
        soundFX.playSupportAuthorized(req?.agency ?? 'PM');
        setSelectedCallId(callId);
        setSelectedBaseId(null);
        setSelectedPlaceId(null);
        if (callBefore && req) {
          mapRef.current?.spawnEffect(
            callBefore.pos,
            AGENCIES[req.agency].color,
            `Apoio ${AGENCIES[req.agency].short} · Crítica`
          );
        }
      } else {
        soundFX.playSupportDenied();
        if (callBefore) {
          mapRef.current?.spawnEffect(callBefore.pos, '#f59e0b', 'Apoio negado (-40%)');
        }
      }
      syncUI();
    },
    [syncUI]
  );

  const handleDeployEagle = useCallback(
    (callId: string) => {
      if (!emergencyConfig.eagleEnabled) {
        soundFX.playError();
        return;
      }
      if (emergencyConfig.eagleAdminOnly && !isAdminMaster(auth.currentUser)) {
        soundFX.playError();
        return;
      }
      const before = gameRef.current;
      const callBefore = before.calls.find(c => c.id === callId);
      const after = deployEagleToCall(
        before,
        callId,
        isAdminMaster(auth.currentUser) ? 'ADMIN_MASTER' : 'SISTEMA'
      );
      if (after === before) {
        soundFX.playError();
        return;
      }
      gameRef.current = after;
      soundFX.playEagleTakeoff();
      if (callBefore) {
        mapRef.current?.spawnEffect(callBefore.pos, AGENCIES.AGUIA.color, 'Águia em voo');
      }
      syncUI();
    },
    [emergencyConfig.eagleAdminOnly, emergencyConfig.eagleEnabled, syncUI]
  );

  const handleRequestManualSupport = useCallback(
    (callId: string, agency: Agency) => {
      if (agency === 'AGUIA') {
        handleDeployEagle(callId);
        return;
      }
      const before = gameRef.current;
      const callBefore = before.calls.find(c => c.id === callId);
      const after = requestManualSupport(
        before,
        callId,
        agency,
        'Central 190',
        emergencyConfig,
        isAdminMaster(auth.currentUser) ? 'ADMIN_MASTER' : 'SISTEMA'
      );
      if (after === before) {
        soundFX.playError();
        return;
      }
      assignMissingRoutes(after);
      gameRef.current = after;
      soundFX.playSupportAuthorized(agency);
      if (callBefore) {
        mapRef.current?.spawnEffect(
          callBefore.pos,
          AGENCIES[agency].color,
          `Apoio ${AGENCIES[agency].short}`
        );
      }
      syncUI();
    },
    [assignMissingRoutes, emergencyConfig, handleDeployEagle, syncUI]
  );

  const handleAssignInvestigation = useCallback(
    (callId: string) => {
      if (!emergencyConfig.pcEnabled) {
        soundFX.playError();
        return;
      }
      const before = gameRef.current;
      const after = assignInvestigationToCivilPolice(before, callId);
      if (after === before) {
        soundFX.playError();
        return;
      }
      gameRef.current = after;
      soundFX.playDispatch(false);
      setOpsTab('pc');
      setOpsOpen(true);
      setChatOpen(false);
      syncUI();
    },
    [emergencyConfig.pcEnabled, syncUI]
  );

  const handleUpdateInvestigation = useCallback(
    (
      investigationId: string,
      patch: {
        status?: InvestigationStatus;
        notes?: string;
        report?: string;
        timelineText?: string;
      }
    ) => {
      const before = gameRef.current;
      const after = updateInvestigation(before, investigationId, patch);
      if (after === before) return;
      gameRef.current = after;
      if (patch.status === 'CONCLUIDA') {
        soundFX.playResolved(true);
      } else {
        soundFX.playArrive();
      }
      syncUI();
    },
    [syncUI]
  );

  const handlePlaceEagleBaseOnMap = useCallback(
    (pos: Pos) => {
      const before = gameRef.current;
      const after = configureEagleBase(before, pos, emergencyConfig.eagleBaseName);
      gameRef.current = applyMandatoryStateSkin(
        after,
        mandatoryStateSkinRef.current,
        masterSettingsRef.current
      );
      setEagleBaseMode(false);
      soundFX.playBuild();
      mapRef.current?.spawnEffect(pos, AGENCIES.AGUIA.color, emergencyConfig.eagleBaseName || 'Base Águia');
      if (auth.currentUser && isAdminMaster(auth.currentUser)) {
        const updatedCfg: EmergencySystemConfig = {
          ...emergencyConfig,
          eagleBaseLon: Number(pos[0].toFixed(5)),
          eagleBaseLat: Number(pos[1].toFixed(5)),
        };
        setEmergencyConfig(updatedCfg);
        void updateEmergencyConfig(auth.currentUser, updatedCfg).catch(() => {});
      }
      syncUI();
    },
    [applyMandatoryStateSkin, emergencyConfig, syncUI]
  );

  const handleMapClickEmpty = useCallback(
    (pos: Pos) => {
      if (eagleBaseMode) {
        handlePlaceEagleBaseOnMap(pos);
      } else if (buildMode) {
        handlePlaceBase(buildMode, pos);
      } else {
        setSelectedCallId(null);
        setSelectedBaseId(null);
        setSelectedPlaceId(null);
      }
    },
    [buildMode, eagleBaseMode, handlePlaceBase, handlePlaceEagleBaseOnMap]
  );

  const handleToggleMute = useCallback(() => {
    const next = soundFX.toggleMute();
    setMuted(next);
  }, []);

  const handleChatSignIn = useCallback(async () => {
    await signInWithPopup(auth, googleProvider);
  }, []);

  const playerSkinBadge = useMemo(() => {
    if (mandatoryStateSkin?.active) {
      const preset = VEHICLE_SKINS.find(p => p.id === mandatoryStateSkin.preset);
      return {
        name: mandatoryStateSkin.name || `Skin Oficial ${activePreset.state}`,
        color: preset?.body ?? '#f59e0b',
        id: mandatoryStateSkin.id,
      };
    }
    const firstVehicle = uiGame.vehicles[0];
    if (firstVehicle) {
      const resolved = resolveVehicleSkin(
        firstVehicle,
        skinLibrary,
        vehicleSkins,
        uiGame.vehicles,
        activePreset.state
      );
      return {
        name: resolved.name,
        color: resolved.body,
        id: firstVehicle.skin && !firstVehicle.skin.startsWith('data:') ? firstVehicle.skin : 'default',
      };
    }
    return {
      name: `Padrão ${activePreset.state}`,
      color: '#2563eb',
      id: 'default',
    };
  }, [activePreset.state, mandatoryStateSkin, skinLibrary, uiGame.vehicles, vehicleSkins]);

  // Compute preview route when hovering/selecting an unassigned call or unguarded school
  const previewRoute = useMemo<Pos[] | null>(() => {
    const targetId = hoveredCallId || selectedCallId;
    if (targetId) {
      const call = uiGame.calls.find(c => c.id === targetId && !c.done);
      if (!call) return null;
      const missing = getMissingAgencies(uiGame, call);
      if (missing.length === 0) return null;
      const nearest = findNearestAvailableVehicle(uiGame, missing[0], call.pos);
      if (!nearest) return null;
      if (nearest.agency === 'AGUIA') return [nearest.pos, call.pos];
      return findRoute(cityMap, nearest.pos, call.pos);
    }

    if (selectedPlaceId) {
      const place = uiGame.places?.find(p => p.id === selectedPlaceId && p.kind === 'escola');
      if (!place) return null;
      if (uiGame.vehicles.some(v => v.school === place.id)) return null;
      const unit =
        findNearestAvailableVehicle(uiGame, 'GM', place.pos) ??
        findNearestAvailableVehicle(uiGame, 'PM', place.pos) ??
        findNearestAvailableVehicle(uiGame, null, place.pos);
      if (!unit) return null;
      return findRoute(cityMap, unit.pos, place.pos);
    }

    return null;
  }, [cityMap, hoveredCallId, selectedCallId, selectedPlaceId, uiGame]);

  // Global keyboard shortcuts while playing
  useEffect(() => {
    if (screen !== 'PLAYING' && screen !== 'PAUSED') return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (e.key === 'Escape') {
        if (screen === 'PAUSED') {
          setScreen('PLAYING');
        } else if (eagleBaseMode) {
          setEagleBaseMode(false);
        } else if (copomOpen) {
          setCopomOpen(false);
        } else if (opsOpen) {
          setOpsOpen(false);
        } else if (chatOpen) {
          setChatOpen(false);
        } else if (buildMode) {
          setBuildMode(null);
        } else if (selectedCallId || selectedBaseId || selectedPlaceId) {
          setSelectedCallId(null);
          setSelectedBaseId(null);
          setSelectedPlaceId(null);
        } else {
          setScreen('PAUSED');
        }
        return;
      }

      if (screen !== 'PLAYING') return;

      if (e.code === 'Space') {
        e.preventDefault();
        setSpeed(prev => (prev === 0 ? 1 : 0));
      } else if (e.key === '1') {
        setSpeed(1);
      } else if (e.key === '2') {
        setSpeed(2);
      } else if (e.key === '3' || e.key === '4') {
        setSpeed(4);
      } else if ((e.key === 'f' || e.key === 'F') && selectedCallId) {
        handleQuickDispatchCall(selectedCallId);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    buildMode,
    chatOpen,
    copomOpen,
    eagleBaseMode,
    handleQuickDispatchCall,
    opsOpen,
    screen,
    selectedBaseId,
    selectedCallId,
    selectedPlaceId,
  ]);

  // Main 60fps Game Simulation Loop
  useEffect(() => {
    if (screen !== 'PLAYING') return;

    let rafId = 0;
    let lastTs = performance.now();
    let lastUiSync = performance.now();

    const step = (ts: number) => {
      const dt = Math.min((ts - lastTs) / 1000, 0.05);
      lastTs = ts;

      if (speed > 0) {
        let g = gameRef.current;
        const simSec = dt * speed * SIM_SECONDS_PER_REAL_SEC;

        assignMissingRoutes(g);

        const { game: nextGame, events } = tickWithEvents(g, simSec);
        g = nextGame;
        assignMissingRoutes(g);

        let needsImmediateUiSync = false;

        if (events.floodStarted) {
          soundFX.playFloodAlert();
          mapRef.current?.triggerShake(5.5);
          g.nextCallAt = Math.min(g.nextCallAt, g.time + 60);
          needsImmediateUiSync = true;
        }

        // Spawn calls once player has at least one base (prioritize pending flood calls during a storm)
        if (g.bases.length > 0 && g.time >= g.nextCallAt) {
          const activeCalls = g.calls.filter(c => !c.done);
          const phase2 = unlocked(g).length > 1;
          const isFloodPending = (g.pendingFlood ?? 0) > 0;
          const maxActive = isFloodPending ? 7 : phase2 ? 6 : 3;

          if (activeCalls.length < maxActive) {
            const realPool = realStreetsRef.current;
            const loc =
              realPool.length >= 6
                ? realPool[Math.floor(Math.random() * realPool.length)]
                : pickRandomCallLocation(
                    cityMap,
                    activeCalls.map(c => c.pos),
                    g.bases.map(b => b.pos),
                    phase2
                  );
            g = addCall(g, loc.street, loc.pos, isFloodPending);
            const created = g.calls[g.calls.length - 1];
            if (created.displaced) {
              soundFX.playFloodAlert();
              mapRef.current?.triggerShake(5);
              mapRef.current?.spawnEffect(created.pos, '#38bdf8', 'ALAGAMENTO');
            } else if (created.priority === 'Crítica') {
              soundFX.playCriticalCall();
              mapRef.current?.triggerShake(4.5);
              mapRef.current?.spawnEffect(created.pos, '#ef4444', 'CRÍTICA');
            } else {
              soundFX.playCall(created.priority);
              mapRef.current?.spawnEffect(
                created.pos,
                created.priority === 'Alta' ? '#f59e0b' : '#38bdf8'
              );
            }
            needsImmediateUiSync = true;
          }

          if ((g.pendingFlood ?? 0) > 0) {
            g.nextCallAt = g.time + 110 + Math.random() * 60;
          } else {
            const baseInterval = phase2 ? 240 : 340;
            const ramp = Math.min(110, g.resolved * 6);
            const jitter = Math.random() * 110;
            g.nextCallAt = g.time + Math.max(150, baseInterval - ramp + jitter);
          }
        }

        for (const arr of events.arrived) {
          soundFX.playArrive();
          mapRef.current?.spawnEffect(arr.pos, AGENCIES[arr.agency].color);
          needsImmediateUiSync = true;
        }

        for (const req of events.supportRequested) {
          soundFX.playSupportRequest();
          mapRef.current?.triggerShake(3);
          mapRef.current?.spawnEffect(
            req.pos,
            '#f59e0b',
            `Rádio ${req.from}: ${AGENCIES[req.agency].short}?`
          );
          needsImmediateUiSync = true;
        }

        for (const res of events.resolved) {
          soundFX.playResolved(res.fast);
          if (res.fast) fastResolvedRef.current += 1;
          cityControlRef.current = Math.min(100, cityControlRef.current + (res.fast ? 7 : 3));
          const netPay = res.pay + (res.shelterDelta ?? 0);
          const suffix =
            res.unhoused && res.unhoused > 0
              ? ` · ${res.unhoused} sem abrigo`
              : res.shelterDelta && res.shelterDelta > 0
                ? ' · Acolhidos'
                : res.fast
                  ? ' · Rápido'
                  : '';
          mapRef.current?.spawnEffect(
            res.pos,
            res.unhoused && res.unhoused > 0 ? '#f59e0b' : '#10b981',
            `${netPay >= 0 ? '+' : ''}${formatMoney(netPay)}${suffix}`
          );
          needsImmediateUiSync = true;
        }

        for (const lost of events.lostCalls) {
          soundFX.playCallLost();
          cityControlRef.current = Math.max(0, cityControlRef.current - 8);
          mapRef.current?.triggerShake(4);
          mapRef.current?.spawnEffect(
            lost.pos,
            '#f59e0b',
            `Transferida à regional · -${formatMoney(lost.penalty)}`
          );
          needsImmediateUiSync = true;
        }

        for (const sc of events.schoolCompleted) {
          soundFX.playResolved(true);
          cityControlRef.current = Math.min(100, cityControlRef.current + 3);
          mapRef.current?.spawnEffect(sc.pos, '#14b8a6', `+${formatMoney(sc.pay)} · Escola`);
          needsImmediateUiSync = true;
        }

        for (const del of events.patientDelivered) {
          soundFX.playArrive();
          mapRef.current?.spawnEffect(del.pos, '#fb7185', 'Paciente entregue');
          needsImmediateUiSync = true;
        }

        for (const mStart of events.maintenanceStarted) {
          mapRef.current?.spawnEffect(mStart.pos, '#f59e0b', 'Manutenção · -R$ 1.500');
          needsImmediateUiSync = true;
        }

        for (const mDone of events.maintenanceDone) {
          soundFX.playArrive();
          mapRef.current?.spawnEffect(mDone.pos, '#10b981', `${mDone.vehicleId} pronta`);
          needsImmediateUiSync = true;
        }

        if (
          events.hourlyBill !== null ||
          events.transportStarted.length > 0 ||
          events.returned.length > 0
        ) {
          needsImmediateUiSync = true;
        }

        if (events.unlockedPhase2) {
          soundFX.playUnlock();
          setPhase2Banner(true);
          needsImmediateUiSync = true;
        }

        if (events.unlockedPhase3) {
          soundFX.playUnlock();
          setPhase3Banner(true);
          needsImmediateUiSync = true;
        }

        // Drain City Control gently when calls remain unattended beyond fast SLA
        let overdueDrain = 0;
        for (const c of g.calls) {
          if (c.done) continue;
          const waited = g.time - c.openedAt;
          const isBeingWorked = c.work < CALL_WORK_TOTAL;
          if (waited > FAST_RESPONSE_WINDOW && !isBeingWorked) {
            const mult = c.priority === 'Crítica' ? 1.5 : c.priority === 'Alta' ? 1.0 : 0.65;
            overdueDrain += 0.011 * mult * simSec;
          }
        }
        if (overdueDrain > 0) {
          cityControlRef.current = Math.max(0, cityControlRef.current - overdueDrain);
        }

        gameRef.current = g;

        if (!endlessRef.current && g.resolved >= masterSettingsRef.current.shiftTarget) {
          const updated = saveRecords({
            bestResolved: g.resolved,
            bestMoney: g.money,
            shiftsCompleted: records.shiftsCompleted + 1,
            lastCityId: cityPreset.id,
          });
          setRecords(updated);
          clearSavedSession();
          setSavedSession(null);
          soundFX.playUnlock();
          syncUI();
          setScreen('VICTORY');
          return;
        }

        if (cityControlRef.current <= 0) {
          const updated = saveRecords({
            bestResolved: g.resolved,
            bestMoney: g.money,
            lastCityId: cityPreset.id,
          });
          setRecords(updated);
          clearSavedSession();
          setSavedSession(null);
          soundFX.playError();
          syncUI();
          setScreen('GAME_OVER');
          return;
        }

        if (ts - lastSavedRef.current > 6000 && g.bases.length > 0) {
          lastSavedRef.current = ts;
          const sess: SavedSession = {
            cityId: cityPreset.id,
            customPreset: cityPreset.id.startsWith('custom:') ? cityPreset : undefined,
            game: g,
            cityControl: cityControlRef.current,
            fastResolvedCount: fastResolvedRef.current,
            endlessMode: endlessRef.current,
            savedAt: Date.now(),
          };
          saveSession(sess);
          setSavedSession(sess);
          saveRecords({
            bestResolved: g.resolved,
            bestMoney: g.money,
            ...(CITY_PRESETS.some(c => c.id === cityPreset.id) ? { lastCityId: cityPreset.id } : {}),
          });
        }

        if (needsImmediateUiSync || ts - lastUiSync >= 85) {
          lastUiSync = ts;
          syncUI();
        }
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [assignMissingRoutes, cityMap, cityPreset, records.shiftsCompleted, screen, speed, syncUI]);

  const openInvestigationsCount = useMemo(
    () => (uiGame.investigations ?? []).filter(i => i.status !== 'CONCLUIDA').length,
    [uiGame.investigations]
  );

  const copomPendingCount = useMemo(
    () =>
      uiGame.calls.filter(
        c => !c.done && callNeedsIntelligentDispatch(c, uiGame.vehicles).length > 0
      ).length,
    [uiGame.calls, uiGame.vehicles]
  );

  // Synchronize live COPOM DispatchRecord statuses (DESPACHADO -> EM_DESLOCAMENTO -> CONCLUIDO / CANCELADO)
  useEffect(() => {
    setDispatchRecords(prev => {
      if (prev.length === 0) return prev;
      let changed = false;
      const next = prev.map(rec => {
        if (rec.status !== 'DESPACHADO' && rec.status !== 'EM_DESLOCAMENTO') {
          return rec;
        }
        const call = uiGame.calls.find(c => c.id === rec.occurrenceId);
        const vehicle = uiGame.vehicles.find(v => v.id === rec.vehicleId);
        if (!call) return rec;
        if (call.done) {
          changed = true;
          return {
            ...rec,
            status: call.lost ? ('CANCELADO' as const) : ('CONCLUIDO' as const),
          };
        }
        if (
          rec.status === 'DESPACHADO' &&
          vehicle &&
          vehicle.call === rec.occurrenceId &&
          (vehicle.status === 'deslocando' || vehicle.status === 'no_local')
        ) {
          changed = true;
          return { ...rec, status: 'EM_DESLOCAMENTO' as const };
        }
        return rec;
      });
      return changed ? next : prev;
    });
  }, [uiGame.calls, uiGame.vehicles]);

  const adminModalElement =
    adminModalOpen && currentUser && isAdminMasterUser ? (
      <AdminMasterModal
        user={currentUser}
        currentStateCode={activePreset.state}
        cityCenter={activePreset.center}
        masterSettings={masterSettings}
        emergencyConfig={emergencyConfig}
        initialTab={adminInitialTab}
        onSettingsUpdated={nextSettings => {
          setMasterSettings(nextSettings);
          const updated = applyMandatoryStateSkin(
            gameRef.current,
            mandatoryStateSkinRef.current,
            nextSettings
          );
          if (updated !== gameRef.current) {
            gameRef.current = updated;
            syncUI();
          }
        }}
        onEmergencyConfigUpdated={nextCfg => {
          setEmergencyConfig(nextCfg);
          if (
            nextCfg.eagleEnabled &&
            nextCfg.eagleBaseLon !== null &&
            nextCfg.eagleBaseLat !== null &&
            screen === 'PLAYING'
          ) {
            const pos = resolveEagleBasePos(activePreset.center, nextCfg);
            gameRef.current = applyMandatoryStateSkin(
              configureEagleBase(gameRef.current, pos, nextCfg.eagleBaseName),
              mandatoryStateSkinRef.current,
              masterSettingsRef.current
            );
            syncUI();
          }
        }}
        onStartPlaceEagleBase={() => {
          setAdminModalOpen(false);
          setOpsOpen(false);
          setChatOpen(false);
          setBuildMode(null);
          setEagleBaseMode(true);
        }}
        onStateSkinUpdated={(uf, skin) => {
          if (uf === activePreset.state) {
            setMandatoryStateSkin(skin);
            setMandatorySkinNotice(
              skin && skin.active
                ? null
                : 'Skin obrigatória ainda não configurada para este estado.'
            );
            const updated = applyMandatoryStateSkin(
              gameRef.current,
              skin,
              masterSettingsRef.current
            );
            if (updated !== gameRef.current) {
              gameRef.current = updated;
              syncUI();
            }
          }
        }}
        onVehicleSkinsUpdated={(uf, activeForState) => {
          if (uf.toUpperCase() === activePreset.state.toUpperCase()) {
            setVehicleSkins(activeForState);
            vehicleSkinsRef.current = activeForState;
            const updated = applyMandatoryStateSkin(
              gameRef.current,
              mandatoryStateSkinRef.current,
              masterSettingsRef.current,
              activeForState,
              uf
            );
            if (updated !== gameRef.current) {
              gameRef.current = updated;
              syncUI();
            }
          }
        }}
        onClose={() => setAdminModalOpen(false)}
      />
    ) : null;

  if (screen === 'ONLINE') {
    return (
      <>
        <OnlineMode
          currentUser={currentUser}
          skinLibrary={skinLibrary}
          onExit={() => setScreen('TITLE_MENU')}
        />
        {adminModalElement}
      </>
    );
  }

  if (screen === 'VOICE_CHAT') {
    return (
      <>
        <VoiceChatRooms
          currentUser={currentUser}
          onExit={() => setScreen('TITLE_MENU')}
        />
        {adminModalElement}
      </>
    );
  }

  if (screen === 'TITLE_MENU') {
    return (
      <>
        <TitleScreen
          selectedCityId={selectedCityId}
          onSelectCity={setSelectedCityId}
          onStartNew={startNewGame}
          onStartCustomCity={startNewGameForPreset}
          onLoadCloud={handleLoadCloud}
          savedSession={savedSession}
          onResumeSaved={resumeSavedGame}
          records={records}
          isAdminMasterUser={isAdminMasterUser}
          onOpenAdmin={() => {
            setAdminInitialTab('states');
            setAdminModalOpen(true);
          }}
          onOpenOnline={() => setScreen('ONLINE')}
          onOpenVoiceChat={() => setScreen('VOICE_CHAT')}
        />
        {adminModalElement}
      </>
    );
  }

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#0b111a]">
      {/* Real MapLibre GL 2D/3D Map (OpenFreeMap) with Canvas Fallback */}
      <MapLibreView
        ref={mapRef}
        cityMap={cityMap}
        gameRef={gameRef}
        buildMode={buildMode}
        eagleBaseMode={eagleBaseMode}
        selectedCallId={selectedCallId}
        selectedBaseId={selectedBaseId}
        selectedPlaceId={selectedPlaceId}
        hoveredCallId={hoveredCallId}
        previewRoute={previewRoute}
        skinLibrary={skinLibrary}
        vehicleSkins={vehicleSkins}
        cityState={activePreset.state}
        tilt={tilt}
        isPaused={screen !== 'PLAYING' || speed === 0}
        onMapClickEmpty={handleMapClickEmpty}
        onSelectCall={id => {
          setSelectedCallId(id);
          setSelectedBaseId(null);
          setSelectedPlaceId(null);
          setDrawerTab('calls');
        }}
        onSelectBase={id => {
          setSelectedBaseId(id);
          setSelectedCallId(null);
          setSelectedPlaceId(null);
        }}
        onSelectPlace={id => {
          setSelectedPlaceId(id);
          setSelectedCallId(null);
          setSelectedBaseId(null);
        }}
      />

      {/* Perimeter Dispatch HUD */}
      <DispatchHUD
        game={uiGame}
        cityState={cityPreset.state}
        speed={speed}
        cityControl={uiControl}
        shiftTarget={shiftTarget}
        endlessMode={uiEndless}
        muted={muted}
        buildMode={buildMode}
        selectedCallId={selectedCallId}
        selectedBaseId={selectedBaseId}
        selectedPlaceId={selectedPlaceId}
        drawerTab={drawerTab}
        drawerOpen={drawerOpen}
        phase2Banner={phase2Banner}
        phase3Banner={phase3Banner}
        onDismissPhase2Banner={() => setPhase2Banner(false)}
        onDismissPhase3Banner={() => setPhase3Banner(false)}
        onSetSpeed={setSpeed}
        onToggleMute={handleToggleMute}
        onOpenPause={() => setScreen('PAUSED')}
        onSetDrawerTab={setDrawerTab}
        onToggleDrawer={() => setDrawerOpen(o => !o)}
        onToggleBuildMode={agency => {
          setBuildMode(agency);
          if (agency) {
            setSelectedCallId(null);
            setSelectedBaseId(null);
            setSelectedPlaceId(null);
          }
        }}
        onSelectCall={id => {
          setSelectedCallId(id);
          if (id) {
            setSelectedBaseId(null);
            setSelectedPlaceId(null);
          }
        }}
        onHoverCall={setHoveredCallId}
        onSelectBase={id => {
          setSelectedBaseId(id);
          if (id) {
            setSelectedCallId(null);
            setSelectedPlaceId(null);
          }
        }}
        onSelectPlace={id => {
          setSelectedPlaceId(id);
          if (id) {
            setSelectedCallId(null);
            setSelectedBaseId(null);
          }
        }}
        onQuickDispatchCall={handleQuickDispatchCall}
        onDispatchVehicle={handleDispatchVehicle}
        onAnswerSupport={handleAnswerSupport}
        onGuardSchool={handleGuardSchool}
        onQuickGuardSchool={handleQuickGuardSchool}
        onOpenShelter={handleOpenShelter}
        onTriggerFlood={handleTriggerFlood}
        onBuyVehicle={handleBuyVehicle}
        skinLibrary={skinLibrary}
        vehicleSkins={vehicleSkins}
        onSetSkinLibrary={handleSetSkinLibrary}
        onSetVehicleSkin={handleSetVehicleSkin}
        onSetVehicleType={handleSetVehicleType}
        isAdminMasterUser={isAdminMasterUser}
        canChangeSkins={allowChangeSkins}
        canRemoveSkins={allowRemoveSkins}
        mandatoryStateSkin={mandatoryStateSkin}
        mandatorySkinNotice={mandatorySkinNotice}
        onOpenAdmin={() => {
          setAdminInitialTab('states');
          setAdminModalOpen(true);
        }}
        onOpenAdminVehicleSkins={() => {
          setAdminInitialTab('vehicle_skins');
          setAdminModalOpen(true);
        }}
        chatOpen={chatOpen}
        chatUnreadCount={chatUnreadCount}
        onToggleChat={() => {
          setOpsOpen(false);
          setCopomOpen(false);
          setChatOpen(o => !o);
        }}
        onCloseChat={() => setChatOpen(false)}
        emergencyConfig={emergencyConfig}
        eagleBaseMode={eagleBaseMode}
        opsOpen={opsOpen}
        openInvestigationsCount={openInvestigationsCount}
        onToggleOps={tab => {
          setChatOpen(false);
          setCopomOpen(false);
          if (tab) {
            setOpsTab(tab);
            setOpsOpen(true);
          } else {
            setOpsOpen(o => !o);
          }
        }}
        onCloseOps={() => setOpsOpen(false)}
        onCancelEagleBaseMode={() => setEagleBaseMode(false)}
        onRequestManualSupport={handleRequestManualSupport}
        onAssignInvestigation={handleAssignInvestigation}
        onDeployEagle={handleDeployEagle}
        copomOpen={copomOpen}
        copomPendingCount={copomPendingCount}
        dispatchRecords={dispatchRecords}
        onToggleCopom={callId => {
          setChatOpen(false);
          setOpsOpen(false);
          if (callId) {
            setSelectedCallId(callId);
            setCopomOpen(true);
          } else {
            setCopomOpen(o => !o);
          }
        }}
        onCloseCopom={() => setCopomOpen(false)}
        onAuthorizeIntelligentDispatch={handleAuthorizeIntelligentDispatch}
        onRefuseIntelligentDispatch={handleRefuseIntelligentDispatch}
        cloudSnapshot={cloudSnapshot}
        onLoadCloud={handleLoadCloud}
        tilt={tilt}
        onToggleTilt={() => setTilt(t => !t)}
        onFocusPos={pos => mapRef.current?.panTo(pos)}
        onZoomIn={() => mapRef.current?.zoomBy(1.24)}
        onZoomOut={() => mapRef.current?.zoomBy(0.8)}
        onResetView={() => mapRef.current?.resetView()}
      />

      {/* COPOM Intelligent Assisted Dispatch Drawer (PM & Guarda Civil Municipal) */}
      <IntelligentDispatchDrawer
        open={copomOpen}
        game={uiGame}
        cityMap={cityMap}
        selectedCallId={selectedCallId}
        operatorId={operatorId}
        operatorLabel={operatorLabel}
        records={dispatchRecords}
        onClose={() => setCopomOpen(false)}
        onSelectCall={id => {
          setSelectedCallId(id);
          setSelectedBaseId(null);
          setSelectedPlaceId(null);
        }}
        onFocusPos={pos => mapRef.current?.panTo(pos)}
        onAuthorizeDispatch={handleAuthorizeIntelligentDispatch}
        onRefuseDispatch={handleRefuseIntelligentDispatch}
        onReassignOccupied={handleReassignOccupiedVehicle}
        onCancelRecord={handleCancelDispatchRecord}
      />

      {/* Security Forces & Emergency Operations Drawer (Civil Police, Águia & Units) */}
      <EmergencyOpsDrawer
        open={opsOpen}
        initialTab={opsTab}
        onClose={() => setOpsOpen(false)}
        game={uiGame}
        emergencyConfig={emergencyConfig}
        isAdminMasterUser={isAdminMasterUser}
        onDeployEagle={handleDeployEagle}
        onStartPlaceEagleBase={() => {
          setOpsOpen(false);
          setCopomOpen(false);
          setBuildMode(null);
          setEagleBaseMode(true);
        }}
        onAssignInvestigation={handleAssignInvestigation}
        onUpdateInvestigation={handleUpdateInvestigation}
        onFocusPos={pos => mapRef.current?.panTo(pos)}
      />

      {/* Real-Time In-Game Chat (City, State & General Rooms) */}
      <ChatDrawer
        open={chatOpen}
        onClose={() => setChatOpen(false)}
        user={currentUser}
        cityName={activePreset.name}
        cityState={activePreset.state}
        playerSkinName={playerSkinBadge.name}
        playerSkinColor={playerSkinBadge.color}
        playerSkinId={playerSkinBadge.id}
        isAdminMasterUser={isAdminMasterUser}
        onSignIn={handleChatSignIn}
        onOpenAdminModeration={() => {
          setChatOpen(false);
          setAdminInitialTab('chat');
          setAdminModalOpen(true);
        }}
        onUnreadChange={setChatUnreadCount}
      />

      {/* Pause Modal */}
      {screen === 'PAUSED' && (
        <PauseModal
          game={uiGame}
          muted={muted}
          onResume={() => setScreen('PLAYING')}
          onRestart={() => startNewGameForPreset(activePreset)}
          onReturnTitle={() => {
            setRecords(loadRecords());
            setSavedSession(loadSavedSession());
            setScreen('TITLE_MENU');
          }}
          onDeleteSave={handleDeleteSave}
          onToggleMute={handleToggleMute}
        />
      )}

      {/* Victory / Game Over Modal */}
      {(screen === 'VICTORY' || screen === 'GAME_OVER') && (
        <EndModal
          mode={screen}
          game={uiGame}
          fastResolvedCount={uiFastResolved}
          cityControl={uiControl}
          onContinueEndless={
            screen === 'VICTORY'
              ? () => {
                  endlessRef.current = true;
                  setUiEndless(true);
                  setScreen('PLAYING');
                }
              : undefined
          }
          onPlayAgain={() => startNewGameForPreset(activePreset)}
          onReturnTitle={() => {
            setRecords(loadRecords());
            setSavedSession(loadSavedSession());
            setScreen('TITLE_MENU');
          }}
        />
      )}
      {/* Admin Master Exclusive Control Modal */}
      {adminModalElement}
    </main>
  );
}
