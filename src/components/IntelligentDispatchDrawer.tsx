import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  History,
  MapPin,
  Navigation,
  Radio,
  RefreshCw,
  Route,
  Send,
  Shield,
  X,
  XCircle,
} from 'lucide-react';
import { AGENCIES, Call, Game, Pos } from '../game/engine';
import { CityMap, findRoute } from '../game/cities';
import { fetchRealRoute } from '../game/osmServices';
import {
  DISPATCH_CONFIG,
  DISPATCH_ORG_LABELS,
  DISPATCH_STATUS_LABELS,
  DispatchCandidate,
  DispatchRecord,
  DispatchStatus,
  VEHICLE_STATUS_LABELS,
  VehicleStatus,
  applyRealRouteToCandidate,
  callNeedsIntelligentDispatch,
  dispatchOrgToAgency,
  prepareDispatch,
  toEmergencyOccurrence,
  toPatrolVehicles,
} from '../game/intelligentDispatch';

interface IntelligentDispatchDrawerProps {
  open: boolean;
  game: Game;
  cityMap: CityMap;
  selectedCallId: string | null;
  operatorId: string;
  operatorLabel: string;
  records: DispatchRecord[];
  onClose: () => void;
  onSelectCall: (callId: string) => void;
  onFocusPos: (pos: Pos) => void;
  onAuthorizeDispatch: (vehicleId: string, callId: string) => string | null;
  onRefuseDispatch: (vehicleId: string, callId: string) => string | null;
  onReassignOccupied: (vehicleId: string, callId: string) => string | null;
  onCancelRecord: (recordId: string) => void;
}

const STATUS_BADGE_STYLE: Record<DispatchStatus, string> = {
  AGUARDANDO_OPERADOR: 'bg-sky-500/15 border-sky-400/40 text-sky-200',
  AGUARDANDO_DECISAO: 'bg-amber-500/15 border-amber-400/50 text-amber-200',
  AUTORIZADO: 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200',
  RECUSADO: 'bg-rose-500/15 border-rose-400/40 text-rose-200',
  DESPACHADO: 'bg-blue-500/20 border-blue-400/50 text-blue-200',
  EM_DESLOCAMENTO: 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200',
  CONCLUIDO: 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300',
  CANCELADO: 'bg-slate-500/15 border-slate-500/40 text-slate-400',
};

const VEHICLE_STATUS_BADGE: Record<VehicleStatus, string> = {
  DISPONIVEL: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/40',
  EM_PATRULHAMENTO: 'bg-sky-500/15 text-sky-300 border-sky-400/40',
  EM_DESLOCAMENTO: 'bg-amber-500/15 text-amber-300 border-amber-400/40',
  EM_ATENDIMENTO: 'bg-orange-500/15 text-orange-300 border-orange-400/40',
  FORA_DE_SERVICO: 'bg-slate-600/20 text-slate-400 border-slate-500/40',
};

function formatIsoTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export const IntelligentDispatchDrawer: React.FC<IntelligentDispatchDrawerProps> = ({
  open,
  game,
  cityMap,
  selectedCallId,
  operatorId,
  operatorLabel,
  records,
  onClose,
  onSelectCall,
  onFocusPos,
  onAuthorizeDispatch,
  onRefuseDispatch,
  onReassignOccupied,
  onCancelRecord,
}) => {
  const [tab, setTab] = useState<'dispatch' | 'history'>('dispatch');
  const [includeBothForces, setIncludeBothForces] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [pendingReassignId, setPendingReassignId] = useState<string | null>(null);
  const [routeMetrics, setRouteMetrics] = useState<
    Record<string, { distanceKm: number; estimatedArrivalMinutes: number }>
  >({});
  const [refiningRoutes, setRefiningRoutes] = useState<boolean>(false);

  // Eligible active calls that involve PM or GCM
  const eligibleCalls = useMemo<Call[]>(() => {
    return game.calls.filter(
      c => !c.done && (c.needs.includes('PM') || c.needs.includes('GM'))
    );
  }, [game.calls]);

  const activeCall = useMemo<Call | null>(() => {
    if (selectedCallId) {
      const exact = eligibleCalls.find(c => c.id === selectedCallId);
      if (exact) return exact;
    }
    return (
      eligibleCalls.find(c => callNeedsIntelligentDispatch(c, game.vehicles).length > 0) ??
      eligibleCalls[0] ??
      null
    );
  }, [eligibleCalls, game.vehicles, selectedCallId]);

  const missingEligibleAgencies = useMemo(
    () => (activeCall ? callNeedsIntelligentDispatch(activeCall, game.vehicles) : []),
    [activeCall, game.vehicles]
  );

  // Refused vehicle IDs for the currently inspected occurrence
  const refusedIdsForCall = useMemo(() => {
    if (!activeCall) return new Set<string>();
    return new Set(
      records
        .filter(r => r.occurrenceId === activeCall.id && r.status === 'RECUSADO')
        .map(r => r.vehicleId)
    );
  }, [activeCall, records]);

  // Run prepareDispatch strictly on PM / GCM patrol vehicles (NEVER auto-dispatches)
  const prepared = useMemo(() => {
    if (!activeCall) return null;
    const targetAgencies =
      !includeBothForces && missingEligibleAgencies.length > 0
        ? missingEligibleAgencies
        : undefined;
    const patrolVehicles = toPatrolVehicles(game.vehicles, targetAgencies);
    const occurrence = toEmergencyOccurrence(activeCall);
    const base = prepareDispatch(patrolVehicles, occurrence);

    const enrich = (list: DispatchCandidate[]): DispatchCandidate[] =>
      list
        .map(c => {
          const key = `${activeCall.id}:${c.vehicleId}`;
          const real = routeMetrics[key];
          if (real) {
            return {
              ...c,
              distanceKm: real.distanceKm,
              estimatedArrivalMinutes: real.estimatedArrivalMinutes,
              routeRefined: true,
            };
          }
          // Instant local street-graph route refinement over raw Haversine
          const simVehicle = game.vehicles.find(v => v.id === c.vehicleId);
          if (simVehicle) {
            const localPath = findRoute(cityMap, simVehicle.pos, activeCall.pos);
            if (localPath.length >= 2) {
              return applyRealRouteToCandidate(c, localPath, 34);
            }
          }
          return c;
        })
        .sort((a, b) => a.estimatedArrivalMinutes - b.estimatedArrivalMinutes);

    const availableEnriched = enrich(base.availableVehicles);
    const occupiedEnriched = enrich(base.occupiedVehicles);
    const nonRefusedAvailable = availableEnriched.filter(c => !refusedIdsForCall.has(c.vehicleId));
    const recommended = nonRefusedAvailable[0] ?? availableEnriched[0] ?? null;

    if (availableEnriched.length === 0) {
      return {
        ...base,
        status: 'AGUARDANDO_DECISAO' as DispatchStatus,
        recommendedVehicle: null,
        availableVehicles: [],
        occupiedVehicles: occupiedEnriched,
      };
    }

    return {
      ...base,
      status: 'AGUARDANDO_OPERADOR' as DispatchStatus,
      recommendedVehicle: recommended,
      availableVehicles: availableEnriched,
      occupiedVehicles: occupiedEnriched,
    };
  }, [
    activeCall,
    cityMap,
    game.vehicles,
    includeBothForces,
    missingEligibleAgencies,
    refusedIdsForCall,
    routeMetrics,
  ]);

  // Refine top 4 candidates with real OSRM road distance & ETA when panel opens or occurrence changes
  useEffect(() => {
    if (!open || !activeCall) return;
    let cancelled = false;
    const patrol = toPatrolVehicles(game.vehicles);
    const occ = toEmergencyOccurrence(activeCall);
    const topIds = prepareDispatch(patrol, occ)
      .availableVehicles.concat(prepareDispatch(patrol, occ).occupiedVehicles)
      .slice(0, 4)
      .map(c => c.vehicleId);

    const missingFetch = topIds.filter(vid => !routeMetrics[`${activeCall.id}:${vid}`]);
    if (missingFetch.length === 0) return;

    setRefiningRoutes(true);
    void Promise.all(
      missingFetch.map(async vid => {
        const simV = game.vehicles.find(v => v.id === vid);
        if (!simV) return null;
        const realRoute = await fetchRealRoute(simV.pos, activeCall.pos);
        if (!realRoute || realRoute.length < 2) return null;
        const refined = applyRealRouteToCandidate(
          {
            vehicleId: vid,
            prefix: vid,
            organization: simV.agency === 'GM' ? 'GUARDA_MUNICIPAL' : 'POLICIA_MILITAR',
            distanceKm: 0,
            estimatedArrivalMinutes: 0,
            vehicleStatus: 'DISPONIVEL',
          },
          realRoute,
          36
        );
        return {
          key: `${activeCall.id}:${vid}`,
          distanceKm: refined.distanceKm,
          estimatedArrivalMinutes: refined.estimatedArrivalMinutes,
        };
      })
    )
      .then(results => {
        if (cancelled) return;
        const patch: Record<string, { distanceKm: number; estimatedArrivalMinutes: number }> = {};
        for (const r of results) {
          if (r) {
            patch[r.key] = {
              distanceKm: r.distanceKm,
              estimatedArrivalMinutes: r.estimatedArrivalMinutes,
            };
          }
        }
        if (Object.keys(patch).length > 0) {
          setRouteMetrics(prev => ({ ...prev, ...patch }));
        }
      })
      .finally(() => {
        if (!cancelled) setRefiningRoutes(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeCall?.id, open]);

  useEffect(() => {
    setPendingReassignId(null);
    setFeedback(null);
  }, [activeCall?.id, open]);

  if (!open) return null;

  const handleAuthorize = (vehicleId: string) => {
    if (!activeCall) return;
    const err = onAuthorizeDispatch(vehicleId, activeCall.id);
    if (err) {
      setFeedback({ kind: 'err', text: err });
    } else {
      setFeedback({
        kind: 'ok',
        text: `Viatura ${vehicleId} autorizada e despachada para ${activeCall.id}.`,
      });
    }
  };

  const handleRefuse = (vehicleId: string) => {
    if (!activeCall) return;
    const err = onRefuseDispatch(vehicleId, activeCall.id);
    if (err) {
      setFeedback({ kind: 'err', text: err });
    } else {
      setFeedback({
        kind: 'ok',
        text: `Recomendação de ${vehicleId} recusada. Próxima candidata sugerida.`,
      });
    }
  };

  const handleConfirmReassign = (vehicleId: string) => {
    if (!activeCall) return;
    const err = onReassignOccupied(vehicleId, activeCall.id);
    setPendingReassignId(null);
    if (err) {
      setFeedback({ kind: 'err', text: err });
    } else {
      setFeedback({
        kind: 'ok',
        text: `Decisão operacional registrada: ${vehicleId} remanejada para ${activeCall.id}.`,
      });
    }
  };

  const activeRecordsCount = records.filter(
    r => r.status === 'DESPACHADO' || r.status === 'EM_DESLOCAMENTO'
  ).length;

  return (
    <aside
      aria-label="Sistema de Despacho Inteligente COPOM"
      className="fixed top-14 right-3 bottom-3 z-40 w-[390px] max-w-[calc(100vw-24px)] bg-[#0b1526]/98 border border-blue-400/35 rounded-xl shadow-2xl flex flex-col overflow-hidden backdrop-blur-md"
    >
      {/* Header */}
      <div className="px-3.5 py-2.5 bg-[#08101f] border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Radio className="w-4 h-4 text-sky-400 shrink-0" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-100 truncate">
              Despacho Inteligente COPOM
            </h2>
          </div>
          <div className="text-[10px] font-mono text-slate-400 mt-0.5 truncate">
            Modo: {DISPATCH_CONFIG.mode} · PM &amp; GCM · Op: {operatorLabel}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar Despacho Inteligente"
          className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Policy Strip */}
      <div className="px-3.5 py-1.5 bg-sky-950/40 border-b border-sky-400/20 flex items-center justify-between gap-2 text-[10px] font-mono text-sky-200 shrink-0">
        <span>Confirmação obrigatória · Auto-despacho: OFF</span>
        {refiningRoutes && (
          <span className="inline-flex items-center gap-1 text-sky-300">
            <RefreshCw className="w-2.5 h-2.5 animate-spin" />
            Rota
          </span>
        )}
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-2 p-1.5 bg-[#090f19] border-b border-white/10 gap-1 shrink-0">
        <button
          type="button"
          onClick={() => setTab('dispatch')}
          className={`py-1.5 px-2 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
            tab === 'dispatch'
              ? 'bg-[#172844] text-white border border-sky-400/40'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Send className="w-3.5 h-3.5 text-sky-400" />
          Despacho Assistido
          {eligibleCalls.filter(c => callNeedsIntelligentDispatch(c, game.vehicles).length > 0)
            .length > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-sky-500 text-slate-950 text-[10px] font-bold leading-none tabular-nums">
              {
                eligibleCalls.filter(
                  c => callNeedsIntelligentDispatch(c, game.vehicles).length > 0
                ).length
              }
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setTab('history')}
          className={`py-1.5 px-2 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
            tab === 'history'
              ? 'bg-[#172844] text-white border border-sky-400/40'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <History className="w-3.5 h-3.5 text-slate-300" />
          Decisões ({records.length})
          {activeRecordsCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 text-[10px] font-mono leading-none tabular-nums">
              {activeRecordsCount}
            </span>
          )}
        </button>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`mx-3 mt-2.5 px-3 py-2 rounded-md border text-[11px] flex items-center justify-between gap-2 shrink-0 ${
            feedback.kind === 'ok'
              ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
              : 'bg-rose-950/60 border-rose-500/40 text-rose-200'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-current opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Body */}
      <div className="flex-1 min-h-0 overflow-y-auto ops-scroll p-3 space-y-3">
        {tab === 'dispatch' ? (
          eligibleCalls.length === 0 ? (
            <div className="py-10 px-4 text-center space-y-2">
              <Shield className="w-8 h-8 text-slate-600 mx-auto" />
              <div className="text-xs font-semibold text-slate-300">
                Nenhuma ocorrência ativa de PM ou GCM
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                O Despacho Inteligente COPOM atua exclusivamente em ocorrências da Polícia Militar
                e da Guarda Civil Municipal, sempre aguardando confirmação do operador.
              </p>
            </div>
          ) : (
            <>
              {/* Occurrence Selector */}
              <div className="space-y-1.5">
                <label className="block text-[10px] font-mono uppercase tracking-wider text-slate-400">
                  Ocorrência elegível (PM / GCM)
                </label>
                <div className="flex gap-1.5 overflow-x-auto pb-1">
                  {eligibleCalls.map(call => {
                    const needsCount = callNeedsIntelligentDispatch(call, game.vehicles).length;
                    const isCurrent = activeCall?.id === call.id;
                    return (
                      <button
                        key={call.id}
                        type="button"
                        onClick={() => {
                          onSelectCall(call.id);
                          onFocusPos(call.pos);
                        }}
                        className={`shrink-0 px-2.5 py-1.5 rounded-md border text-left transition-colors cursor-pointer ${
                          isCurrent
                            ? 'bg-[#172844] border-sky-400/70 text-white'
                            : 'bg-[#0f1c31] border-white/10 text-slate-300 hover:border-white/25'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 text-[11px] font-mono">
                          <span className="font-bold">{call.id}</span>
                          {needsCount > 0 ? (
                            <span className="text-[9px] px-1 py-0.2 rounded bg-amber-500/20 text-amber-300">
                              Aguardando
                            </span>
                          ) : (
                            <span className="text-[9px] px-1 py-0.2 rounded bg-emerald-500/20 text-emerald-300">
                              Atendida
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400 max-w-[140px] truncate">
                          {call.title}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {activeCall && prepared && (
                <>
                  {/* Occurrence Summary Card */}
                  <div className="p-3 rounded-lg bg-[#101c31] border border-white/10 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-mono">
                        <span className="font-bold text-white">{activeCall.id}</span>
                        <span className="text-slate-500">·</span>
                        <span
                          className={
                            activeCall.priority === 'Crítica'
                              ? 'text-red-400 font-semibold'
                              : activeCall.priority === 'Alta'
                                ? 'text-amber-400 font-semibold'
                                : 'text-sky-400 font-semibold'
                          }
                        >
                          {activeCall.priority}
                        </span>
                      </div>
                      <span
                        className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded border ${
                          STATUS_BADGE_STYLE[prepared.status]
                        }`}
                      >
                        {DISPATCH_STATUS_LABELS[prepared.status]}
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-slate-100 leading-snug">
                      {activeCall.title}
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                      <span className="inline-flex items-center gap-1 truncate">
                        <MapPin className="w-3 h-3 text-slate-500 shrink-0" />
                        <span className="truncate">{activeCall.street}</span>
                      </span>
                      <span className="font-mono text-[10px] text-slate-500 shrink-0">
                        {activeCall.pos[1].toFixed(4)}, {activeCall.pos[0].toFixed(4)}
                      </span>
                    </div>
                    <div className="pt-1.5 flex items-center justify-between gap-2 border-t border-white/8">
                      <span className="text-[10px] font-mono text-slate-400">
                        {missingEligibleAgencies.length > 0
                          ? `Pendente: ${missingEligibleAgencies.map(a => AGENCIES[a].short).join(' + ')}`
                          : 'Unidade PM/GCM já designada'}
                      </span>
                      <label className="inline-flex items-center gap-1.5 text-[10px] text-slate-300 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={includeBothForces}
                          onChange={e => setIncludeBothForces(e.target.checked)}
                          className="accent-sky-500"
                        />
                        Exibir PM + GCM juntas
                      </label>
                    </div>
                  </div>

                  {/* Recommended Vehicle or Waiting Operator Decision Banner */}
                  {prepared.recommendedVehicle ? (
                    <div className="p-3 rounded-lg bg-[#0d2138] border border-sky-400/50 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono uppercase tracking-wider font-bold text-sky-300">
                          Recomendação COPOM · Mais Próxima
                        </span>
                        <span className="inline-flex items-center gap-1 text-[10px] font-mono text-sky-200">
                          <Route className="w-3 h-3" />
                          {prepared.recommendedVehicle.routeRefined ? 'Rota real' : 'Haversine'}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-2.5 h-2.5 rounded-xs shrink-0"
                              style={{
                                backgroundColor:
                                  AGENCIES[
                                    dispatchOrgToAgency(prepared.recommendedVehicle.organization)
                                  ].color,
                              }}
                            />
                            <span className="text-sm font-mono font-bold text-white">
                              {prepared.recommendedVehicle.prefix}
                            </span>
                            <span
                              className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                                VEHICLE_STATUS_BADGE[prepared.recommendedVehicle.vehicleStatus]
                              }`}
                            >
                              {VEHICLE_STATUS_LABELS[prepared.recommendedVehicle.vehicleStatus]}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-300 mt-0.5">
                            {DISPATCH_ORG_LABELS[prepared.recommendedVehicle.organization]}
                          </div>
                        </div>
                        <div className="text-right font-mono shrink-0">
                          <div className="text-sm font-bold text-sky-300 tabular-nums">
                            {prepared.recommendedVehicle.estimatedArrivalMinutes.toFixed(1)} min
                          </div>
                          <div className="text-[10px] text-slate-400 tabular-nums">
                            {prepared.recommendedVehicle.distanceKm.toFixed(2)} km
                          </div>
                        </div>
                      </div>

                      <p className="text-[11px] text-slate-300 leading-snug">{prepared.message}</p>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => handleAuthorize(prepared.recommendedVehicle!.vehicleId)}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-colors cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Autorizar e Despachar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRefuse(prepared.recommendedVehicle!.vehicleId)}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-white/8 hover:bg-rose-500/20 border border-white/10 hover:border-rose-400/40 text-xs font-semibold text-slate-200 hover:text-rose-200 transition-colors cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Recusar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="p-3 rounded-lg bg-[#22170a] border border-amber-400/50 space-y-2">
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <div className="text-xs font-bold text-amber-200">
                            AGUARDANDO DECISÃO DO OPERADOR
                          </div>
                          <p className="text-[11px] text-amber-100/90 leading-snug">
                            {prepared.message}
                          </p>
                          <p className="text-[10px] text-amber-300/80">
                            Nenhuma viatura ocupada será redirecionada automaticamente. Escolha
                            abaixo se deseja remanejar manualmente uma unidade em serviço ou
                            aguardar liberação.
                          </p>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Other Available / Patrolling Vehicles */}
                  {prepared.availableVehicles.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                        Viaturas Elegíveis Disponíveis / Patrulhamento (
                        {prepared.availableVehicles.length})
                      </div>
                      <div className="space-y-1.5">
                        {prepared.availableVehicles.map((cand, idx) => {
                          const wasRefused = refusedIdsForCall.has(cand.vehicleId);
                          const agency = dispatchOrgToAgency(cand.organization);
                          return (
                            <div
                              key={cand.vehicleId}
                              className={`p-2.5 rounded-md border flex items-center justify-between gap-2 ${
                                wasRefused
                                  ? 'bg-[#0e1522] border-rose-500/25 opacity-75'
                                  : idx === 0
                                    ? 'bg-[#122138] border-sky-400/35'
                                    : 'bg-[#0f1a2c] border-white/10'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 text-xs font-mono">
                                  <span
                                    className="w-2 h-2 rounded-xs shrink-0"
                                    style={{ backgroundColor: AGENCIES[agency].color }}
                                  />
                                  <span className="font-semibold text-slate-100">
                                    {cand.prefix}
                                  </span>
                                  <span
                                    className={`text-[9px] px-1.5 py-0.5 rounded border ${
                                      VEHICLE_STATUS_BADGE[cand.vehicleStatus]
                                    }`}
                                  >
                                    {VEHICLE_STATUS_LABELS[cand.vehicleStatus]}
                                  </span>
                                  {wasRefused && (
                                    <span className="text-[9px] text-rose-300 font-semibold">
                                      Recusada
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] font-mono text-slate-400 mt-0.5 tabular-nums">
                                  {cand.distanceKm.toFixed(2)} km · ~
                                  {cand.estimatedArrivalMinutes.toFixed(1)} min{' '}
                                  {cand.routeRefined ? '(rota)' : '(Haversine)'}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleAuthorize(cand.vehicleId)}
                                className="px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-500 text-[11px] font-semibold text-white cursor-pointer whitespace-nowrap shrink-0"
                              >
                                Autorizar
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Occupied Vehicles Requiring Specific Operator Decision */}
                  {prepared.occupiedVehicles.length > 0 && (
                    <div className="space-y-1.5 pt-1 border-t border-white/10">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono uppercase tracking-wider text-amber-300/90">
                          Viaturas Ocupadas — Requer Decisão Operacional (
                          {prepared.occupiedVehicles.length})
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        {prepared.occupiedVehicles.map(cand => {
                          const simV = game.vehicles.find(v => v.id === cand.vehicleId);
                          const alreadyOnThisCall = simV?.call === activeCall.id;
                          const isConfirming = pendingReassignId === cand.vehicleId;
                          const agency = dispatchOrgToAgency(cand.organization);
                          return (
                            <div
                              key={cand.vehicleId}
                              className="p-2.5 rounded-md bg-[#161414] border border-amber-500/25 space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 text-xs font-mono">
                                    <span
                                      className="w-2 h-2 rounded-xs shrink-0"
                                      style={{ backgroundColor: AGENCIES[agency].color }}
                                    />
                                    <span className="font-semibold text-slate-100">
                                      {cand.prefix}
                                    </span>
                                    <span
                                      className={`text-[9px] px-1.5 py-0.5 rounded border ${
                                        VEHICLE_STATUS_BADGE[cand.vehicleStatus]
                                      }`}
                                    >
                                      {VEHICLE_STATUS_LABELS[cand.vehicleStatus]}
                                    </span>
                                  </div>
                                  <div className="text-[10px] font-mono text-slate-400 mt-0.5 tabular-nums">
                                    {cand.distanceKm.toFixed(2)} km · ~
                                    {cand.estimatedArrivalMinutes.toFixed(1)} min
                                    {simV?.call ? ` · Atual: ${simV.call}` : ''}
                                  </div>
                                </div>

                                {alreadyOnThisCall ? (
                                  <span className="text-[10px] font-mono text-emerald-400 font-semibold shrink-0">
                                    Nesta ocorrência
                                  </span>
                                ) : isConfirming ? (
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => handleConfirmReassign(cand.vehicleId)}
                                      className="px-2 py-1 rounded bg-amber-600 hover:bg-amber-500 text-[10px] font-bold text-white cursor-pointer whitespace-nowrap"
                                    >
                                      Confirmar
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setPendingReassignId(null)}
                                      className="px-1.5 py-1 rounded bg-white/10 hover:bg-white/15 text-[10px] text-slate-300 cursor-pointer"
                                    >
                                      Não
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setPendingReassignId(cand.vehicleId)}
                                    className="px-2 py-1 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-[10px] font-semibold text-amber-200 cursor-pointer whitespace-nowrap shrink-0"
                                  >
                                    Remanejar
                                  </button>
                                )}
                              </div>

                              {isConfirming && (
                                <div className="text-[10px] text-amber-200/90 bg-amber-950/50 border border-amber-500/30 rounded px-2 py-1.5">
                                  Decisão operacional específica: retirar {cand.prefix} de{' '}
                                  <span className="font-mono font-semibold">
                                    {simV?.call || 'serviço atual'}
                                  </span>{' '}
                                  e redirecionar para{' '}
                                  <span className="font-mono font-semibold">{activeCall.id}</span>?
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              )}
            </>
          )
        ) : (
          /* Dispatch Audit History Tab */
          <div className="space-y-2">
            <div className="text-[10px] font-mono text-slate-400">
              Operador atual: <span className="text-slate-200">{operatorId}</span>
            </div>
            {records.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                Nenhuma decisão de despacho registrada neste turno.
              </div>
            ) : (
              records.map(rec => {
                const canCancel =
                  rec.status === 'DESPACHADO' || rec.status === 'EM_DESLOCAMENTO';
                return (
                  <div
                    key={rec.id}
                    className="p-2.5 rounded-md bg-[#0f1a2c] border border-white/10 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-mono">
                        <Navigation className="w-3 h-3 text-sky-400 shrink-0" />
                        <span className="font-bold text-white">
                          {rec.prefix || rec.vehicleId}
                        </span>
                        <span className="text-slate-500">→</span>
                        <span className="text-slate-300">
                          {rec.occurrenceProtocol || rec.occurrenceId}
                        </span>
                      </div>
                      <span
                        className={`text-[9px] font-mono font-semibold px-1.5 py-0.5 rounded border ${
                          STATUS_BADGE_STYLE[rec.status]
                        }`}
                      >
                        {DISPATCH_STATUS_LABELS[rec.status]}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                      <span className="truncate">Op: {rec.operatorId}</span>
                      <span className="inline-flex items-center gap-1 shrink-0">
                        <Clock className="w-2.5 h-2.5" />
                        {formatIsoTime(rec.dispatchedAt || rec.decisionAt || rec.createdAt)}
                      </span>
                    </div>

                    {rec.note && (
                      <div className="text-[10px] text-amber-200/85 bg-amber-950/30 border border-amber-500/20 rounded px-2 py-1">
                        {rec.note}
                      </div>
                    )}

                    {canCancel && (
                      <div className="pt-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => onCancelRecord(rec.id)}
                          className="px-2 py-0.5 rounded bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-[10px] font-semibold text-rose-200 cursor-pointer"
                        >
                          Cancelar Despacho
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
