import React, { useState } from 'react';
import {
  BarChart3,
  Building2,
  Car,
  ChevronLeft,
  ChevronRight,
  Cloud,
  CloudRain,
  Crosshair,
  Crown,
  FileSearch,
  GraduationCap,
  Home,
  Hospital,
  Lock,
  MessageSquare,
  Minus,
  Navigation,
  Palette,
  Pause,
  Play,
  Plus,
  Radio,
  Receipt,
  Send,
  Shield,
  ShieldAlert,
  Upload,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import {
  AGENCIES,
  Agency,
  CALL_WORK_TOTAL,
  Call,
  FAST_RESPONSE_WINDOW,
  Game,
  MAINTENANCE_KM_LIMIT,
  SCHOOL_GUARD_REWARD,
  SHELTER_CAPACITY,
  SHELTER_COST,
  VEHICLE_SKINS,
  Vehicle,
  distance,
  findNearestAvailableVehicle,
  formatClock,
  formatMoney,
  formatResponseTime,
  getAverageResponseTime,
  getHourlyOperatingCost,
  getMissingAgencies,
  isFloodActive,
  resolveVehicleSkin,
  unlocked,
} from '../game/engine';
import { Skin } from '../game/skins';
import { StateSkinRecord } from '../game/adminConfig';
import {
  EmergencySystemConfig,
  OCCURRENCE_STATUS_META,
  getAllowedSupportAgencies,
  getOccurrenceStatus,
  isAgencyEnabledByConfig,
} from '../game/emergencySystem';
import {
  VehicleSkin,
  agencyToSkinOrganization,
  filterVehicleSkins,
  getDefaultVehicleType,
  getVehicleSkinToken,
} from '../game/vehicleSkins';
import {
  DISPATCH_STATUS_LABELS,
  DispatchRecord,
  VEHICLE_STATUS_LABELS,
  callNeedsIntelligentDispatch,
  prepareDispatch,
  toEmergencyOccurrence,
  toPatrolVehicles,
} from '../game/intelligentDispatch';
import { CloudGameSnapshot } from '../firebase';
import { SkinsPanel } from './SkinsPanel';
import { StatsContent, StatsPopover, Tutorial } from './OpsPanels';
import { CloudSync } from './CloudSync';

export type SimSpeed = 0 | 1 | 2 | 4;
export type DrawerTab = 'calls' | 'fleet' | 'places' | 'stats';

interface DispatchHUDProps {
  game: Game;
  cityState: string;
  speed: SimSpeed;
  cityControl: number;
  shiftTarget: number;
  endlessMode: boolean;
  muted: boolean;
  buildMode: Agency | null;
  selectedCallId: string | null;
  selectedBaseId: string | null;
  selectedPlaceId: string | null;
  drawerTab: DrawerTab;
  drawerOpen: boolean;
  phase2Banner: boolean;
  phase3Banner: boolean;
  onDismissPhase2Banner: () => void;
  onDismissPhase3Banner: () => void;
  onSetSpeed: (s: SimSpeed) => void;
  onToggleMute: () => void;
  onOpenPause: () => void;
  onSetDrawerTab: (tab: DrawerTab) => void;
  onToggleDrawer: () => void;
  onToggleBuildMode: (agency: Agency | null) => void;
  onSelectCall: (callId: string | null) => void;
  onHoverCall: (callId: string | null) => void;
  onSelectBase: (baseId: string | null) => void;
  onSelectPlace: (placeId: string | null) => void;
  onQuickDispatchCall: (callId: string) => void;
  onDispatchVehicle: (vehicleId: string, callId: string) => void;
  onAnswerSupport: (callId: string, approve: boolean) => void;
  onGuardSchool: (vehicleId: string, schoolId: string) => void;
  onQuickGuardSchool: (schoolId: string) => void;
  onOpenShelter: (schoolId: string) => void;
  onTriggerFlood: () => void;
  onBuyVehicle: (baseId: string) => void;
  skinLibrary: Skin[];
  vehicleSkins: VehicleSkin[];
  onSetSkinLibrary: (skins: Skin[]) => void;
  onSetVehicleSkin: (vehicleId: string, skin?: string) => void;
  onSetVehicleType: (vehicleId: string, vehicleType: string) => void;
  isAdminMasterUser: boolean;
  canChangeSkins: boolean;
  canRemoveSkins: boolean;
  mandatoryStateSkin: StateSkinRecord | null;
  mandatorySkinNotice: string | null;
  onOpenAdmin: () => void;
  onOpenAdminVehicleSkins: () => void;
  chatOpen: boolean;
  chatUnreadCount: number;
  onToggleChat: () => void;
  onCloseChat: () => void;
  emergencyConfig: EmergencySystemConfig;
  eagleBaseMode: boolean;
  opsOpen: boolean;
  openInvestigationsCount: number;
  onToggleOps: (tab?: 'pc' | 'aguia' | 'units') => void;
  onCloseOps: () => void;
  onCancelEagleBaseMode: () => void;
  onRequestManualSupport: (callId: string, agency: Agency) => void;
  onAssignInvestigation: (callId: string) => void;
  onDeployEagle: (callId: string) => void;
  copomOpen: boolean;
  copomPendingCount: number;
  dispatchRecords: DispatchRecord[];
  onToggleCopom: (callId?: string) => void;
  onCloseCopom: () => void;
  onAuthorizeIntelligentDispatch: (vehicleId: string, callId: string) => string | null;
  onRefuseIntelligentDispatch: (vehicleId: string, callId: string) => string | null;
  cloudSnapshot: CloudGameSnapshot;
  onLoadCloud: (snapshot: CloudGameSnapshot) => void;
  tilt: boolean;
  onToggleTilt: () => void;
  onFocusPos: (pos: [number, number]) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetView: () => void;
}

const PRIORITY_RANK: Record<Call['priority'], number> = {
  Crítica: 0,
  Alta: 1,
  Média: 2,
};

const STATUS_LABEL: Record<Vehicle['status'], string> = {
  disponivel: 'Disponível',
  deslocando: 'Deslocando',
  no_local: 'No local',
  retornando: 'Retornando',
  transportando: 'Transportando',
  manutencao: 'Manutenção',
};

export const DispatchHUD: React.FC<DispatchHUDProps> = ({
  game,
  cityState,
  speed,
  cityControl,
  shiftTarget,
  endlessMode,
  muted,
  buildMode,
  selectedCallId,
  selectedBaseId,
  selectedPlaceId,
  drawerTab,
  drawerOpen,
  phase2Banner,
  phase3Banner,
  onDismissPhase2Banner,
  onDismissPhase3Banner,
  onSetSpeed,
  onToggleMute,
  onOpenPause,
  onSetDrawerTab,
  onToggleDrawer,
  onToggleBuildMode,
  onSelectCall,
  onHoverCall,
  onSelectBase,
  onSelectPlace,
  onQuickDispatchCall,
  onDispatchVehicle,
  onAnswerSupport,
  onGuardSchool,
  onQuickGuardSchool,
  onOpenShelter,
  onTriggerFlood,
  onBuyVehicle,
  skinLibrary,
  vehicleSkins,
  onSetSkinLibrary,
  onSetVehicleSkin,
  onSetVehicleType,
  isAdminMasterUser,
  canChangeSkins,
  canRemoveSkins,
  mandatoryStateSkin,
  mandatorySkinNotice,
  onOpenAdmin,
  onOpenAdminVehicleSkins,
  chatOpen,
  chatUnreadCount,
  onToggleChat,
  onCloseChat,
  emergencyConfig,
  eagleBaseMode,
  opsOpen,
  openInvestigationsCount,
  onToggleOps,
  onCloseOps,
  onCancelEagleBaseMode,
  onRequestManualSupport,
  onAssignInvestigation,
  onDeployEagle,
  copomOpen,
  copomPendingCount,
  dispatchRecords,
  onToggleCopom,
  onCloseCopom,
  onAuthorizeIntelligentDispatch,
  onRefuseIntelligentDispatch,
  cloudSnapshot,
  onLoadCloud,
  tilt,
  onToggleTilt,
  onFocusPos,
  onZoomIn,
  onZoomOut,
  onResetView,
}) => {
  const [logExpanded, setLogExpanded] = useState(false);
  const [ledgerOpen, setLedgerOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [cloudOpen, setCloudOpen] = useState(false);
  const [skinVehicleId, setSkinVehicleId] = useState<string | null>(null);
  const [wideMap, setWideMap] = useState(false);

  const handleSkinFileChange = (vehicleId: string, file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) return;
      const img = new Image();
      img.onload = () => {
        if (
          ['image/gif', 'image/png', 'image/webp'].includes(file.type) &&
          file.size <= 300 * 1024 &&
          img.width <= 512 &&
          img.height <= 512
        ) {
          onSetVehicleSkin(vehicleId, src);
          return;
        }
        const maxDim = 64;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        onSetVehicleSkin(vehicleId, canvas.toDataURL('image/png'));
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  };

  const hourlyCost = getHourlyOperatingCost(game);
  const nextBillMin =
    game.nextBill !== undefined ? Math.max(1, Math.ceil((game.nextBill - game.time) / 60)) : null;
  const avgResponseSec = getAverageResponseTime(game);

  const unlockedAgencies = unlocked(game);
  const activeCalls = game.calls
    .filter(c => !c.done)
    .sort(
      (a, b) =>
        Number(Boolean(b.request)) - Number(Boolean(a.request)) ||
        PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
        a.openedAt - b.openedAt
    );
  const pendingSupportCalls = activeCalls.filter(c => Boolean(c.request));

  const places = game.places ?? [];
  const schools = places.filter(p => p.kind === 'escola');
  const healthPlaces = places.filter(p => p.kind === 'hospital' || p.kind === 'upa');
  const openShelters = schools.filter(s => s.shelter);
  const totalShelterFree = openShelters.reduce((sum, s) => sum + Math.floor(s.free), 0);

  const floodActive = isFloodActive(game);
  const hasDCBase = game.bases.some(b => b.agency === 'DC');
  const canTriggerFlood = hasDCBase && !floodActive && game.time >= (game.floodUntil ?? 0);

  const selectedCall = selectedCallId
    ? game.calls.find(c => c.id === selectedCallId && !c.done) ?? null
    : null;
  const selectedBase = selectedBaseId
    ? game.bases.find(b => b.id === selectedBaseId) ?? null
    : null;
  const selectedPlace = selectedPlaceId
    ? places.find(p => p.id === selectedPlaceId) ?? null
    : null;

  const availCount = game.vehicles.filter(v => v.status === 'disponivel').length;
  const resolvedCallsCount = game.calls.filter(c => c.done && !c.lost).length;
  const lostCallsCount = game.calls.filter(c => c.lost).length;
  const closedCallsCount = resolvedCallsCount + lostCallsCount;
  const overallSuccessRate =
    closedCallsCount > 0 ? Math.round((resolvedCallsCount / closedCallsCount) * 100) : null;

  const controlColor =
    cityControl >= 65 ? 'text-emerald-400' : cityControl >= 35 ? 'text-amber-400' : 'text-red-400';

  const phaseLabel =
    unlockedAgencies.length >= 5
      ? 'Sistema Integrado · 7 Forças'
      : unlockedAgencies.length > 1
        ? 'Fase 2 · PM / GCM / BM / SAMU'
        : 'Fase 1 · Polícia Militar';

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between">
      {/* Top Perimeter Command Bar */}
      <header className="pointer-events-auto h-12 w-full bg-[#081326] border-b border-white/10 px-3 sm:px-4 flex items-center justify-between gap-2 sm:gap-4 shrink-0">
        {/* Left: City & Phase */}
        <div className="flex items-center gap-3 min-w-0">
          <span
            className="text-lg font-bold tracking-wide text-slate-50 whitespace-nowrap"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            CENTRAL 190
          </span>
          <span className="text-slate-600" aria-hidden="true">
            /
          </span>
          <span className="text-sm font-medium text-slate-200 truncate">
            {game.city}, {cityState}
          </span>
          <span className="hidden lg:inline text-slate-600" aria-hidden="true">
            ·
          </span>
          <span className="hidden lg:inline text-xs text-slate-400 whitespace-nowrap">
            {phaseLabel}
          </span>
        </div>

        {/* Center: Clock & Speed Controls */}
        <div className="flex items-center gap-2 shrink-0">
          <span className="font-mono text-sm font-semibold text-slate-100 tabular-nums mr-1">
            {formatClock(game.time)}
          </span>
          <div className="flex items-center bg-[#090f19] border border-white/10 rounded-md p-0.5">
            {([0, 1, 2, 4] as SimSpeed[]).map(s => (
              <button
                key={s}
                type="button"
                onClick={() => onSetSpeed(s)}
                title={s === 0 ? 'Pausar (Espaço)' : `Velocidade ${s}x`}
                className={`px-2 py-1 text-xs font-mono font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  speed === s
                    ? s === 0
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {s === 0 ? <Pause className="w-3.5 h-3.5" /> : `${s}×`}
              </button>
            ))}
          </div>
          {canTriggerFlood && (
            <button
              type="button"
              onClick={onTriggerFlood}
              title="Simular alerta de enchente com Defesa Civil"
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-sky-950/90 hover:bg-sky-900 border border-sky-400/40 text-sky-200 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              <CloudRain className="w-3.5 h-3.5 text-sky-300" />
              Simular enchente
            </button>
          )}
          <button
            type="button"
            onClick={() => setWideMap(w => !w)}
            title={wideMap ? 'Mostrar painéis laterais' : 'Ampliar área do mapa'}
            className={`hidden md:inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
              wideMap
                ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                : 'bg-[#111b2c] hover:bg-[#18263d] border-white/10 text-slate-300'
            }`}
          >
            {wideMap ? 'Mostrar painéis' : 'Ampliar mapa'}
          </button>
        </div>

        {/* Right: Metrics & System Actions */}
        <div className="flex items-center gap-4 shrink-0">
          <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
            <button
              type="button"
              onClick={() => {
                setLedgerOpen(o => !o);
                setStatsOpen(false);
                setCloudOpen(false);
                onCloseChat();
                onCloseOps();
                onCloseCopom();
              }}
              title="Abrir extrato financeiro"
              className={`inline-flex items-center gap-1.5 px-2 py-1 rounded transition-colors cursor-pointer ${
                ledgerOpen ? 'bg-[#192842] text-white' : 'hover:bg-white/5'
              }`}
            >
              <Receipt className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-slate-400 font-sans">Caixa</span>
              <span
                className={`font-semibold ${
                  game.money >= 0 ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                {formatMoney(game.money)}
              </span>
            </button>
            <span className="text-slate-700" aria-hidden="true">
              ·
            </span>
            <button
              type="button"
              onClick={() => {
                setStatsOpen(o => !o);
                setLedgerOpen(false);
                setCloudOpen(false);
                onCloseChat();
                onCloseOps();
                onCloseCopom();
              }}
              title="Abrir estatísticas da operação"
              className={`inline-flex items-center gap-1.5 px-2 py-1 rounded transition-colors cursor-pointer ${
                statsOpen ? 'bg-[#192842] text-white' : 'hover:bg-white/5'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5 text-slate-400" />
              <span className="hidden sm:inline text-slate-400 font-sans">Resolvidas</span>
              <span className="text-slate-100 font-semibold">
                {endlessMode ? game.resolved : `${game.resolved}/${shiftTarget}`}
              </span>
            </button>
            <span className="hidden md:inline text-slate-700" aria-hidden="true">
              ·
            </span>
            <div className="hidden md:flex items-center gap-1.5">
              <span className="text-slate-400 font-sans">Controle</span>
              <span className={`font-semibold ${controlColor}`}>{Math.round(cityControl)}%</span>
            </div>
            {avgResponseSec !== null && (
              <>
                <span className="hidden xl:inline text-slate-700" aria-hidden="true">
                  ·
                </span>
                <div
                  className="hidden xl:flex items-center gap-1.5"
                  title="Tempo médio de chegada da 1ª viatura"
                >
                  <span className="text-slate-400 font-sans">TMR</span>
                  <span className="text-sky-300 font-semibold">
                    {formatResponseTime(avgResponseSec)}
                  </span>
                </div>
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5 pl-2 border-l border-white/10">
            {isAdminMasterUser && (
              <button
                type="button"
                onClick={() => {
                  setCloudOpen(false);
                  setLedgerOpen(false);
                  setStatsOpen(false);
                  onCloseChat();
                  onCloseOps();
                  onCloseCopom();
                  onOpenAdmin();
                }}
                title="Abrir Painel Admin Master"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-semibold bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 text-amber-300 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Crown className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">Master</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setCloudOpen(false);
                setLedgerOpen(false);
                setStatsOpen(false);
                onCloseChat();
                onCloseOps();
                onToggleCopom();
              }}
              aria-label="Abrir Despacho Inteligente COPOM"
              title="Despacho Inteligente COPOM (Modo Assistido · PM e GCM)"
              className={`relative inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                copomOpen
                  ? 'bg-blue-600/30 border border-blue-400/70 text-blue-100'
                  : 'text-slate-200 hover:text-white hover:bg-white/5 border border-white/10'
              }`}
            >
              <Radio className="w-3.5 h-3.5 text-sky-400" />
              <span>COPOM</span>
              {!copomOpen && copomPendingCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-bold leading-none tabular-nums">
                  {copomPendingCount > 9 ? '9+' : copomPendingCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setCloudOpen(false);
                setLedgerOpen(false);
                setStatsOpen(false);
                onCloseChat();
                onCloseCopom();
                onToggleOps();
              }}
              aria-label="Abrir painel de Forças, Polícia Civil e Águia"
              title="Polícia Civil (Investigações), Helicóptero Águia e Unidades"
              className={`relative inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                opsOpen
                  ? 'bg-cyan-500/25 border border-cyan-400/60 text-cyan-100'
                  : 'text-slate-200 hover:text-white hover:bg-white/5 border border-white/10'
              }`}
            >
              <Navigation className="w-3.5 h-3.5 text-cyan-400" />
              <span>FORÇAS</span>
              {!opsOpen && openInvestigationsCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-indigo-500 text-white text-[10px] font-bold leading-none tabular-nums">
                  {openInvestigationsCount > 9 ? '9+' : openInvestigationsCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setCloudOpen(false);
                setLedgerOpen(false);
                setStatsOpen(false);
                onCloseOps();
                onCloseCopom();
                onToggleChat();
              }}
              aria-label="Abrir chat em tempo real"
              title="Chat da Cidade, Estado e Geral"
              className={`relative inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                chatOpen
                  ? 'bg-sky-500/25 border border-sky-400/60 text-sky-100'
                  : 'text-slate-200 hover:text-white hover:bg-white/5 border border-white/10'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5 text-sky-400" />
              <span>CHAT</span>
              {!chatOpen && chatUnreadCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold leading-none tabular-nums">
                  {chatUnreadCount > 9 ? '9+' : chatUnreadCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setCloudOpen(o => !o);
                setLedgerOpen(false);
                setStatsOpen(false);
                onCloseChat();
                onCloseOps();
                onCloseCopom();
              }}
              aria-label="Salvamento na nuvem"
              title="Salvamento na nuvem"
              className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                cloudOpen
                  ? 'bg-blue-600/25 border border-blue-400/50 text-sky-200'
                  : 'text-slate-300 hover:text-white hover:bg-white/5 border border-transparent'
              }`}
            >
              <Cloud className="w-3.5 h-3.5 text-sky-400" />
              <span className="hidden lg:inline">Nuvem</span>
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Ativar áudio' : 'Silenciar áudio'}
              className="p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4 text-slate-500" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onOpenPause}
              className="px-2.5 py-1 rounded-md text-xs font-medium text-slate-200 bg-[#152033] hover:bg-[#1d2b44] border border-white/10 transition-colors cursor-pointer whitespace-nowrap"
            >
              Menu
            </button>
          </div>
        </div>
      </header>

      {/* Main Middle Area: Left Collapsible Rail + Open Center Map + Right Zoom Controls */}
      <div className="relative flex-1 min-h-0 flex justify-between p-3 gap-3">
        {/* Left Dispatch Drawer */}
        <div className="pointer-events-auto flex items-start gap-2 h-full min-h-0">
          {drawerOpen && !wideMap && (
            <aside className="w-[292px] sm:w-[332px] max-w-[calc(100vw-60px)] max-h-full flex flex-col bg-[#0e1a2e]/95 border border-white/10 rounded-lg overflow-hidden shadow-xl">
              {/* Progressive 6-Step Operational Tutorial */}
              <Tutorial
                game={game}
                buildMode={buildMode}
                onStartBuildPM={() => onToggleBuildMode(buildMode === 'PM' ? null : 'PM')}
                onBoostSpeed={() => onSetSpeed(4)}
              />

              {/* Segmented 4-Tab Bar */}
              <div className="grid grid-cols-4 p-1.5 bg-[#090f19] border-b border-white/10 gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onSetDrawerTab('calls')}
                  className={`py-1 px-1 flex flex-col items-center leading-tight rounded-md transition-colors cursor-pointer ${
                    drawerTab === 'calls'
                      ? 'bg-[#172338] text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <span className="text-[11px] font-semibold">Chamados</span>
                  <span className="font-mono text-[10px] tabular-nums text-slate-400">
                    {activeCalls.length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onSetDrawerTab('fleet')}
                  className={`py-1 px-1 flex flex-col items-center leading-tight rounded-md transition-colors cursor-pointer ${
                    drawerTab === 'fleet'
                      ? 'bg-[#172338] text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <span className="text-[11px] font-semibold">Frota</span>
                  <span className="font-mono text-[10px] tabular-nums text-slate-400">
                    {availCount}/{game.vehicles.length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onSetDrawerTab('places')}
                  className={`py-1 px-1 flex flex-col items-center leading-tight rounded-md transition-colors cursor-pointer ${
                    drawerTab === 'places'
                      ? 'bg-[#172338] text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <span className="text-[11px] font-semibold">Locais</span>
                  <span className="font-mono text-[10px] tabular-nums text-slate-400">
                    {places.length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onSetDrawerTab('stats')}
                  className={`py-1 px-1 flex flex-col items-center leading-tight rounded-md transition-colors cursor-pointer ${
                    drawerTab === 'stats'
                      ? 'bg-[#172338] text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <span className="text-[11px] font-semibold">Estatísticas</span>
                  <span
                    className={`font-mono text-[10px] tabular-nums ${
                      overallSuccessRate === null
                        ? 'text-slate-400'
                        : overallSuccessRate >= 80
                          ? 'text-emerald-400'
                          : overallSuccessRate >= 50
                            ? 'text-amber-400'
                            : 'text-red-400'
                    }`}
                  >
                    {overallSuccessRate !== null ? `${overallSuccessRate}%` : '—'}
                  </span>
                </button>
              </div>

              {/* Drawer Body */}
              <div className="flex-1 min-h-0 overflow-y-auto ops-scroll">
                {drawerTab === 'calls' && (
                  activeCalls.length === 0 ? (
                    <div className="px-4 py-8 text-center">
                      <ShieldAlert className="w-6 h-6 text-slate-600 mx-auto mb-2" />
                      <div className="text-xs font-medium text-slate-300">
                        Nenhuma ocorrência ativa
                      </div>
                      <p className="text-xs text-slate-500 mt-1">
                        {game.bases.length === 0
                          ? 'Instale sua primeira base no mapa para receber chamados.'
                          : 'Aguardando novos chamados ou faça proteção escolar em Locais.'}
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-white/8">
                      {activeCalls.map(call => {
                        const isSelected = selectedCallId === call.id;
                        const missing = getMissingAgencies(game, call);
                        const progress = Math.round(
                          (1 - Math.max(0, call.work) / CALL_WORK_TOTAL) * 100
                        );
                        const elapsed = game.time - call.openedAt;
                        const fastLeftMin = Math.max(
                          0,
                          Math.ceil((FAST_RESPONSE_WINDOW - elapsed) / 60)
                        );
                        const canQuickDispatch = missing.some(
                          a => findNearestAvailableVehicle(game, a, call.pos) !== null
                        );
                        const pColor =
                          call.priority === 'Crítica'
                            ? 'text-red-400'
                            : call.priority === 'Alta'
                              ? 'text-amber-400'
                              : 'text-sky-400';

                        const occStatus = getOccurrenceStatus(game, call);
                        const occStatusMeta = OCCURRENCE_STATUS_META[occStatus];

                        return (
                          <div
                            key={call.id}
                            onMouseEnter={() => onHoverCall(call.id)}
                            onMouseLeave={() => onHoverCall(null)}
                            onClick={() => {
                              onSelectCall(call.id);
                              onFocusPos(call.pos);
                            }}
                            className={`px-3.5 py-3 transition-colors cursor-pointer ${
                              isSelected ? 'bg-[#162339]' : 'hover:bg-[#121c2d]'
                            }`}
                          >
                            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums mb-1 gap-1.5">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className={`font-semibold ${pColor}`}>{call.priority}</span>
                                <span className="text-slate-600">·</span>
                                <span className="text-slate-400">{call.id}</span>
                              </div>
                              <span
                                className={
                                  call.arrivedAt !== undefined
                                    ? 'text-emerald-400'
                                    : fastLeftMin > 5
                                      ? 'text-slate-400'
                                      : fastLeftMin > 0
                                        ? 'text-amber-400'
                                        : 'text-red-400'
                                }
                              >
                                {call.arrivedAt !== undefined
                                  ? `1ª eq. ${formatResponseTime(call.arrivedAt - call.openedAt)}`
                                  : fastLeftMin > 0
                                    ? `Bônus ${fastLeftMin}m`
                                    : 'Atrasada'}
                              </span>
                            </div>

                            <div className="flex items-center justify-between gap-2">
                              <div className="text-sm font-semibold text-slate-100 leading-snug truncate">
                                {call.title}
                              </div>
                              <span
                                className={`shrink-0 text-[9px] font-mono font-semibold px-1.5 py-0.5 rounded border whitespace-nowrap ${occStatusMeta.colorClass}`}
                              >
                                {occStatusMeta.label}
                              </span>
                            </div>
                            <div className="text-xs text-slate-400 truncate mt-0.5">
                              {call.street}
                            </div>

                            {call.displaced !== undefined && (
                              <div className="mt-1 text-[11px] font-mono text-sky-400">
                                {call.displaced} desalojados · Lentidão 400m
                              </div>
                            )}

                            {call.denied && !call.request && (
                              <div className="mt-1 text-[11px] font-mono text-amber-400">
                                Apoio negado · 60% verba
                              </div>
                            )}

                            {call.request ? (
                              <div className="mt-2.5 p-2 rounded bg-[#1d1508] border border-amber-500/50 space-y-2">
                                <div className="text-[11px] text-amber-200 leading-snug">
                                  <span className="font-mono font-semibold text-amber-400">
                                    Rádio {call.request.from}:
                                  </span>{' '}
                                  solicita apoio de{' '}
                                  <span className="font-semibold text-white">
                                    {AGENCIES[call.request.agency].name}
                                  </span>
                                </div>
                                <div className="grid grid-cols-2 gap-1.5">
                                  <button
                                    type="button"
                                    onClick={e => {
                                      e.stopPropagation();
                                      onAnswerSupport(call.id, true);
                                    }}
                                    className="py-1 px-2 rounded text-[11px] font-semibold text-white cursor-pointer transition-opacity hover:opacity-90"
                                    style={{ backgroundColor: AGENCIES[call.request.agency].color }}
                                  >
                                    Autorizar (Crítica)
                                  </button>
                                  <button
                                    type="button"
                                    onClick={e => {
                                      e.stopPropagation();
                                      onAnswerSupport(call.id, false);
                                    }}
                                    className="py-1 px-2 rounded bg-white/10 hover:bg-white/15 text-[11px] font-semibold text-amber-200 cursor-pointer transition-colors"
                                  >
                                    Negar (-40%)
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="flex items-center justify-between gap-2 mt-2.5">
                                <div className="flex items-center gap-2 text-[11px] font-mono">
                                  {call.needs.map(agency => {
                                    const onScene = game.vehicles.some(
                                      v =>
                                        v.call === call.id &&
                                        v.agency === agency &&
                                        v.status === 'no_local'
                                    );
                                    const enRoute = game.vehicles.some(
                                      v =>
                                        v.call === call.id &&
                                        v.agency === agency &&
                                        v.status === 'deslocando'
                                    );
                                    return (
                                      <span
                                        key={agency}
                                        className="inline-flex items-center gap-1"
                                        style={{
                                          color: onScene
                                            ? '#10b981'
                                            : enRoute
                                              ? '#e2e8f0'
                                              : AGENCIES[agency].color,
                                        }}
                                      >
                                        <span
                                          className="w-1.5 h-1.5 rounded-xs shrink-0"
                                          style={{
                                            backgroundColor: onScene
                                              ? '#10b981'
                                              : AGENCIES[agency].color,
                                          }}
                                        />
                                        {AGENCIES[agency].short}
                                        {onScene ? ' ✓' : enRoute ? ' →' : ''}
                                      </span>
                                    );
                                  })}
                                </div>

                                {missing.length > 0 ? (
                                  callNeedsIntelligentDispatch(call, game.vehicles).length > 0 ? (
                                    <button
                                      type="button"
                                      onClick={e => {
                                        e.stopPropagation();
                                        onSelectCall(call.id);
                                        onFocusPos(call.pos);
                                        onToggleCopom(call.id);
                                      }}
                                      title="Despacho Assistido COPOM (confirmação do operador)"
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold transition-colors whitespace-nowrap shrink-0 bg-sky-600 hover:bg-sky-500 text-white cursor-pointer"
                                    >
                                      <Radio className="w-3 h-3" />
                                      Assistido
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={!canQuickDispatch}
                                      onClick={e => {
                                        e.stopPropagation();
                                        onQuickDispatchCall(call.id);
                                      }}
                                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                                        canQuickDispatch
                                          ? 'bg-blue-600 hover:bg-blue-500 text-white cursor-pointer'
                                          : 'bg-white/5 text-slate-500 cursor-not-allowed'
                                      }`}
                                    >
                                      <Send className="w-3 h-3" />
                                      Despachar
                                    </button>
                                  )
                                ) : (
                                  <span className="text-[11px] font-mono text-emerald-400">
                                    {progress > 0 ? `Atendendo ${progress}%` : 'A caminho'}
                                  </span>
                                )}
                              </div>
                            )}

                            {progress > 0 && (
                              <div className="mt-2 h-1 w-full bg-slate-800 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-emerald-400 transition-transform duration-150 origin-left"
                                  style={{ transform: `scaleX(${progress / 100})` }}
                                />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )
                )}

                {drawerTab === 'fleet' && (
                  <div className="p-3 space-y-4">
                    {/* Build New Base Controls */}
                    <div>
                      <div className="text-xs font-semibold text-slate-300 mb-2">
                        Construir nova base (inclui 1 viatura)
                      </div>
                      <div className="space-y-2">
                        {(['PM', 'GM', 'PC', 'AGUIA', 'BOMBEIROS', 'SAMU', 'DC'] as Agency[]).map(agency => {
                          const meta = AGENCIES[agency];
                          const isEnabled = isAgencyEnabledByConfig(agency, emergencyConfig);
                          const isUnlocked = unlockedAgencies.includes(agency);
                          const totalCost = meta.base + meta.car;
                          const canAfford = game.money >= totalCost;
                          const isBuilding = buildMode === agency;

                          return (
                            <button
                              key={agency}
                              type="button"
                              disabled={!isEnabled || !isUnlocked || !canAfford}
                              onClick={() => onToggleBuildMode(isBuilding ? null : agency)}
                              className={`w-full text-left px-3 py-2.5 rounded-md border transition-colors ${
                                isBuilding
                                  ? 'bg-[#1a2942] border-amber-400 text-white cursor-pointer'
                                  : isEnabled && isUnlocked && canAfford
                                    ? 'bg-[#111b2c] hover:bg-[#162338] border-white/10 text-slate-100 cursor-pointer'
                                    : 'bg-[#0b121e] border-white/5 text-slate-500 cursor-not-allowed'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-2 text-xs font-semibold">
                                  <span
                                    className="w-2 h-2 rounded-xs shrink-0"
                                    style={{ backgroundColor: meta.color }}
                                  />
                                  {meta.name}
                                </span>
                                <span className="font-mono text-xs tabular-nums">
                                  {formatMoney(totalCost)}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-400 mt-1">
                                {!isEnabled
                                  ? 'Desativado pelo Admin Master'
                                  : isBuilding
                                    ? agency === 'AGUIA'
                                      ? 'Clique no mapa para instalar a Base Aérea do Águia'
                                      : 'Clique em uma via no mapa para construir'
                                    : canAfford
                                      ? agency === 'AGUIA'
                                        ? `Heliponto ${formatMoney(meta.base)} · Aeronave ${formatMoney(meta.car)}`
                                        : agency === 'PC'
                                          ? `Delegacia ${formatMoney(meta.base)} · Investigação ${formatMoney(meta.car)}`
                                          : `Base ${formatMoney(meta.base)} · Viatura ${formatMoney(meta.car)}`
                                      : 'Verba insuficiente'}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Active Bases & Fleet */}
                    <div className="pt-2 border-t border-white/10">
                      <div className="text-xs font-semibold text-slate-300 mb-2">
                        Bases ativas ({game.bases.length})
                      </div>
                      {game.bases.length === 0 ? (
                        <p className="text-xs text-slate-500">
                          Nenhuma base construída até o momento.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {game.bases.map(base => {
                            const meta = AGENCIES[base.agency];
                            const fleet = game.vehicles.filter(v => v.base === base.id);
                            const canBuyCar = fleet.length < 4 && game.money >= meta.car;
                            const isSelected = selectedBaseId === base.id;

                            return (
                              <div
                                key={base.id}
                                onClick={() => {
                                  onSelectBase(base.id);
                                  onFocusPos(base.pos);
                                }}
                                className={`px-3 py-2.5 rounded-md border transition-colors cursor-pointer ${
                                  isSelected
                                    ? 'bg-[#162339] border-blue-400/60'
                                    : 'bg-[#101929] border-white/10 hover:border-white/20'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2 mb-1.5">
                                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                                    <Building2 className="w-3.5 h-3.5" style={{ color: meta.color }} />
                                    {base.id} · {meta.name}
                                  </span>
                                  <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                                    {fleet.length}/4
                                  </span>
                                </div>

                                <div className="space-y-2 mb-2.5">
                                  {fleet.map(v => {
                                    const fuelPct = Math.round(v.fuel ?? 100);
                                    const kmVal = v.km ?? 0;
                                    const skin = resolveVehicleSkin(
                                      v,
                                      skinLibrary,
                                      vehicleSkins,
                                      game.vehicles,
                                      cityState
                                    );
                                    const vType = v.vehicleType ?? getDefaultVehicleType(v.agency);
                                    const compatibleIndivSkins = filterVehicleSkins(
                                      vehicleSkins,
                                      agencyToSkinOrganization(v.agency),
                                      vType,
                                      cityState
                                    );
                                    const agencyLibSkins = skinLibrary.filter(
                                      k => k.agency === v.agency
                                    );
                                    const isEditingSkin = skinVehicleId === v.id;
                                    const maintMin =
                                      v.status === 'manutencao' && v.until !== undefined
                                        ? Math.max(1, Math.ceil((v.until - game.time) / 60))
                                        : null;
                                    return (
                                      <div key={v.id} className="space-y-1">
                                        <div className="flex items-center justify-between text-[11px] font-mono">
                                          <span className="text-slate-200 inline-flex items-center gap-1.5">
                                            {canChangeSkins ? (
                                              <button
                                                type="button"
                                                onClick={e => {
                                                  e.stopPropagation();
                                                  setSkinVehicleId(isEditingSkin ? null : v.id);
                                                }}
                                                title={`Pintura: ${skin.name} (clique para alterar)`}
                                                className={`inline-flex items-center gap-1 px-1 py-0.5 rounded transition-colors cursor-pointer ${
                                                  isEditingSkin
                                                    ? 'bg-white/15 text-white'
                                                    : 'hover:bg-white/10 text-slate-400 hover:text-white'
                                                }`}
                                              >
                                                <span
                                                  className="w-2.5 h-2.5 rounded-xs border border-white/25 relative overflow-hidden shrink-0"
                                                  style={{ backgroundColor: skin.body }}
                                                >
                                                  {skin.imageUrl ? (
                                                    <img
                                                      src={skin.imageUrl}
                                                      alt=""
                                                      className="w-full h-full object-cover"
                                                    />
                                                  ) : (
                                                    skin.stripe && (
                                                      <span
                                                        className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-[3px]"
                                                        style={{ backgroundColor: skin.stripe }}
                                                      />
                                                    )
                                                  )}
                                                </span>
                                                <Palette className="w-2.5 h-2.5" />
                                              </button>
                                            ) : (
                                              <span
                                                title="Skin obrigatória controlada pelo Admin Master"
                                                className="inline-flex items-center gap-1 px-1 py-0.5 rounded text-amber-400/80"
                                              >
                                                <span
                                                  className="w-2.5 h-2.5 rounded-xs border border-white/25 relative overflow-hidden shrink-0"
                                                  style={{ backgroundColor: skin.body }}
                                                >
                                                  {skin.imageUrl ? (
                                                    <img
                                                      src={skin.imageUrl}
                                                      alt=""
                                                      className="w-full h-full object-cover"
                                                    />
                                                  ) : (
                                                    skin.stripe && (
                                                      <span
                                                        className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-[3px]"
                                                        style={{ backgroundColor: skin.stripe }}
                                                      />
                                                    )
                                                  )}
                                                </span>
                                                <Lock className="w-2.5 h-2.5" />
                                              </span>
                                            )}
                                            {v.status === 'manutencao' && (
                                              <Wrench className="w-3 h-3 text-amber-400" />
                                            )}
                                            {v.id}
                                          </span>
                                          <span
                                            className={
                                              v.status === 'disponivel'
                                                ? 'text-emerald-400'
                                                : v.status === 'manutencao'
                                                  ? 'text-amber-400'
                                                  : v.status === 'transportando'
                                                    ? 'text-rose-400'
                                                    : v.status === 'deslocando'
                                                      ? 'text-blue-400'
                                                      : v.status === 'no_local'
                                                        ? v.school
                                                          ? 'text-teal-400'
                                                          : 'text-amber-400'
                                                        : 'text-slate-400'
                                            }
                                          >
                                            {maintMin !== null
                                              ? `Manutenção · ${maintMin}m`
                                              : v.school && v.status === 'no_local'
                                                ? 'Prot. Escolar'
                                                : STATUS_LABEL[v.status]}
                                            {v.call ? ` · ${v.call}` : ''}
                                          </span>
                                        </div>
                                        <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 tabular-nums">
                                          <span className="truncate text-slate-500 mr-2">{vType}</span>
                                          <div className="flex items-center gap-2 shrink-0">
                                            <span className={fuelPct < 30 ? 'text-amber-400' : ''}>
                                              Comb. {fuelPct}%
                                            </span>
                                            <span
                                              className={
                                                kmVal >= MAINTENANCE_KM_LIMIT * 0.8
                                                  ? 'text-amber-400'
                                                  : ''
                                              }
                                            >
                                              {kmVal.toFixed(1)}/{MAINTENANCE_KM_LIMIT} km
                                            </span>
                                          </div>
                                        </div>

                                        {canChangeSkins && isEditingSkin && (
                                          <div
                                            onClick={e => e.stopPropagation()}
                                            className="p-2 rounded bg-[#090f19] border border-white/10 space-y-2"
                                          >
                                            <div className="flex items-center justify-between text-[10px] text-slate-400">
                                              <span>Pintura: {skin.name}</span>
                                              <button
                                                type="button"
                                                onClick={() => setSkinVehicleId(null)}
                                                className="text-slate-400 hover:text-white cursor-pointer"
                                              >
                                                Fechar
                                              </button>
                                            </div>
                                            <div className="flex flex-wrap items-center gap-1.5">
                                              <button
                                                type="button"
                                                title="Padrão da corporação"
                                                onClick={() => onSetVehicleSkin(v.id, undefined)}
                                                className={`w-6 h-5 rounded border cursor-pointer transition-transform hover:scale-105 ${
                                                  !v.skin
                                                    ? 'border-white ring-1 ring-white/80'
                                                    : 'border-white/20'
                                                }`}
                                                style={{ backgroundColor: AGENCIES[v.agency].color }}
                                              />
                                              {VEHICLE_SKINS.map(preset => (
                                                <button
                                                  key={preset.id}
                                                  type="button"
                                                  title={preset.name}
                                                  onClick={() => onSetVehicleSkin(v.id, preset.id)}
                                                  className={`w-6 h-5 rounded border relative overflow-hidden cursor-pointer transition-transform hover:scale-105 ${
                                                    v.skin === preset.id
                                                      ? 'border-white ring-1 ring-white/80'
                                                      : 'border-white/20'
                                                  }`}
                                                  style={{ backgroundColor: preset.body }}
                                                >
                                                  <span
                                                    className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-1"
                                                    style={{ backgroundColor: preset.stripe }}
                                                  />
                                                </button>
                                              ))}
                                              {compatibleIndivSkins.map(cs => {
                                                const token = getVehicleSkinToken(cs.id);
                                                return (
                                                  <button
                                                    key={cs.id}
                                                    type="button"
                                                    title={`${cs.officialName} (${cs.vehicleType})`}
                                                    onClick={() => onSetVehicleSkin(v.id, token)}
                                                    className={`w-6 h-5 rounded border overflow-hidden bg-slate-900 cursor-pointer transition-transform hover:scale-105 ${
                                                      v.skin === token
                                                        ? 'border-amber-300 ring-1 ring-amber-300'
                                                        : 'border-amber-500/40'
                                                    }`}
                                                  >
                                                    {cs.fileUrl ? (
                                                      <img
                                                        src={cs.fileUrl}
                                                        alt=""
                                                        className="w-full h-full object-contain"
                                                      />
                                                    ) : (
                                                      <span className="text-[8px] font-mono text-amber-300">
                                                        {cs.state}
                                                      </span>
                                                    )}
                                                  </button>
                                                );
                                              })}
                                              {agencyLibSkins.map(k => (
                                                <button
                                                  key={k.id}
                                                  type="button"
                                                  title={k.name}
                                                  onClick={() => onSetVehicleSkin(v.id, k.id)}
                                                  className={`w-6 h-5 rounded border overflow-hidden bg-slate-900 cursor-pointer transition-transform hover:scale-105 ${
                                                    v.skin === k.id
                                                      ? 'border-white ring-1 ring-white/80'
                                                      : 'border-white/20'
                                                  }`}
                                                >
                                                  <img
                                                    src={k.data}
                                                    alt=""
                                                    className="w-full h-full object-contain"
                                                  />
                                                </button>
                                              ))}
                                              <label
                                                title="Enviar imagem PNG/JPG personalizada"
                                                className="inline-flex items-center gap-1 px-2 h-5 rounded border border-white/15 bg-white/5 hover:bg-white/10 text-[10px] text-slate-200 cursor-pointer"
                                              >
                                                <Upload className="w-2.5 h-2.5" />
                                                Imagem
                                                <input
                                                  type="file"
                                                  accept="image/*"
                                                  className="hidden"
                                                  onChange={e => {
                                                    handleSkinFileChange(v.id, e.target.files?.[0]);
                                                    e.target.value = '';
                                                  }}
                                                />
                                              </label>
                                            </div>
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>

                                <button
                                  type="button"
                                  disabled={!canBuyCar}
                                  onClick={e => {
                                    e.stopPropagation();
                                    onBuyVehicle(base.id);
                                  }}
                                  className={`w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded text-xs font-medium transition-colors ${
                                    canBuyCar
                                      ? 'bg-[#1c2b45] hover:bg-[#243759] text-slate-100 cursor-pointer'
                                      : 'bg-white/5 text-slate-500 cursor-not-allowed'
                                  }`}
                                >
                                  <Car className="w-3.5 h-3.5" />
                                  {fleet.length >= 4
                                    ? 'Garagem cheia (4/4)'
                                    : `+ Viatura · ${formatMoney(meta.car)}`}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Persistent Agency & Individualized Skin Library (Admin Master Controlled) */}
                    <SkinsPanel
                      library={skinLibrary}
                      vehicleSkins={vehicleSkins}
                      onSetLibrary={onSetSkinLibrary}
                      vehicles={game.vehicles}
                      onAssign={onSetVehicleSkin}
                      onSetVehicleType={onSetVehicleType}
                      canEdit={canChangeSkins}
                      canRemove={canRemoveSkins}
                      isAdmin={isAdminMasterUser}
                      cityState={cityState}
                      mandatoryStateSkin={mandatoryStateSkin}
                      mandatoryNotice={mandatorySkinNotice}
                      onOpenAdmin={onOpenAdmin}
                      onOpenAdminVehicleSkins={onOpenAdminVehicleSkins}
                    />
                  </div>
                )}

                {drawerTab === 'places' && (
                  <div className="p-3 space-y-4">
                    {/* Optional Flood Drill Trigger when DC base is operational */}
                    {canTriggerFlood && (
                      <div className="px-3 py-2.5 rounded-md bg-[#111d2e] border border-sky-500/30">
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-300">
                            <CloudRain className="w-3.5 h-3.5" />
                            Defesa Civil ativa
                          </span>
                          <span className="text-[11px] font-mono text-slate-400">
                            Abrigos: {totalShelterFree} vagas
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={onTriggerFlood}
                          className="w-full py-1.5 px-2.5 rounded bg-sky-700/80 hover:bg-sky-600 text-xs font-semibold text-white transition-colors cursor-pointer"
                        >
                          Acionar Alerta de Enchente
                        </button>
                      </div>
                    )}

                    {/* Schools: Proactive School Protection & Emergency Shelters */}
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-semibold text-slate-300">
                          Escolas e Abrigos
                        </span>
                        <span className="font-mono text-[11px] text-teal-400">
                          +{formatMoney(SCHOOL_GUARD_REWARD)} / 30m
                        </span>
                      </div>
                      <div className="space-y-2">
                        {schools.map(school => {
                          const assigned = game.vehicles.find(v => v.school === school.id);
                          const isSelected = selectedPlaceId === school.id;
                          const remMin =
                            assigned && assigned.status === 'no_local' && assigned.until
                              ? Math.max(1, Math.ceil((assigned.until - game.time) / 60))
                              : null;
                          const canSend =
                            !assigned &&
                            findNearestAvailableVehicle(game, null, school.pos) !== null;
                          const canOpenShelter = !school.shelter && game.money >= SHELTER_COST;
                          const freeVac = Math.floor(school.free);

                          return (
                            <div
                              key={school.id}
                              onClick={() => {
                                onSelectPlace(school.id);
                                onFocusPos(school.pos);
                              }}
                              className={`px-3 py-2.5 rounded-md border transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-[#162339] border-teal-400/70'
                                  : 'bg-[#101929] border-white/10 hover:border-white/20'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-100 truncate">
                                  {school.shelter ? (
                                    <Home className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                                  ) : (
                                    <GraduationCap className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                                  )}
                                  <span className="truncate">{school.name}</span>
                                </span>
                                {school.shelter && (
                                  <span className="font-mono text-[11px] text-orange-300 tabular-nums shrink-0">
                                    {freeVac}/{school.capacity}
                                  </span>
                                )}
                              </div>

                              {school.shelter && (
                                <div className="mt-1.5">
                                  <div className="text-[11px] text-orange-300/90 mb-1">
                                    Abrigo aberto · {freeVac} vagas livres
                                  </div>
                                  <div className="h-1 w-full bg-slate-800 rounded-full overflow-hidden">
                                    <div
                                      className="h-full bg-orange-400 transition-transform duration-150 origin-left"
                                      style={{
                                        transform: `scaleX(${Math.min(1, school.free / Math.max(1, school.capacity))})`,
                                      }}
                                    />
                                  </div>
                                </div>
                              )}

                              <div className="mt-2 flex items-center justify-between gap-2">
                                {assigned ? (
                                  <span className="font-mono text-[11px] text-teal-400">
                                    {remMin !== null
                                      ? `${assigned.id} · Restam ${remMin}m`
                                      : `${assigned.id} a caminho`}
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={!canSend}
                                    onClick={e => {
                                      e.stopPropagation();
                                      onQuickGuardSchool(school.id);
                                    }}
                                    className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold transition-colors whitespace-nowrap ${
                                      canSend
                                        ? 'bg-teal-700 hover:bg-teal-600 text-white cursor-pointer'
                                        : 'bg-white/5 text-slate-500 cursor-not-allowed'
                                    }`}
                                  >
                                    <Shield className="w-3 h-3" />
                                    Proteger
                                  </button>
                                )}

                                {!school.shelter && (
                                  <button
                                    type="button"
                                    disabled={!canOpenShelter}
                                    onClick={e => {
                                      e.stopPropagation();
                                      onOpenShelter(school.id);
                                    }}
                                    className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold transition-colors whitespace-nowrap ${
                                      canOpenShelter
                                        ? 'bg-orange-600 hover:bg-orange-500 text-white cursor-pointer'
                                        : 'bg-white/5 text-slate-500 cursor-not-allowed'
                                    }`}
                                  >
                                    <Home className="w-3 h-3" />
                                    Abrigo · {formatMoney(SHELTER_COST)}
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Hospitals & UPAs: Live Bed Capacity */}
                    <div className="pt-2 border-t border-white/10">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-semibold text-slate-300">
                          Hospitais e UPAs
                        </span>
                        <span className="font-mono text-[11px] text-slate-400">+1 leito/h</span>
                      </div>
                      <div className="space-y-2">
                        {healthPlaces.map(place => {
                          const freeBeds = Math.floor(place.free);
                          const pct = Math.min(1, place.free / Math.max(1, place.capacity));
                          const isSelected = selectedPlaceId === place.id;
                          const isHosp = place.kind === 'hospital';

                          return (
                            <div
                              key={place.id}
                              onClick={() => {
                                onSelectPlace(place.id);
                                onFocusPos(place.pos);
                              }}
                              className={`px-3 py-2.5 rounded-md border transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-[#162339] border-rose-400/70'
                                  : 'bg-[#101929] border-white/10 hover:border-white/20'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-100 truncate">
                                  <Hospital
                                    className={`w-3.5 h-3.5 shrink-0 ${
                                      isHosp ? 'text-rose-400' : 'text-amber-400'
                                    }`}
                                  />
                                  <span className="truncate">{place.name}</span>
                                </span>
                                <span
                                  className={`font-mono text-xs font-semibold tabular-nums shrink-0 ${
                                    freeBeds === 0 ? 'text-red-400' : 'text-slate-200'
                                  }`}
                                >
                                  {freeBeds}/{place.capacity}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-400 mt-0.5">
                                {isHosp ? 'Hospital · Críticas e gerais' : 'UPA · Casos não críticos'}
                              </div>
                              <div className="mt-1.5 h-1 w-full bg-slate-800 rounded-full overflow-hidden">
                                <div
                                  className={`h-full transition-transform duration-150 origin-left ${
                                    freeBeds === 0
                                      ? 'bg-red-500'
                                      : isHosp
                                        ? 'bg-rose-400'
                                        : 'bg-amber-400'
                                  }`}
                                  style={{ transform: `scaleX(${pct})` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {drawerTab === 'stats' && <StatsContent game={game} />}
              </div>
            </aside>
          )}

          {/* Drawer Collapse Toggle */}
          <button
            type="button"
            onClick={onToggleDrawer}
            aria-label={drawerOpen ? 'Recolher painel lateral' : 'Expandir painel lateral'}
            className="p-2 rounded-lg bg-[#0d1522]/95 border border-white/10 text-slate-300 hover:text-white hover:bg-[#162236] transition-colors cursor-pointer"
          >
            {drawerOpen ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
        </div>

        {/* Top-Center Active Placement, Support Radio, Flood Alert, or Phase Unlock Banners (Non-blocking) */}
        <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 z-30">
          {pendingSupportCalls.length > 0 && (() => {
            const supCall = pendingSupportCalls[0];
            const req = supCall.request!;
            return (
              <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2.5 px-3.5 py-2 rounded-lg bg-[#1d1408] border border-amber-400/80 shadow-xl">
                <Radio className="w-4 h-4 text-amber-400 shrink-0" />
                <div className="text-xs text-slate-100">
                  <span className="font-mono font-semibold text-amber-300">
                    {req.from} ({supCall.id}):
                  </span>{' '}
                  situação agravada · solicita{' '}
                  <span className="font-semibold text-white">{AGENCIES[req.agency].name}</span>
                  {pendingSupportCalls.length > 1 && (
                    <span className="font-mono text-amber-300 ml-1">
                      (+{pendingSupportCalls.length - 1})
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectCall(supCall.id);
                      onFocusPos(supCall.pos);
                    }}
                    className="px-2 py-1 rounded bg-white/10 hover:bg-white/15 text-[11px] font-medium text-slate-200 cursor-pointer whitespace-nowrap"
                  >
                    Ver
                  </button>
                  <button
                    type="button"
                    onClick={() => onAnswerSupport(supCall.id, true)}
                    className="px-2.5 py-1 rounded text-[11px] font-semibold text-white cursor-pointer whitespace-nowrap hover:opacity-90"
                    style={{ backgroundColor: AGENCIES[req.agency].color }}
                  >
                    Autorizar
                  </button>
                  <button
                    type="button"
                    onClick={() => onAnswerSupport(supCall.id, false)}
                    className="px-2.5 py-1 rounded bg-white/10 hover:bg-white/15 text-[11px] font-semibold text-amber-200 cursor-pointer whitespace-nowrap"
                  >
                    Negar (-40%)
                  </button>
                </div>
              </div>
            );
          })()}

          {floodActive && (
            <div className="pointer-events-auto flex items-center gap-3 px-4 py-2 rounded-lg bg-[#0b1b2e] border border-sky-400/70 shadow-lg">
              <CloudRain className="w-4 h-4 text-sky-400 shrink-0" />
              <div className="text-xs text-slate-100 whitespace-nowrap">
                <span className="font-semibold text-sky-300">Alerta de enchente:</span> vias
                alagadas a 40% vel. · Vagas em abrigos:{' '}
                <span className="font-mono font-semibold text-orange-300 tabular-nums">
                  {totalShelterFree}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onSetDrawerTab('places')}
                className="text-xs font-semibold text-orange-300 hover:text-orange-200 cursor-pointer whitespace-nowrap"
              >
                Abrir Abrigos
              </button>
            </div>
          )}

          {eagleBaseMode && (
            <div className="pointer-events-auto flex items-center gap-3 px-4 py-2 rounded-lg bg-[#091c28] border border-cyan-400/70 shadow-lg">
              <Navigation className="w-4 h-4 text-cyan-300 shrink-0" />
              <span className="text-xs font-medium text-cyan-100 whitespace-nowrap">
                Base do Águia: clique no mapa para definir/mover o Heliponto do Helicóptero Águia
              </span>
              <button
                type="button"
                onClick={onCancelEagleBaseMode}
                className="text-xs font-semibold text-cyan-300 hover:text-cyan-200 cursor-pointer whitespace-nowrap"
              >
                Cancelar
              </button>
            </div>
          )}

          {buildMode && (
            <div className="pointer-events-auto flex items-center gap-3 px-4 py-2 rounded-lg bg-[#0d1522] border border-amber-400/70 shadow-lg">
              <span className="text-xs font-medium text-slate-100 whitespace-nowrap">
                Modo construção: clique em uma via para instalar Base {AGENCIES[buildMode].name} (
                {formatMoney(AGENCIES[buildMode].base + AGENCIES[buildMode].car)})
              </span>
              <button
                type="button"
                onClick={() => onToggleBuildMode(null)}
                className="text-xs font-semibold text-amber-300 hover:text-amber-200 cursor-pointer whitespace-nowrap"
              >
                Cancelar
              </button>
            </div>
          )}

          {phase2Banner && (
            <div className="pointer-events-auto flex items-center gap-3 px-4 py-2.5 rounded-lg bg-[#0f1d2e] border border-emerald-500/60 shadow-lg">
              <div className="text-xs text-slate-100">
                <span className="font-semibold text-emerald-400">Fase 2 liberada:</span> Guarda
                Municipal (153), Bombeiros (193) e SAMU (192) disponíveis para construção.
              </div>
              <button
                type="button"
                onClick={() => {
                  onSetDrawerTab('fleet');
                  onDismissPhase2Banner();
                }}
                className="text-xs font-semibold text-blue-400 hover:text-blue-300 cursor-pointer whitespace-nowrap"
              >
                Ver Bases
              </button>
              <button
                type="button"
                onClick={onDismissPhase2Banner}
                aria-label="Fechar aviso"
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {phase3Banner && (
            <div className="pointer-events-auto flex items-center gap-3 px-4 py-2.5 rounded-lg bg-[#1d140f] border border-orange-500/70 shadow-lg">
              <div className="text-xs text-slate-100">
                <span className="font-semibold text-orange-400">Fase 3 liberada:</span> Defesa
                Civil (199) disponível para riscos estruturais e enchentes.
              </div>
              <button
                type="button"
                onClick={() => {
                  onSetDrawerTab('fleet');
                  onDismissPhase3Banner();
                }}
                className="text-xs font-semibold text-orange-300 hover:text-orange-200 cursor-pointer whitespace-nowrap"
              >
                Construir DC
              </button>
              <button
                type="button"
                onClick={onDismissPhase3Banner}
                aria-label="Fechar aviso"
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Right Vertical Map Camera Controls */}
        <div className="pointer-events-auto flex flex-col gap-1.5 self-start">
          <button
            type="button"
            onClick={onZoomIn}
            aria-label="Aproximar mapa"
            className="w-9 h-9 flex items-center justify-center rounded-lg bg-[#0d1522]/95 border border-white/10 text-slate-200 hover:bg-[#162236] transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onZoomOut}
            aria-label="Afastar mapa"
            className="w-9 h-9 flex items-center justify-center rounded-lg bg-[#0d1522]/95 border border-white/10 text-slate-200 hover:bg-[#162236] transition-colors cursor-pointer"
          >
            <Minus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onResetView}
            aria-label="Centralizar mapa"
            className="w-9 h-9 flex items-center justify-center rounded-lg bg-[#0d1522]/95 border border-white/10 text-slate-200 hover:bg-[#162236] transition-colors cursor-pointer"
          >
            <Crosshair className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onToggleTilt}
            title={tilt ? 'Visão 2D' : 'Visão 3D'}
            aria-label={tilt ? 'Visão 2D' : 'Visão 3D'}
            className={`w-9 h-9 flex items-center justify-center rounded-lg border font-mono text-[11px] font-bold transition-colors cursor-pointer ${
              tilt
                ? 'bg-blue-600/25 border-blue-400/60 text-blue-200 hover:bg-blue-600/35'
                : 'bg-[#0d1522]/95 border-white/10 text-slate-200 hover:bg-[#162236]'
            }`}
          >
            {tilt ? '2D' : '3D'}
          </button>
        </div>
      </div>

      {/* Bottom Perimeter Row: Contextual Selection Card + Compact Radio Log */}
      <div className="pointer-events-none flex flex-col md:flex-row md:items-end justify-between px-3 pb-3 gap-2.5 md:gap-3">
        {/* Spacer on left under drawer */}
        <div className="hidden lg:block w-[304px] shrink-0" />

        {/* Contextual Selection Strip (Call, Base, or Place) */}
        <div className="pointer-events-auto flex-1 flex justify-center min-w-0">
          {selectedCall && (
            <div className="w-full max-w-xl bg-[#0d1522]/95 border border-white/15 rounded-lg px-4 py-3 shadow-xl">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs font-mono">
                    <span
                      className={
                        selectedCall.priority === 'Crítica'
                          ? 'text-red-400 font-semibold'
                          : selectedCall.priority === 'Alta'
                            ? 'text-amber-400 font-semibold'
                            : 'text-sky-400 font-semibold'
                      }
                    >
                      {selectedCall.priority}
                    </span>
                    <span className="text-slate-600">·</span>
                    <span className="text-slate-400">{selectedCall.id}</span>
                    {(() => {
                      const st = getOccurrenceStatus(game, selectedCall);
                      const stMeta = OCCURRENCE_STATUS_META[st];
                      return (
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded border font-semibold ${stMeta.colorClass}`}
                        >
                          {stMeta.label}
                        </span>
                      );
                    })()}
                    <span className="text-slate-600">·</span>
                    <span className="text-slate-300 truncate">{selectedCall.street}</span>
                  </div>
                  <div className="text-sm font-semibold text-white mt-0.5">
                    {selectedCall.title}
                  </div>
                  {selectedCall.displaced !== undefined && (
                    <div className="text-xs font-mono text-sky-400 mt-0.5">
                      {selectedCall.displaced} desalojados · Abrigos livres no mapa:{' '}
                      {totalShelterFree} vagas
                    </div>
                  )}
                  {selectedCall.denied && !selectedCall.request && (
                    <div className="text-xs font-mono text-amber-400 mt-0.5">
                      Apoio negado · Verba reduzida para 60%
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onSelectCall(null)}
                  aria-label="Fechar detalhes da ocorrência"
                  className="p-1 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {selectedCall.request ? (
                <div className="mt-2.5 pt-2.5 border-t border-amber-500/30 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="text-xs text-amber-200">
                    <span className="font-mono font-semibold text-amber-400">
                      Rádio {selectedCall.request.from}:
                    </span>{' '}
                    situação agravada — solicita{' '}
                    <span className="font-semibold text-white">
                      {AGENCIES[selectedCall.request.agency].name}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onAnswerSupport(selectedCall.id, true)}
                      className="px-3 py-1.5 rounded text-xs font-semibold text-white cursor-pointer whitespace-nowrap hover:opacity-90"
                      style={{ backgroundColor: AGENCIES[selectedCall.request.agency].color }}
                    >
                      Autorizar {AGENCIES[selectedCall.request.agency].short} (Crítica)
                    </button>
                    <button
                      type="button"
                      onClick={() => onAnswerSupport(selectedCall.id, false)}
                      className="px-3 py-1.5 rounded bg-white/10 hover:bg-white/15 text-xs font-semibold text-amber-200 cursor-pointer whitespace-nowrap"
                    >
                      Negar apoio (-40%)
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-2.5 pt-2.5 border-t border-white/10 space-y-2">
                  {/* Inline COPOM Intelligent Assisted Dispatch Bar for PM & GCM */}
                  {(() => {
                    const missingCopom = callNeedsIntelligentDispatch(selectedCall, game.vehicles);
                    if (missingCopom.length === 0) return null;
                    const patrol = toPatrolVehicles(game.vehicles, missingCopom);
                    const prep = prepareDispatch(patrol, toEmergencyOccurrence(selectedCall));
                    const refusedIds = new Set(
                      dispatchRecords
                        .filter(
                          r => r.occurrenceId === selectedCall.id && r.status === 'RECUSADO'
                        )
                        .map(r => r.vehicleId)
                    );
                    const rec =
                      prep.availableVehicles.find(v => !refusedIds.has(v.vehicleId)) ??
                      prep.recommendedVehicle;

                    return (
                      <div className="p-2 rounded-md bg-[#0b1f36] border border-sky-400/40 flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-[10px] font-mono text-sky-300 font-semibold">
                            <Radio className="w-3 h-3 shrink-0" />
                            <span>COPOM ASSISTIDO (PM/GCM)</span>
                            <span className="text-slate-500">·</span>
                            <span>{DISPATCH_STATUS_LABELS[prep.status]}</span>
                          </div>
                          {rec ? (
                            <div className="text-xs text-slate-100 mt-0.5">
                              Mais próxima:{' '}
                              <span className="font-mono font-bold text-white">{rec.prefix}</span>{' '}
                              <span className="text-[11px] text-slate-300 font-mono">
                                ({VEHICLE_STATUS_LABELS[rec.vehicleStatus]} ·{' '}
                                {rec.distanceKm.toFixed(2)} km · ~
                                {rec.estimatedArrivalMinutes.toFixed(1)}m)
                              </span>
                            </div>
                          ) : (
                            <div className="text-xs text-amber-200 mt-0.5">
                              Nenhuma viatura disponível · Aguardando decisão do operador
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {rec && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  onAuthorizeIntelligentDispatch(rec.vehicleId, selectedCall.id)
                                }
                                className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-[11px] font-semibold text-white cursor-pointer whitespace-nowrap"
                              >
                                Autorizar {rec.prefix}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onRefuseIntelligentDispatch(rec.vehicleId, selectedCall.id)
                                }
                                className="px-2 py-1 rounded bg-white/10 hover:bg-rose-500/20 text-[11px] font-semibold text-slate-200 hover:text-rose-200 cursor-pointer whitespace-nowrap"
                              >
                                Recusar
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => onToggleCopom(selectedCall.id)}
                            className="px-2 py-1 rounded bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-[11px] font-semibold text-sky-200 cursor-pointer whitespace-nowrap"
                          >
                            {rec ? 'Opções' : 'Decidir'}
                          </button>
                        </div>
                      </div>
                    );
                  })()}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {selectedCall.needs.map(agency => {
                        const assigned = game.vehicles.find(
                          v =>
                            v.call === selectedCall.id &&
                            v.agency === agency &&
                            (v.status === 'deslocando' || v.status === 'no_local')
                        );
                        if (assigned) {
                          return (
                            <span
                              key={agency}
                              className="text-xs font-mono text-emerald-400 px-2 py-1 rounded bg-emerald-500/10"
                            >
                              {assigned.id} · {STATUS_LABEL[assigned.status]}
                            </span>
                          );
                        }
                        if (agency === 'PM' || agency === 'GM') {
                          return (
                            <span
                              key={agency}
                              className="text-[11px] font-mono text-sky-300 px-2 py-1 rounded bg-sky-500/10 border border-sky-400/25"
                            >
                              {AGENCIES[agency].short}: Aguardando confirmação COPOM
                            </span>
                          );
                        }
                        const nearest = findNearestAvailableVehicle(game, agency, selectedCall.pos);
                        if (!nearest) {
                          const hasBase = game.bases.some(b => b.agency === agency);
                          return (
                            <span key={agency} className="text-xs text-slate-400">
                              {AGENCIES[agency].short}:{' '}
                              {hasBase ? 'Todas ocupadas' : 'Sem base construída'}
                            </span>
                          );
                        }
                        const distM = Math.round(distance(nearest.pos, selectedCall.pos));
                        const etaMin = Math.max(1, Math.round(distM / 11 / 60));
                        return (
                          <button
                            key={agency}
                            type="button"
                            onClick={() => onDispatchVehicle(nearest.id, selectedCall.id)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
                            style={{ backgroundColor: AGENCIES[agency].color }}
                          >
                            <Send className="w-3 h-3" />
                            Enviar {nearest.id} ({etaMin}m)
                          </button>
                        );
                      })}
                    </div>

                    {getMissingAgencies(game, selectedCall)
                      .filter(a => a !== 'PM' && a !== 'GM')
                      .some(a => findNearestAvailableVehicle(game, a, selectedCall.pos) !== null) && (
                      <button
                        type="button"
                        onClick={() => onQuickDispatchCall(selectedCall.id)}
                        className="px-3 py-1.5 rounded bg-white/10 hover:bg-white/15 text-xs font-semibold text-slate-100 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Despachar Apoios (F)
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Integrated Mutual Support, Civil Police Investigation & Controlled Águia Bar */}
              {!selectedCall.request && (() => {
                const allowedSupporters = getAllowedSupportAgencies(
                  selectedCall,
                  emergencyConfig
                ).filter(a => a !== 'AGUIA' && game.bases.some(b => b.agency === a));
                const existingInv = (game.investigations ?? []).find(
                  i => i.callId === selectedCall.id
                );
                const eagleAvailable =
                  emergencyConfig.eagleEnabled &&
                  (!emergencyConfig.eagleAdminOnly || isAdminMasterUser) &&
                  !selectedCall.needs.includes('AGUIA') &&
                  game.vehicles.some(v => v.agency === 'AGUIA' && v.status === 'disponivel');

                if (
                  allowedSupporters.length === 0 &&
                  !emergencyConfig.pcEnabled &&
                  !eagleAvailable
                ) {
                  return null;
                }

                return (
                  <div className="mt-2 pt-2 border-t border-white/8 flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] uppercase tracking-wider text-slate-500 mr-1">
                      Integração:
                    </span>
                    {allowedSupporters.slice(0, 4).map(agency => (
                      <button
                        key={agency}
                        type="button"
                        onClick={() => onRequestManualSupport(selectedCall.id, agency)}
                        className="px-2 py-1 rounded text-[11px] font-semibold bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                        style={{ borderColor: `${AGENCIES[agency].color}66` }}
                      >
                        + Apoio {AGENCIES[agency].short}
                      </button>
                    ))}
                    {eagleAvailable && (
                      <button
                        type="button"
                        onClick={() => onDeployEagle(selectedCall.id)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/50 text-cyan-200 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Navigation className="w-3 h-3" />
                        Acionar Águia
                      </button>
                    )}
                    {emergencyConfig.pcEnabled &&
                      (existingInv ? (
                        <button
                          type="button"
                          onClick={() => onToggleOps('pc')}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-400/50 text-indigo-200 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <FileSearch className="w-3 h-3" />
                          Ver {existingInv.id} (PC)
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onAssignInvestigation(selectedCall.id)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-400/40 text-indigo-200 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <FileSearch className="w-3 h-3" />
                          Designar PC
                        </button>
                      ))}
                  </div>
                );
              })()}
            </div>
          )}

          {!selectedCall && selectedBase && (
            <div className="w-full max-w-md bg-[#0d1522]/95 border border-white/15 rounded-lg px-4 py-3 shadow-xl">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-mono text-slate-400">
                    {selectedBase.id} · {AGENCIES[selectedBase.agency].phone}
                  </div>
                  <div className="text-sm font-semibold text-white">
                    {selectedBase.name || `Base ${AGENCIES[selectedBase.agency].name}`}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectBase(null)}
                  aria-label="Fechar detalhes da base"
                  className="p-1 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="mt-2.5 pt-2.5 border-t border-white/10 flex items-center justify-between gap-3">
                <span className="text-xs font-mono text-slate-300 tabular-nums">
                  Frota: {game.vehicles.filter(v => v.base === selectedBase.id).length}/4 viaturas
                </span>
                <button
                  type="button"
                  disabled={
                    game.vehicles.filter(v => v.base === selectedBase.id).length >= 4 ||
                    game.money < AGENCIES[selectedBase.agency].car
                  }
                  onClick={() => onBuyVehicle(selectedBase.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-500 disabled:bg-white/5 disabled:text-slate-500 text-xs font-semibold text-white transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                >
                  <Car className="w-3.5 h-3.5" />
                  + Viatura · {formatMoney(AGENCIES[selectedBase.agency].car)}
                </button>
              </div>
            </div>
          )}

          {!selectedCall && !selectedBase && selectedPlace && (
            <div className="w-full max-w-lg bg-[#0d1522]/95 border border-white/15 rounded-lg px-4 py-3 shadow-xl">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-mono text-slate-400">
                    {selectedPlace.kind === 'escola'
                      ? selectedPlace.shelter
                        ? `Abrigo em Escola · ${Math.floor(selectedPlace.free)}/${selectedPlace.capacity} vagas`
                        : `Escola · Proteção (+${formatMoney(SCHOOL_GUARD_REWARD)}) ou Abrigo (${SHELTER_CAPACITY} vagas)`
                      : selectedPlace.kind === 'hospital'
                        ? 'Hospital · Casos críticos e gerais'
                        : 'UPA · Pronto atendimento (não críticos)'}
                  </div>
                  <div className="text-sm font-semibold text-white mt-0.5">
                    {selectedPlace.name}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectPlace(null)}
                  aria-label="Fechar detalhes do local"
                  className="p-1 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {selectedPlace.kind === 'escola' ? (
                <div className="mt-2.5 pt-2.5 border-t border-white/10 space-y-2.5">
                  {selectedPlace.shelter && (
                    <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-orange-400 transition-transform duration-150 origin-left"
                        style={{
                          transform: `scaleX(${Math.min(1, selectedPlace.free / Math.max(1, selectedPlace.capacity))})`,
                        }}
                      />
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {(() => {
                      const guardUnit = game.vehicles.find(v => v.school === selectedPlace.id);
                      if (guardUnit) {
                        const remMin =
                          guardUnit.status === 'no_local' && guardUnit.until
                            ? Math.max(1, Math.ceil((guardUnit.until - game.time) / 60))
                            : null;
                        return (
                          <span className="text-xs font-mono text-teal-400">
                            {remMin !== null
                              ? `${guardUnit.id} em proteção escolar · restam ${remMin}m`
                              : `${guardUnit.id} a caminho da escola`}
                          </span>
                        );
                      }
                      const nearestGM = findNearestAvailableVehicle(game, 'GM', selectedPlace.pos);
                      const nearestPM = findNearestAvailableVehicle(game, 'PM', selectedPlace.pos);
                      const nearestAny = findNearestAvailableVehicle(game, null, selectedPlace.pos);

                      if (!nearestAny) {
                        return (
                          <span className="text-xs text-slate-400">
                            Sem viatura livre para ronda
                          </span>
                        );
                      }

                      return (
                        <div className="flex flex-wrap items-center gap-2">
                          {nearestGM && (
                            <button
                              type="button"
                              onClick={() => onGuardSchool(nearestGM.id, selectedPlace.id)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
                              style={{ backgroundColor: AGENCIES.GM.color }}
                            >
                              <Shield className="w-3 h-3" />
                              Ronda {nearestGM.id}
                            </button>
                          )}
                          {nearestPM && (
                            <button
                              type="button"
                              onClick={() => onGuardSchool(nearestPM.id, selectedPlace.id)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
                              style={{ backgroundColor: AGENCIES.PM.color }}
                            >
                              <Shield className="w-3 h-3" />
                              Ronda {nearestPM.id}
                            </button>
                          )}
                          {!nearestGM && !nearestPM && (
                            <button
                              type="button"
                              onClick={() => onGuardSchool(nearestAny.id, selectedPlace.id)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-teal-700 hover:bg-teal-600 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
                            >
                              <Shield className="w-3 h-3" />
                              Ronda {nearestAny.id}
                            </button>
                          )}
                        </div>
                      );
                    })()}

                    {!selectedPlace.shelter && (
                      <button
                        type="button"
                        disabled={game.money < SHELTER_COST}
                        onClick={() => onOpenShelter(selectedPlace.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-orange-600 hover:bg-orange-500 disabled:bg-white/5 disabled:text-slate-500 text-xs font-semibold text-white transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                      >
                        <Home className="w-3.5 h-3.5" />
                        Abrir Abrigo · {formatMoney(SHELTER_COST)}
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="mt-2.5 pt-2.5 border-t border-white/10 space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                    <span className="text-slate-300">
                      Leitos livres: {Math.floor(selectedPlace.free)}/{selectedPlace.capacity}
                    </span>
                    <span className="text-slate-400">Recuperação: +1 leito/h</span>
                  </div>
                  <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-transform duration-150 origin-left ${
                        Math.floor(selectedPlace.free) === 0
                          ? 'bg-red-500'
                          : selectedPlace.kind === 'hospital'
                            ? 'bg-rose-400'
                            : 'bg-amber-400'
                      }`}
                      style={{
                        transform: `scaleX(${Math.min(1, selectedPlace.free / Math.max(1, selectedPlace.capacity))})`,
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Bottom-Right Collapsible Radio Log */}
        {!wideMap && (
        <div className="pointer-events-auto w-full md:w-[320px] md:max-w-[42vw] bg-[#081326]/95 border border-white/10 rounded-lg overflow-hidden shrink-0">
          <button
            type="button"
            onClick={() => setLogExpanded(v => !v)}
            className="w-full px-3 py-1.5 flex items-center justify-between text-xs font-medium text-slate-300 hover:bg-white/5 border-b border-white/8 cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5">
              <Radio className="w-3.5 h-3.5 text-slate-400" />
              Rádio da Central
            </span>
            <span className="text-[11px] text-slate-500">
              {logExpanded ? 'Recolher' : 'Expandir'}
            </span>
          </button>
          <div
            className={`px-3 py-2 font-mono text-[11px] leading-relaxed text-slate-300 space-y-1 overflow-y-auto ops-scroll ${
              logExpanded ? 'max-h-52' : 'max-h-20'
            }`}
          >
            {game.log.slice(0, logExpanded ? 20 : 3).map((entry, idx) => (
              <div key={idx} className={idx === 0 ? 'text-slate-100' : 'text-slate-400'}>
                {entry}
              </div>
            ))}
          </div>
        </div>
        )}
      </div>

      {/* Financial Ledger Popover (Non-blocking) */}
      {ledgerOpen && (
        <div className="pointer-events-auto fixed top-14 right-4 z-30 w-[330px] max-w-[92vw] bg-[#0d1522] border border-white/15 rounded-lg shadow-2xl overflow-hidden">
          <div className="px-3.5 py-2.5 flex items-center justify-between border-b border-white/10">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-100">
              <Receipt className="w-3.5 h-3.5 text-slate-400" />
              Extrato Financeiro
            </span>
            <button
              type="button"
              onClick={() => setLedgerOpen(false)}
              aria-label="Fechar extrato financeiro"
              className="p-1 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="px-3.5 py-2.5 bg-[#090f19] border-b border-white/10 space-y-1">
            <div className="flex items-center justify-between text-xs font-mono tabular-nums">
              <span className="text-slate-400 font-sans">Custo fixo por hora</span>
              <span className={hourlyCost > 0 ? 'text-rose-400 font-semibold' : 'text-slate-400'}>
                {hourlyCost > 0 ? `-${formatMoney(hourlyCost)}/h` : 'R$ 0/h'}
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 tabular-nums">
              <span>R$ 500/base · R$ 150/viatura</span>
              {nextBillMin !== null && hourlyCost > 0 && <span>Próx. em {nextBillMin}m</span>}
            </div>
          </div>

          <div className="max-h-72 overflow-y-auto ops-scroll divide-y divide-white/8">
            {(game.ledger ?? []).length === 0 ? (
              <div className="px-3.5 py-6 text-center text-xs text-slate-500">
                Nenhuma movimentação registrada.
              </div>
            ) : (
              (game.ledger ?? []).map((entry, idx) => (
                <div
                  key={idx}
                  className="px-3.5 py-2 flex items-center justify-between gap-3 text-xs"
                >
                  <span className="text-slate-300 truncate">{entry.text}</span>
                  <span
                    className={`font-mono font-semibold tabular-nums shrink-0 ${
                      entry.value >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {entry.value >= 0 ? `+${formatMoney(entry.value)}` : formatMoney(entry.value)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Operational Statistics Popover (Non-blocking) */}
      {statsOpen && <StatsPopover game={game} onClose={() => setStatsOpen(false)} />}

      {/* Cloud Sync Popover (Non-blocking) */}
      {cloudOpen && (
        <CloudSync
          variant="popover"
          currentSnapshot={cloudSnapshot}
          onLoadCloud={onLoadCloud}
          onClose={() => setCloudOpen(false)}
        />
      )}

      {/* Subtle Pause Hint when Speed is 0 and no modal is open */}
      {speed === 0 && game.bases.length > 0 && (
        <div className="pointer-events-none fixed top-16 right-16 z-20">
          <button
            type="button"
            onClick={() => onSetSpeed(1)}
            className="pointer-events-auto inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-[#0d1522] border border-amber-500/50 text-xs font-medium text-amber-300 hover:bg-[#162236] cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Simulação pausada · Retomar (Espaço)
          </button>
        </div>
      )}
    </div>
  );
};
