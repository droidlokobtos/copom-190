import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  FileSearch,
  History,
  MapPin,
  Navigation,
  Radio,
  Shield,
  Users,
  X,
} from 'lucide-react';
import { AGENCIES, Agency, Game, formatClock } from '../game/engine';
import {
  CivilInvestigation,
  EMERGENCY_SYSTEM,
  EmergencySystemConfig,
  INVESTIGATION_STATUS_LABEL,
  InvestigationStatus,
  generateUnitRoster,
  getUnitPermissions,
} from '../game/emergencySystem';

export type OpsPanelTab = 'pc' | 'aguia' | 'units';

interface EmergencyOpsDrawerProps {
  open: boolean;
  initialTab?: OpsPanelTab;
  onClose: () => void;
  game: Game;
  emergencyConfig: EmergencySystemConfig;
  isAdminMasterUser: boolean;
  onDeployEagle: (callId: string) => void;
  onStartPlaceEagleBase: () => void;
  onAssignInvestigation: (callId: string) => void;
  onUpdateInvestigation: (
    investigationId: string,
    patch: { status?: InvestigationStatus; notes?: string; report?: string; timelineText?: string }
  ) => void;
  onFocusPos: (pos: [number, number]) => void;
}

const STATUS_BADGE: Record<string, string> = {
  disponivel: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  deslocando: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
  no_local: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  retornando: 'bg-slate-700/60 text-slate-300 border-slate-600',
  transportando: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
  manutencao: 'bg-orange-500/20 text-orange-300 border-orange-500/40',
};

const UNIT_STATUS_LABEL: Record<string, string> = {
  disponivel: 'Disponível',
  deslocando: 'Em Deslocamento',
  no_local: 'Em Atendimento',
  retornando: 'Retornando',
  transportando: 'Transportando',
  manutencao: 'Manutenção',
};

const NEXT_INV_STATUS: Record<InvestigationStatus, InvestigationStatus | null> = {
  DESIGNADA: 'EM_ANALISE',
  EM_ANALISE: 'RELATORIO_EM_ELABORACAO',
  RELATORIO_EM_ELABORACAO: 'CONCLUIDA',
  CONCLUIDA: null,
};

export const EmergencyOpsDrawer: React.FC<EmergencyOpsDrawerProps> = ({
  open,
  initialTab = 'pc',
  onClose,
  game,
  emergencyConfig,
  isAdminMasterUser,
  onDeployEagle,
  onStartPlaceEagleBase,
  onAssignInvestigation,
  onUpdateInvestigation,
  onFocusPos,
}) => {
  const [tab, setTab] = useState<OpsPanelTab>(initialTab);
  useEffect(() => {
    if (open && initialTab) {
      setTab(initialTab);
    }
  }, [open, initialTab]);
  const [selectedInvId, setSelectedInvId] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [reportDraft, setReportDraft] = useState('');
  const [selectedCallForEagle, setSelectedCallForEagle] = useState<string>('');
  const [agencyFilter, setAgencyFilter] = useState<Agency | 'ALL'>('ALL');
  const [expandedUnitId, setExpandedUnitId] = useState<string | null>(null);

  const investigations = game.investigations ?? [];
  const eagleDeployments = game.eagleDeployments ?? [];
  const activeCalls = useMemo(() => game.calls.filter(c => !c.done), [game.calls]);
  const assignableCallsForPC = useMemo(
    () =>
      game.calls
        .filter(c => !investigations.some(inv => inv.callId === c.id))
        .slice(-12)
        .reverse(),
    [game.calls, investigations]
  );

  const eagleBase = useMemo(() => game.bases.find(b => b.agency === 'AGUIA') ?? null, [game.bases]);
  const eagleUnits = useMemo(
    () => game.vehicles.filter(v => v.agency === 'AGUIA'),
    [game.vehicles]
  );
  const availableEagle = useMemo(
    () => eagleUnits.find(v => v.status === 'disponivel') ?? null,
    [eagleUnits]
  );

  const canControlEagle =
    emergencyConfig.eagleEnabled && (!emergencyConfig.eagleAdminOnly || isAdminMasterUser);
  const canConfigureEagleBase =
    emergencyConfig.eagleEnabled &&
    (isAdminMasterUser || emergencyConfig.eagleBaseConfigurable);

  const filteredUnits = useMemo(
    () =>
      agencyFilter === 'ALL'
        ? game.vehicles
        : game.vehicles.filter(v => v.agency === agencyFilter),
    [agencyFilter, game.vehicles]
  );

  const openInvestigationCount = investigations.filter(i => i.status !== 'CONCLUIDA').length;

  const selectedInv: CivilInvestigation | null =
    investigations.find(i => i.id === selectedInvId) ?? investigations[0] ?? null;

  function selectInvestigation(inv: CivilInvestigation) {
    setSelectedInvId(inv.id);
    setNotesDraft(inv.notes);
    setReportDraft(inv.report);
  }

  if (!open) return null;

  const activeNotes =
    selectedInv && selectedInvId === selectedInv.id ? notesDraft : selectedInv?.notes ?? '';
  const activeReport =
    selectedInv && selectedInvId === selectedInv.id ? reportDraft : selectedInv?.report ?? '';

  return (
    <aside
      aria-label="Centro de Operações Integradas — Polícia Civil, Helicóptero Águia e Efetivo"
      className="fixed top-14 right-4 z-30 w-[430px] max-w-[95vw] h-[590px] max-h-[82vh] rounded-xl bg-[#0d1117]/95 backdrop-blur-md border border-slate-700/80 shadow-2xl flex flex-col overflow-hidden text-slate-100"
    >
      {/* Header */}
      <div className="px-3.5 py-2.5 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Shield className="w-4 h-4 text-cyan-400 shrink-0" />
          <div className="min-w-0">
            <h2 className="text-[12px] font-black tracking-wider uppercase text-slate-100 truncate">
              Forças Integradas · PC / Águia
            </h2>
            <p className="text-[10px] text-slate-400 truncate">
              Investigação Criminal, Apoio Aéreo e Efetivo Operacional
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar painel de operações integradas"
          className="w-7 h-7 rounded-md bg-slate-800/80 hover:bg-slate-700 border border-slate-700 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* 3 Operational Tabs */}
      <div className="grid grid-cols-3 gap-1 p-1.5 bg-slate-900/90 border-b border-slate-800 shrink-0">
        <button
          type="button"
          onClick={() => setTab('pc')}
          className={`px-2 py-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
            tab === 'pc'
              ? 'bg-indigo-500/20 border-indigo-400/50 text-indigo-200'
              : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:text-slate-200'
          }`}
        >
          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider">
            <span className="inline-flex items-center gap-1">
              <FileSearch className="w-3 h-3" />
              Polícia Civil
            </span>
            {openInvestigationCount > 0 && (
              <span className="px-1.5 rounded-full bg-indigo-500 text-white text-[9px]">
                {openInvestigationCount}
              </span>
            )}
          </div>
          <div className="text-[10px] text-slate-400 truncate mt-0.5">Investigações</div>
        </button>

        <button
          type="button"
          onClick={() => setTab('aguia')}
          className={`px-2 py-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
            tab === 'aguia'
              ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
              : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:text-slate-200'
          }`}
        >
          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider">
            <span className="inline-flex items-center gap-1">
              <Navigation className="w-3 h-3" />
              Águia
            </span>
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                availableEagle ? 'bg-emerald-400' : eagleUnits.length > 0 ? 'bg-amber-400' : 'bg-slate-600'
              }`}
            />
          </div>
          <div className="text-[10px] text-slate-400 truncate mt-0.5">
            {availableEagle ? 'Pronto na base' : eagleUnits.length > 0 ? 'Em operação' : 'Sem heliponto'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setTab('units')}
          className={`px-2 py-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
            tab === 'units'
              ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
              : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:text-slate-200'
          }`}
        >
          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider">
            <span className="inline-flex items-center gap-1">
              <Users className="w-3 h-3" />
              Unidades
            </span>
            <span className="font-mono text-[10px] text-slate-300">{game.vehicles.length}</span>
          </div>
          <div className="text-[10px] text-slate-400 truncate mt-0.5">Efetivo & Histórico</div>
        </button>
      </div>

      {/* Tab Body */}
      <div className="flex-1 min-h-0 overflow-y-auto ops-scroll p-3 space-y-3">
        {/* ================= TAB 1: POLÍCIA CIVIL ================= */}
        {tab === 'pc' && (
          <>
            <div className="p-2.5 rounded-lg bg-indigo-950/35 border border-indigo-500/30 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-indigo-200">
                  Módulo de Investigação · Polícia Civil (197)
                </span>
                <span className="text-[10px] font-mono text-indigo-300">
                  {investigations.length} registro(s)
                </span>
              </div>
              <p className="text-[10px] text-slate-400 leading-relaxed">
                {EMERGENCY_SYSTEM.policeForces.civilPolice.responsibilities.join(' · ')}
              </p>
            </div>

            {/* Designate an occurrence manually */}
            {assignableCallsForPC.length > 0 && (
              <div className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800 space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Designar ocorrência para investigação
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {assignableCallsForPC.slice(0, 4).map(c => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onAssignInvestigation(c.id)}
                      className="px-2 py-1 rounded bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-400/35 text-[10px] font-semibold text-indigo-200 cursor-pointer"
                    >
                      + {c.id} · {c.title.slice(0, 26)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Investigations List */}
            {investigations.length === 0 ? (
              <div className="py-8 px-4 text-center rounded-lg bg-slate-900/60 border border-slate-800">
                <FileSearch className="w-6 h-6 text-slate-600 mx-auto mb-1.5" />
                <p className="text-xs font-semibold text-slate-300">
                  Nenhuma investigação aberta
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Ocorrências criminais são designadas automaticamente ou podem ser encaminhadas acima.
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {investigations.map(inv => {
                    const active = selectedInv?.id === inv.id;
                    return (
                      <button
                        key={inv.id}
                        type="button"
                        onClick={() => selectInvestigation(inv)}
                        className={`px-2 py-1 rounded-md border text-[10px] font-mono cursor-pointer transition-colors ${
                          active
                            ? 'bg-indigo-500/25 border-indigo-400 text-white font-bold'
                            : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {inv.id} · {inv.callId}{' '}
                        {inv.status === 'CONCLUIDA' ? '✓' : '•'}
                      </button>
                    );
                  })}
                </div>

                {selectedInv && (
                  <div className="p-3 rounded-lg bg-slate-900/85 border border-slate-800 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-slate-100">
                          {selectedInv.id} · {selectedInv.callTitle}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          Ocorrência {selectedInv.callId} · {selectedInv.street} · Unidade{' '}
                          <span className="font-mono text-indigo-300">
                            {selectedInv.assignedUnitId}
                          </span>
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded border text-[10px] font-bold shrink-0 ${
                          selectedInv.status === 'CONCLUIDA'
                            ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                            : 'bg-indigo-500/20 border-indigo-400/40 text-indigo-200'
                        }`}
                      >
                        {INVESTIGATION_STATUS_LABEL[selectedInv.status]}
                      </span>
                    </div>

                    {/* Assigned Civil Police Crew */}
                    <div className="p-2 rounded bg-slate-950/70 border border-slate-800/80 space-y-1">
                      <div className="text-[10px] font-semibold text-slate-400">
                        Equipe de Investigação
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedInv.investigators.map(m => (
                          <span
                            key={m.badge}
                            className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-[10px] text-slate-200"
                          >
                            <span className="font-mono text-indigo-300">{m.badge}</span> {m.name} (
                            {m.role})
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Analysis Notes */}
                    <label className="block space-y-1">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Análise da Ocorrência & Evidências
                      </span>
                      <textarea
                        rows={2}
                        value={activeNotes}
                        onFocus={() => {
                          if (selectedInvId !== selectedInv.id) {
                            selectInvestigation(selectedInv);
                          }
                        }}
                        onChange={e => {
                          if (selectedInvId !== selectedInv.id) {
                            setSelectedInvId(selectedInv.id);
                            setReportDraft(selectedInv.report);
                          }
                          setNotesDraft(e.target.value);
                        }}
                        placeholder="Registre diligências, suspeitos e elementos apurados..."
                        className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-xs text-slate-100 focus:border-indigo-400 focus:outline-none"
                      />
                    </label>

                    {/* Official Investigation Report */}
                    <label className="block space-y-1">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Relatório Oficial de Investigação
                      </span>
                      <textarea
                        rows={3}
                        value={activeReport}
                        onFocus={() => {
                          if (selectedInvId !== selectedInv.id) {
                            selectInvestigation(selectedInv);
                          }
                        }}
                        onChange={e => {
                          if (selectedInvId !== selectedInv.id) {
                            setSelectedInvId(selectedInv.id);
                            setNotesDraft(selectedInv.notes);
                          }
                          setReportDraft(e.target.value);
                        }}
                        placeholder="Redija o relatório conclusivo da Polícia Civil..."
                        className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-xs text-slate-100 focus:border-indigo-400 focus:outline-none"
                      />
                    </label>

                    {/* Save & Progress Actions */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateInvestigation(selectedInv.id, {
                            notes: activeNotes,
                            report: activeReport,
                            timelineText: 'Análise e relatório atualizados pela equipe PC.',
                          })
                        }
                        className="px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-slate-200 cursor-pointer"
                      >
                        Salvar Anotações
                      </button>

                      {NEXT_INV_STATUS[selectedInv.status] && (
                        <button
                          type="button"
                          onClick={() => {
                            const nextStatus = NEXT_INV_STATUS[selectedInv.status]!;
                            onUpdateInvestigation(selectedInv.id, {
                              status: nextStatus,
                              notes: activeNotes,
                              report:
                                activeReport ||
                                (nextStatus === 'CONCLUIDA'
                                  ? `Relatório conclusivo da ocorrência ${selectedInv.callId} arquivado pela Polícia Civil.`
                                  : activeReport),
                            });
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold cursor-pointer"
                        >
                          <ClipboardCheck className="w-3.5 h-3.5" />
                          Avançar para{' '}
                          {INVESTIGATION_STATUS_LABEL[NEXT_INV_STATUS[selectedInv.status]!]}
                        </button>
                      )}
                    </div>

                    {/* Timeline */}
                    <div className="pt-2 border-t border-slate-800 space-y-1">
                      <div className="text-[10px] font-semibold text-slate-400">
                        Andamento do Inquérito
                      </div>
                      {selectedInv.timeline
                        .slice()
                        .reverse()
                        .map((ev, idx) => (
                          <div
                            key={`${ev.time}_${idx}`}
                            className="text-[10px] text-slate-300 flex items-start gap-2"
                          >
                            <span className="font-mono text-slate-500 shrink-0">
                              {formatClock(ev.time)}
                            </span>
                            <span>{ev.text}</span>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </>
        )}

        {/* ================= TAB 2: HELICÓPTERO ÁGUIA ================= */}
        {tab === 'aguia' && (
          <>
            <div className="p-3 rounded-lg bg-cyan-950/35 border border-cyan-500/35 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Navigation className="w-4 h-4 text-cyan-400" />
                  <div>
                    <div className="text-xs font-bold text-cyan-100">
                      Grupamento Aéreo · Helicóptero Águia
                    </div>
                    <div className="text-[10px] text-cyan-300/80">
                      Acionamento controlado (nunca automático) · Vinculado a ocorrência
                    </div>
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                    availableEagle
                      ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                      : eagleUnits.length > 0
                        ? 'bg-amber-500/20 border-amber-500/40 text-amber-200'
                        : 'bg-slate-800 border-slate-700 text-slate-400'
                  }`}
                >
                  {availableEagle
                    ? `${availableEagle.id} Disponível`
                    : eagleUnits.length > 0
                      ? UNIT_STATUS_LABEL[eagleUnits[0].status]
                      : 'Sem Base'}
                </span>
              </div>

              {/* Base Location Card */}
              <div className="p-2 rounded bg-slate-950/75 border border-slate-800 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-slate-200 truncate">
                    {eagleBase?.name || game.eagleBaseName || emergencyConfig.eagleBaseName}
                  </div>
                  <div className="text-[10px] font-mono text-slate-400">
                    {eagleBase
                      ? `${eagleBase.pos[1].toFixed(4)}, ${eagleBase.pos[0].toFixed(4)}`
                      : 'Heliponto não instalado nesta cidade'}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {eagleBase && (
                    <button
                      type="button"
                      onClick={() => onFocusPos(eagleBase.pos)}
                      className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[10px] text-slate-200 cursor-pointer"
                    >
                      Ver Base
                    </button>
                  )}
                  {canConfigureEagleBase && (
                    <button
                      type="button"
                      onClick={onStartPlaceEagleBase}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/45 text-[10px] font-semibold text-cyan-200 cursor-pointer"
                    >
                      <MapPin className="w-3 h-3" />
                      {eagleBase ? 'Mover Base' : 'Configurar Base'}
                    </button>
                  )}
                </div>
              </div>

              {/* Crew */}
              {eagleUnits.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {(eagleUnits[0].members ?? generateUnitRoster('AGUIA', eagleUnits[0].id)).map(
                    m => (
                      <span
                        key={m.badge}
                        className="px-1.5 py-0.5 rounded bg-slate-900/90 border border-slate-800 text-[10px] text-slate-200"
                      >
                        <span className="font-mono text-cyan-300">{m.badge}</span> {m.name} ·{' '}
                        {m.role}
                      </span>
                    )
                  )}
                </div>
              )}
            </div>

            {/* Controlled Deployment Selector */}
            <div className="p-3 rounded-lg bg-slate-900/85 border border-slate-800 space-y-2">
              <div className="text-[11px] font-bold text-slate-200">
                Acionar Helicóptero Águia para Ocorrência
              </div>
              {!canControlEagle ? (
                <p className="text-[11px] text-amber-300">
                  Acionamento do Águia restrito ao Admin Master ou temporariamente desativado.
                </p>
              ) : !availableEagle ? (
                <p className="text-[11px] text-slate-400">
                  {eagleUnits.length === 0
                    ? 'Configure a Base Aérea do Águia acima (ou construa em Frota) para habilitar o acionamento.'
                    : 'Aeronave Águia atualmente em missão ou manutenção.'}
                </p>
              ) : activeCalls.length === 0 ? (
                <p className="text-[11px] text-slate-400">
                  Nenhuma ocorrência ativa no momento. O Águia exige uma ocorrência vinculada.
                </p>
              ) : (
                <div className="space-y-2">
                  <select
                    value={selectedCallForEagle || activeCalls[0].id}
                    onChange={e => setSelectedCallForEagle(e.target.value)}
                    aria-label="Selecionar ocorrência para apoio aéreo do Águia"
                    className="w-full px-2.5 py-2 rounded bg-slate-950 border border-slate-700 text-xs text-slate-100"
                  >
                    {activeCalls.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.id} · [{c.priority}] {c.title} — {c.street}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      const targetId =
                        activeCalls.find(c => c.id === selectedCallForEagle)?.id ??
                        activeCalls[0].id;
                      onDeployEagle(targetId);
                    }}
                    className="w-full py-2 px-3 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-slate-950 text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Radio className="w-3.5 h-3.5" />
                    Acionar {availableEagle.id} em Apoio Aéreo
                  </button>
                </div>
              )}
            </div>

            {/* Deployment History */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
                <History className="w-3.5 h-3.5 text-cyan-400" />
                Histórico de Acionamentos ({eagleDeployments.length})
              </div>
              {eagleDeployments.length === 0 ? (
                <p className="text-[11px] text-slate-500 bg-slate-900/60 border border-slate-800 rounded-lg p-4 text-center">
                  Nenhum acionamento aéreo registrado ainda.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {eagleDeployments.map(dep => (
                    <div
                      key={dep.id}
                      className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-mono font-bold text-cyan-300">
                          {dep.unitId} → {dep.callId}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                            dep.status === 'CONCLUIDO'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-cyan-500/20 text-cyan-200'
                          }`}
                        >
                          {dep.status.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-200 truncate">{dep.callTitle}</div>
                      <div className="flex items-center justify-between text-[10px] text-slate-500 font-mono">
                        <span>Origem: {dep.triggeredBy === 'ADMIN_MASTER' ? 'Admin Master' : 'Sistema'}</span>
                        <span>
                          {formatClock(dep.startedAt)}
                          {dep.endedAt ? ` → ${formatClock(dep.endedAt)}` : ''}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {/* ================= TAB 3: UNIDADES & EFETIVO ================= */}
        {tab === 'units' && (
          <>
            <div className="flex flex-wrap gap-1">
              {(['ALL', 'PM', 'GM', 'PC', 'AGUIA', 'BOMBEIROS', 'SAMU', 'DC'] as const).map(f => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setAgencyFilter(f)}
                  className={`px-2 py-1 rounded text-[10px] font-bold border cursor-pointer ${
                    agencyFilter === f
                      ? 'bg-sky-500/25 border-sky-400/60 text-white'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {f === 'ALL' ? 'Todas' : AGENCIES[f].short}
                </button>
              ))}
            </div>

            {filteredUnits.length === 0 ? (
              <div className="py-8 text-center rounded-lg bg-slate-900/60 border border-slate-800 text-xs text-slate-400">
                Nenhuma unidade cadastrada para este filtro. Construa bases na aba Frota.
              </div>
            ) : (
              <div className="space-y-2">
                {filteredUnits.map(v => {
                  const meta = AGENCIES[v.agency];
                  const members = v.members ?? generateUnitRoster(v.agency, v.id);
                  const permissions = v.permissions ?? getUnitPermissions(v.agency);
                  const history = v.history ?? [];
                  const expanded = expandedUnitId === v.id;

                  return (
                    <div
                      key={v.id}
                      className="p-2.5 rounded-lg bg-slate-900/85 border border-slate-800 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onFocusPos(v.pos)}
                          className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
                        >
                          <svg width="10" height="10" aria-hidden="true" className="shrink-0">
                            <circle cx="5" cy="5" r="5" fill={meta.color} />
                          </svg>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-100 truncate">
                              {v.id} · {meta.name}
                            </div>
                            <div className="text-[10px] font-mono text-slate-400">
                              Base {v.base} · {v.call ? `Ocorrência ${v.call}` : 'Sem ocorrência'}
                            </div>
                          </div>
                        </button>
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[9px] font-bold shrink-0 ${
                            STATUS_BADGE[v.status] ?? 'bg-slate-800 text-slate-300 border-slate-700'
                          }`}
                        >
                          {UNIT_STATUS_LABEL[v.status] ?? v.status}
                        </span>
                      </div>

                      {/* Members */}
                      <div className="space-y-0.5">
                        {members.map(m => (
                          <div
                            key={m.badge}
                            className="flex items-center justify-between gap-2 text-[10px] text-slate-300"
                          >
                            <span>
                              <span className="font-mono text-slate-400">{m.badge}</span> · {m.name}
                            </span>
                            <span className="text-slate-500">{m.role}</span>
                          </div>
                        ))}
                      </div>

                      {/* Permissions */}
                      <div className="flex flex-wrap gap-1">
                        {permissions.map(perm => (
                          <span
                            key={perm}
                            className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-800 text-[9px] text-slate-400"
                          >
                            {perm}
                          </span>
                        ))}
                      </div>

                      {/* Expandable History */}
                      <div className="pt-1 border-t border-slate-800/80 flex items-center justify-between text-[10px]">
                        <span className="text-slate-400 inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                          Histórico: {history.length} atendimento(s)
                        </span>
                        {history.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setExpandedUnitId(expanded ? null : v.id)}
                            className="text-sky-400 hover:text-sky-300 font-semibold cursor-pointer"
                          >
                            {expanded ? 'Ocultar' : 'Ver histórico'}
                          </button>
                        )}
                      </div>

                      {expanded && history.length > 0 && (
                        <div className="space-y-1 pt-1 bg-slate-950/70 rounded p-2 border border-slate-800">
                          {history.slice(0, 6).map((h, i) => (
                            <div
                              key={`${h.callId}_${i}`}
                              className="flex items-center justify-between gap-2 text-[10px]"
                            >
                              <span className="text-slate-200 truncate">
                                <span className="font-mono text-sky-300">{h.callId}</span> ·{' '}
                                {h.title}
                              </span>
                              <span className="font-mono text-slate-500 shrink-0">
                                {h.role} · {formatClock(h.time)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
};
