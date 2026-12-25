import React, { useMemo, useState } from 'react';
import { BarChart3, CheckCircle2, Lock, TrendingUp, X } from 'lucide-react';
import {
  AGENCIES,
  Agency,
  Call,
  FAST_RESPONSE_WINDOW,
  Game,
  formatMoney,
  unlocked,
} from '../game/engine';

interface TutorialProps {
  game: Game;
  buildMode: Agency | null;
  onStartBuildPM: () => void;
  onBoostSpeed: () => void;
}

export const Tutorial: React.FC<TutorialProps> = ({
  game,
  buildMode,
  onStartBuildPM,
  onBoostSpeed,
}) => {
  const steps: [boolean, string][] = [
    [game.bases.length > 0, 'Escolha uma base em "Construir base" e clique no mapa.'],
    [game.calls.length > 0, 'Aguarde a primeira chamada. Use 4x para acelerar.'],
    [
      game.vehicles.some(v => v.call) || game.resolved > 0,
      'Selecione a ocorrência e despache uma viatura.',
    ],
    [game.resolved >= 1, 'Acompanhe a rota até concluir o atendimento.'],
    [game.resolved >= 5, 'Conclua 5 ocorrências para liberar GM, Bombeiros e SAMU.'],
    [game.resolved >= 10, 'Conclua 10 ocorrências para liberar a Defesa Civil.'],
  ];

  const index = steps.findIndex(([done]) => !done);
  if (index < 0) return null;

  const pct = (index / steps.length) * 100;

  return (
    <div className="px-3.5 py-2.5 bg-[#121e33] border-b border-white/10 shrink-0">
      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums mb-1">
        <span className="font-semibold text-blue-300">
          Passo {index + 1} de {steps.length}
        </span>
        <span className="text-slate-400">
          {index === 4
            ? `${game.resolved}/5`
            : index === 5
              ? `${game.resolved}/10`
              : `${Math.round(pct)}%`}
        </span>
      </div>

      <p className="text-xs text-slate-200 leading-relaxed">{steps[index][1]}</p>

      <div className="mt-2 h-1 w-full bg-slate-800 rounded-full overflow-hidden">
        <div
          className="h-full bg-blue-500 transition-transform duration-200 origin-left"
          style={{ transform: `scaleX(${Math.max(0.08, (index + 1) / steps.length)})` }}
        />
      </div>

      {index === 0 && (
        <button
          type="button"
          onClick={onStartBuildPM}
          className={`mt-2.5 w-full py-1.5 px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
            buildMode === 'PM'
              ? 'bg-amber-500 text-slate-950'
              : 'bg-blue-600 hover:bg-blue-500 text-white'
          }`}
        >
          {buildMode === 'PM'
            ? 'Clique no mapa para posicionar (Esc cancela)'
            : `Construir Base PM · ${formatMoney(AGENCIES.PM.base + AGENCIES.PM.car)}`}
        </button>
      )}

      {index === 1 && (
        <button
          type="button"
          onClick={onBoostSpeed}
          className="mt-2 w-full py-1 px-2.5 rounded bg-[#1b2c4a] hover:bg-[#23385d] text-[11px] font-semibold text-blue-200 transition-colors cursor-pointer"
        >
          Acelerar para 4×
        </button>
      )}
    </div>
  );
};

const AGENCY_ORDER: Agency[] = ['PM', 'GM', 'PC', 'AGUIA', 'BOMBEIROS', 'SAMU', 'DC'];
const PRIORITY_ORDER: Call['priority'][] = ['Crítica', 'Alta', 'Média'];

interface AgencyMetric {
  agency: Agency;
  unlocked: boolean;
  total: number;
  resolved: number;
  lost: number;
  pending: number;
  closed: number;
  successRate: number | null;
  avgMin: number | null;
  fleetTotal: number;
  fleetBusy: number;
}

function successRateColor(rate: number | null): string {
  if (rate === null) return '#64748b';
  if (rate >= 80) return '#10b981';
  if (rate >= 50) return '#f59e0b';
  return '#ef4444';
}

function successRateTextClass(rate: number | null): string {
  if (rate === null) return 'text-slate-500';
  if (rate >= 80) return 'text-emerald-400';
  if (rate >= 50) return 'text-amber-400';
  return 'text-red-400';
}

interface StatsContentProps {
  game: Game;
}

export const StatsContent: React.FC<StatsContentProps> = ({ game }) => {
  const [chartMode, setChartMode] = useState<'volume' | 'rate'>('volume');
  const [selectedAgency, setSelectedAgency] = useState<Agency | null>(null);

  const unlockedList = unlocked(game);

  const metrics = useMemo(() => {
    const done = game.calls.filter(c => c.done && !c.lost);
    const lost = game.calls.filter(c => c.lost);
    const pending = game.calls.filter(c => !c.done);
    const closedCount = done.length + lost.length;
    const overallSuccessRate =
      closedCount > 0 ? Math.round((done.length / closedCount) * 100) : null;

    const arrived = game.calls.filter(c => c.arrivedAt !== undefined);
    const averageMin = arrived.length
      ? Math.round(
          arrived.reduce((t, c) => t + (c.arrivedAt! - c.openedAt), 0) / arrived.length / 60
        )
      : null;

    const fastResolved = done.filter(
      c => c.arrivedAt !== undefined && c.arrivedAt - c.openedAt <= FAST_RESPONSE_WINDOW
    ).length;
    const fastRate = done.length > 0 ? Math.round((fastResolved / done.length) * 100) : null;

    const busy = game.vehicles.filter(v => v.status !== 'disponivel').length;
    const openCritical = pending.filter(c => c.priority === 'Crítica').length;

    const agencies: AgencyMetric[] = AGENCY_ORDER.map(agency => {
      const involved = game.calls.filter(c => c.needs.includes(agency));
      const aResolved = involved.filter(c => c.done && !c.lost).length;
      const aLost = involved.filter(c => c.lost).length;
      const aPending = involved.filter(c => !c.done).length;
      const aClosed = aResolved + aLost;
      const aRate = aClosed > 0 ? Math.round((aResolved / aClosed) * 100) : null;
      const aArrived = involved.filter(c => c.arrivedAt !== undefined);
      const aAvgMin =
        aArrived.length > 0
          ? Math.round(
              aArrived.reduce((s, c) => s + (c.arrivedAt! - c.openedAt), 0) / aArrived.length / 60
            )
          : null;
      const fleet = game.vehicles.filter(v => v.agency === agency);
      const fleetBusy = fleet.filter(v => v.status !== 'disponivel').length;

      return {
        agency,
        unlocked: unlockedList.includes(agency),
        total: involved.length,
        resolved: aResolved,
        lost: aLost,
        pending: aPending,
        closed: aClosed,
        successRate: aRate,
        avgMin: aAvgMin,
        fleetTotal: fleet.length,
        fleetBusy,
      };
    });

    const priorities = PRIORITY_ORDER.map(priority => {
      const pCalls = game.calls.filter(c => c.priority === priority);
      const pResolved = pCalls.filter(c => c.done && !c.lost).length;
      const pLost = pCalls.filter(c => c.lost).length;
      const pClosed = pResolved + pLost;
      const pRate = pClosed > 0 ? Math.round((pResolved / pClosed) * 100) : null;
      return {
        priority,
        total: pCalls.length,
        resolved: pResolved,
        lost: pLost,
        closed: pClosed,
        successRate: pRate,
      };
    });

    return {
      totalCalls: game.calls.length,
      doneCount: done.length,
      lostCount: lost.length,
      pendingCount: pending.length,
      closedCount,
      overallSuccessRate,
      averageMin,
      fastResolved,
      fastRate,
      busy,
      openCritical,
      agencies,
      priorities,
    };
  }, [game, unlockedList]);

  // SVG Donut ring geometry
  const ringRadius = 29;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const resolvedArc =
    metrics.closedCount > 0
      ? (metrics.doneCount / metrics.closedCount) * ringCircumference
      : 0;
  const lostArc =
    metrics.closedCount > 0
      ? (metrics.lostCount / metrics.closedCount) * ringCircumference
      : 0;

  // SVG Agency Chart geometry
  const chartW = 280;
  const chartH = 128;
  const padLeft = 26;
  const padRight = 8;
  const padTop = 18;
  const padBottom = 22;
  const plotW = chartW - padLeft - padRight;
  const plotH = chartH - padTop - padBottom;

  const maxAgencyVolume = Math.max(
    4,
    ...metrics.agencies.map(a => a.total)
  );
  const yMax = chartMode === 'volume' ? Math.ceil(maxAgencyVolume / 2) * 2 : 100;
  const yTicks = chartMode === 'volume' ? [0, yMax / 2, yMax] : [0, 50, 100];

  const colWidth = plotW / AGENCY_ORDER.length;
  const barWidth = Math.min(28, colWidth * 0.54);

  const activeMetric = selectedAgency
    ? metrics.agencies.find(a => a.agency === selectedAgency) ?? null
    : null;

  return (
    <div className="divide-y divide-white/10">
      {/* Section 1: Overall Success Gauge + Core KPIs */}
      <div className="p-3.5 space-y-3">
        <div className="flex items-center gap-3.5">
          {/* Circular Success Rate Gauge */}
          <div className="relative w-[76px] h-[76px] shrink-0">
            <svg viewBox="0 0 76 76" className="w-full h-full -rotate-90" aria-label="Taxa de sucesso global">
              <circle
                cx="38"
                cy="38"
                r={ringRadius}
                fill="none"
                stroke="#182438"
                strokeWidth="7"
              />
              {metrics.closedCount > 0 && (
                <>
                  <circle
                    cx="38"
                    cy="38"
                    r={ringRadius}
                    fill="none"
                    stroke="#10b981"
                    strokeWidth="7"
                    strokeDasharray={`${resolvedArc} ${ringCircumference}`}
                    strokeDashoffset={0}
                    strokeLinecap={metrics.lostCount === 0 ? 'round' : 'butt'}
                  />
                  {metrics.lostCount > 0 && (
                    <circle
                      cx="38"
                      cy="38"
                      r={ringRadius}
                      fill="none"
                      stroke="#f59e0b"
                      strokeWidth="7"
                      strokeDasharray={`${lostArc} ${ringCircumference}`}
                      strokeDashoffset={-resolvedArc}
                    />
                  )}
                </>
              )}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span
                className={`font-mono text-sm font-bold tabular-nums leading-none ${successRateTextClass(
                  metrics.overallSuccessRate
                )}`}
              >
                {metrics.overallSuccessRate !== null ? `${metrics.overallSuccessRate}%` : '—'}
              </span>
              <span className="text-[9px] uppercase tracking-wider text-slate-400 mt-0.5">
                Sucesso
              </span>
            </div>
          </div>

          {/* Outcome Summary Grid */}
          <div className="flex-1 min-w-0 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs font-mono tabular-nums">
            <div>
              <div className="font-sans text-[10px] text-slate-400">Recebidas</div>
              <div className="text-slate-100 font-semibold">{metrics.totalCalls}</div>
            </div>
            <div>
              <div className="font-sans text-[10px] text-slate-400">Concluídas</div>
              <div className="text-emerald-400 font-semibold">{metrics.doneCount}</div>
            </div>
            <div>
              <div className="font-sans text-[10px] text-slate-400">Transferidas</div>
              <div
                className={
                  metrics.lostCount > 0 ? 'text-amber-400 font-semibold' : 'text-slate-300'
                }
              >
                {metrics.lostCount}
              </div>
            </div>
            <div>
              <div className="font-sans text-[10px] text-slate-400">Em aberto</div>
              <div className="text-slate-200 font-semibold">
                {metrics.pendingCount}
                {metrics.openCritical > 0 && (
                  <span className="text-red-400 text-[10px] ml-1">
                    ({metrics.openCritical} crít.)
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Secondary Operational Metrics */}
        <div className="grid grid-cols-3 gap-1.5 pt-2 border-t border-white/8 text-center font-mono tabular-nums">
          <div className="rounded bg-[#090f19] border border-white/8 px-2 py-1.5">
            <div className="font-sans text-[10px] text-slate-400">TMR médio</div>
            <div className="text-xs font-semibold text-sky-300 mt-0.5">
              {metrics.averageMin === null ? '—' : `${metrics.averageMin} min`}
            </div>
          </div>
          <div className="rounded bg-[#090f19] border border-white/8 px-2 py-1.5">
            <div className="font-sans text-[10px] text-slate-400">Resp. rápida</div>
            <div className="text-xs font-semibold text-emerald-300 mt-0.5">
              {metrics.fastRate === null ? '—' : `${metrics.fastRate}%`}
            </div>
          </div>
          <div className="rounded bg-[#090f19] border border-white/8 px-2 py-1.5">
            <div className="font-sans text-[10px] text-slate-400">Frota ativa</div>
            <div className="text-xs font-semibold text-slate-200 mt-0.5">
              {metrics.busy}/{game.vehicles.length}
            </div>
          </div>
        </div>
      </div>

      {/* Section 2: Detailed Chart of Calls Handled & Success Rate by Agency */}
      <div className="p-3.5 bg-[#090f19]/60 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-200">
            <TrendingUp className="w-3.5 h-3.5 text-blue-400 shrink-0" />
            <span>Desempenho por Agência</span>
          </div>
          <div className="inline-flex rounded bg-[#0d1522] border border-white/10 p-0.5 text-[10px] font-semibold">
            <button
              type="button"
              onClick={() => setChartMode('volume')}
              className={`px-2 py-0.5 rounded transition-colors cursor-pointer ${
                chartMode === 'volume'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Chamadas
            </button>
            <button
              type="button"
              onClick={() => setChartMode('rate')}
              className={`px-2 py-0.5 rounded transition-colors cursor-pointer ${
                chartMode === 'rate'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Sucesso %
            </button>
          </div>
        </div>

        {/* SVG Comparative Bar Chart */}
        <div className="rounded-md bg-[#080e18] border border-white/8 p-2">
          <svg
            viewBox={`0 0 ${chartW} ${chartH}`}
            className="w-full h-auto block select-none"
            role="img"
            aria-label={
              chartMode === 'volume'
                ? 'Gráfico de chamadas por agência'
                : 'Gráfico de taxa de sucesso por agência'
            }
          >
            {/* Horizontal reference gridlines & Y-axis labels */}
            {yTicks.map(tick => {
              const y = padTop + plotH - (tick / yMax) * plotH;
              return (
                <g key={tick}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={chartW - padRight}
                    y2={y}
                    stroke="rgba(148, 163, 184, 0.14)"
                    strokeDasharray={tick === 0 ? undefined : '2 3'}
                    strokeWidth="1"
                  />
                  <text
                    x={padLeft - 4}
                    y={y + 3}
                    textAnchor="end"
                    fill="#64748b"
                    fontSize="8.5"
                    fontFamily="ui-monospace, SFMono-Regular, monospace"
                  >
                    {chartMode === 'rate' ? `${tick}%` : tick}
                  </text>
                </g>
              );
            })}

            {/* Overall average reference line in Success % mode */}
            {chartMode === 'rate' && metrics.overallSuccessRate !== null && (
              <line
                x1={padLeft}
                y1={padTop + plotH - (metrics.overallSuccessRate / 100) * plotH}
                x2={chartW - padRight}
                y2={padTop + plotH - (metrics.overallSuccessRate / 100) * plotH}
                stroke="#38bdf8"
                strokeOpacity="0.65"
                strokeDasharray="4 3"
                strokeWidth="1"
              />
            )}

            {/* Agency Columns */}
            {metrics.agencies.map((item, i) => {
              const cx = padLeft + colWidth * i + colWidth / 2;
              const bx = cx - barWidth / 2;
              const isSelected = selectedAgency === item.agency;
              const meta = AGENCIES[item.agency];

              if (chartMode === 'volume') {
                const hResolved = (item.resolved / yMax) * plotH;
                const hLost = (item.lost / yMax) * plotH;
                const hPending = (item.pending / yMax) * plotH;
                const yResolved = padTop + plotH - hResolved;
                const yLost = yResolved - hLost;
                const yPending = yLost - hPending;
                const topY = Math.min(yResolved, yLost, yPending);

                return (
                  <g
                    key={item.agency}
                    className="cursor-pointer"
                    onMouseEnter={() => setSelectedAgency(item.agency)}
                    onMouseLeave={() => setSelectedAgency(null)}
                    onClick={() =>
                      setSelectedAgency(prev => (prev === item.agency ? null : item.agency))
                    }
                  >
                    {/* Hover column backdrop */}
                    <rect
                      x={padLeft + colWidth * i + 2}
                      y={padTop - 2}
                      width={colWidth - 4}
                      height={plotH + 4}
                      rx="3"
                      fill={isSelected ? 'rgba(59, 130, 246, 0.14)' : 'transparent'}
                    />

                    {/* Subtle track for 0-call agencies */}
                    <rect
                      x={bx}
                      y={padTop}
                      width={barWidth}
                      height={plotH}
                      rx="2"
                      fill="rgba(255,255,255,0.03)"
                    />

                    {/* Resolved segment (agency brand color) */}
                    {item.resolved > 0 && (
                      <rect
                        x={bx}
                        y={yResolved}
                        width={barWidth}
                        height={Math.max(2, hResolved)}
                        rx="2"
                        fill={meta.color}
                      />
                    )}

                    {/* Lost / Transferred segment (amber) */}
                    {item.lost > 0 && (
                      <rect
                        x={bx}
                        y={yLost}
                        width={barWidth}
                        height={Math.max(2, hLost)}
                        fill="#f59e0b"
                      />
                    )}

                    {/* Pending segment (slate) */}
                    {item.pending > 0 && (
                      <rect
                        x={bx}
                        y={yPending}
                        width={barWidth}
                        height={Math.max(2, hPending)}
                        rx="1.5"
                        fill="#475569"
                      />
                    )}

                    {/* Value label above bar */}
                    <text
                      x={cx}
                      y={item.total > 0 ? Math.max(10, topY - 4) : padTop + plotH - 4}
                      textAnchor="middle"
                      fill={item.total > 0 ? '#e2e8f0' : '#475569'}
                      fontSize="9"
                      fontWeight="700"
                      fontFamily="ui-monospace, SFMono-Regular, monospace"
                    >
                      {item.total}
                    </text>

                    {/* Agency short label on X-axis */}
                    <text
                      x={cx}
                      y={chartH - 6}
                      textAnchor="middle"
                      fill={isSelected ? '#ffffff' : item.unlocked ? '#cbd5e1' : '#475569'}
                      fontSize="9"
                      fontWeight={isSelected ? '700' : '600'}
                      fontFamily="ui-monospace, SFMono-Regular, monospace"
                    >
                      {meta.short}
                    </text>
                  </g>
                );
              }

              // Success Rate (%) Mode
              const rate = item.successRate ?? 0;
              const barH = item.successRate !== null ? Math.max(3, (rate / 100) * plotH) : 0;
              const barY = padTop + plotH - barH;
              const fill = successRateColor(item.successRate);

              return (
                <g
                  key={item.agency}
                  className="cursor-pointer"
                  onMouseEnter={() => setSelectedAgency(item.agency)}
                  onMouseLeave={() => setSelectedAgency(null)}
                  onClick={() =>
                    setSelectedAgency(prev => (prev === item.agency ? null : item.agency))
                  }
                >
                  <rect
                    x={padLeft + colWidth * i + 2}
                    y={padTop - 2}
                    width={colWidth - 4}
                    height={plotH + 4}
                    rx="3"
                    fill={isSelected ? 'rgba(59, 130, 246, 0.14)' : 'transparent'}
                  />

                  <rect
                    x={bx}
                    y={padTop}
                    width={barWidth}
                    height={plotH}
                    rx="2"
                    fill="rgba(255,255,255,0.03)"
                  />

                  {item.successRate !== null && (
                    <rect
                      x={bx}
                      y={barY}
                      width={barWidth}
                      height={barH}
                      rx="2"
                      fill={fill}
                    />
                  )}

                  <text
                    x={cx}
                    y={item.successRate !== null ? Math.max(10, barY - 4) : padTop + plotH - 4}
                    textAnchor="middle"
                    fill={item.successRate !== null ? '#e2e8f0' : '#475569'}
                    fontSize="8.5"
                    fontWeight="700"
                    fontFamily="ui-monospace, SFMono-Regular, monospace"
                  >
                    {item.successRate !== null ? `${item.successRate}%` : '—'}
                  </text>

                  <text
                    x={cx}
                    y={chartH - 6}
                    textAnchor="middle"
                    fill={isSelected ? '#ffffff' : item.unlocked ? '#cbd5e1' : '#475569'}
                    fontSize="9"
                    fontWeight={isSelected ? '700' : '600'}
                    fontFamily="ui-monospace, SFMono-Regular, monospace"
                  >
                    {meta.short}
                  </text>
                </g>
              );
            })}
          </svg>

          {/* Compact Legend or Hover Detail */}
          <div className="mt-1.5 pt-1.5 border-t border-white/8 text-[10px]">
            {activeMetric ? (
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-slate-200 font-mono tabular-nums">
                <span className="font-sans font-semibold inline-flex items-center gap-1.5">
                  <span
                    className="w-2 h-2 rounded-xs shrink-0"
                    style={{ backgroundColor: AGENCIES[activeMetric.agency].color }}
                  />
                  {AGENCIES[activeMetric.agency].name}
                </span>
                <span>
                  {activeMetric.resolved} atend. · {activeMetric.lost} transf. ·{' '}
                  <strong className={successRateTextClass(activeMetric.successRate)}>
                    {activeMetric.successRate !== null ? `${activeMetric.successRate}%` : '—'}
                  </strong>
                </span>
              </div>
            ) : chartMode === 'volume' ? (
              <div className="flex items-center justify-between text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-xs bg-blue-500" />
                  Atendidas
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-xs bg-amber-500" />
                  Transferidas
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-xs bg-slate-500" />
                  Em aberto
                </span>
              </div>
            ) : (
              <div className="flex items-center justify-between text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-xs bg-emerald-500" />
                  ≥80%
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-xs bg-amber-500" />
                  50–79%
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-xs bg-red-500" />
                  &lt;50%
                </span>
                <span className="inline-flex items-center gap-1 text-sky-400">
                  -- Média
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Detailed Per-Agency Breakdown List */}
        <div className="space-y-2 pt-0.5">
          {metrics.agencies.map(item => {
            const meta = AGENCIES[item.agency];
            const isHighlighted = selectedAgency === item.agency;
            const resolvedPct = item.total > 0 ? (item.resolved / item.total) * 100 : 0;
            const lostPct = item.total > 0 ? (item.lost / item.total) * 100 : 0;
            const pendingPct = item.total > 0 ? (item.pending / item.total) * 100 : 0;

            return (
              <div
                key={item.agency}
                onMouseEnter={() => setSelectedAgency(item.agency)}
                onMouseLeave={() => setSelectedAgency(null)}
                className={`rounded-md px-2.5 py-2 border transition-colors ${
                  isHighlighted
                    ? 'bg-[#132036] border-blue-400/40'
                    : 'bg-[#0c1423] border-white/8'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-medium text-slate-200 truncate">
                    <span
                      className="w-2 h-2 rounded-xs shrink-0"
                      style={{ backgroundColor: meta.color }}
                    />
                    <span className="truncate">{meta.name}</span>
                    {!item.unlocked && item.total === 0 && (
                      <Lock className="w-3 h-3 text-slate-600 shrink-0" />
                    )}
                  </span>
                  <div className="flex items-center gap-2 font-mono tabular-nums shrink-0">
                    <span className="text-[11px] text-slate-400">
                      {item.resolved}/{item.closed}
                    </span>
                    <span
                      className={`text-xs font-bold min-w-[34px] text-right ${successRateTextClass(
                        item.successRate
                      )}`}
                    >
                      {item.successRate !== null ? `${item.successRate}%` : '—'}
                    </span>
                  </div>
                </div>

                {/* Stacked Proportional Bar */}
                <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-800/90 overflow-hidden flex">
                  {resolvedPct > 0 && (
                    <div
                      style={{ width: `${resolvedPct}%`, backgroundColor: meta.color }}
                      className="h-full transition-all duration-200"
                    />
                  )}
                  {lostPct > 0 && (
                    <div
                      style={{ width: `${lostPct}%` }}
                      className="h-full bg-amber-500 transition-all duration-200"
                    />
                  )}
                  {pendingPct > 0 && (
                    <div
                      style={{ width: `${pendingPct}%` }}
                      className="h-full bg-slate-500 transition-all duration-200"
                    />
                  )}
                </div>

                <div className="mt-1 flex items-center justify-between text-[10px] font-mono text-slate-400 tabular-nums">
                  <span>
                    Atend.: {item.resolved} · Transf.: {item.lost}
                    {item.pending > 0 ? ` · Ab.: ${item.pending}` : ''}
                  </span>
                  <span>
                    {item.avgMin !== null
                      ? `TMR ${item.avgMin}m`
                      : item.fleetTotal > 0
                        ? `Frota ${item.fleetBusy}/${item.fleetTotal}`
                        : item.unlocked
                          ? 'Sem base'
                          : 'Bloqueada'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Section 3: Success Rate by Priority */}
      <div className="p-3.5 space-y-2">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
          <span>Taxa de Sucesso por Prioridade</span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {metrics.priorities.map(p => {
            const labelColor =
              p.priority === 'Crítica'
                ? 'text-red-400'
                : p.priority === 'Alta'
                  ? 'text-amber-400'
                  : 'text-sky-400';
            const barColor =
              p.priority === 'Crítica'
                ? '#ef4444'
                : p.priority === 'Alta'
                  ? '#f59e0b'
                  : '#38bdf8';

            return (
              <div
                key={p.priority}
                className="rounded bg-[#090f19] border border-white/8 p-2 font-mono tabular-nums"
              >
                <div className={`font-sans text-[10px] font-semibold ${labelColor}`}>
                  {p.priority}
                </div>
                <div
                  className={`text-sm font-bold mt-0.5 ${successRateTextClass(p.successRate)}`}
                >
                  {p.successRate !== null ? `${p.successRate}%` : '—'}
                </div>
                <div className="mt-1 h-1 w-full bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full transition-all duration-200"
                    style={{
                      width: `${p.successRate ?? 0}%`,
                      backgroundColor: barColor,
                    }}
                  />
                </div>
                <div className="text-[10px] text-slate-400 mt-1">
                  {p.resolved}/{p.closed}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

interface StatsPopoverProps {
  game: Game;
  onClose: () => void;
}

export const StatsPopover: React.FC<StatsPopoverProps> = ({ game, onClose }) => {
  return (
    <div className="pointer-events-auto fixed top-14 right-4 z-30 w-[368px] max-w-[94vw] max-h-[82vh] flex flex-col bg-[#0d1522] border border-white/15 rounded-lg shadow-2xl overflow-hidden">
      <div className="px-3.5 py-2.5 flex items-center justify-between border-b border-white/10 shrink-0">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-100">
          <BarChart3 className="w-3.5 h-3.5 text-blue-400" />
          Estatísticas da Operação
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar estatísticas"
          className="p-1 text-slate-400 hover:text-white cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto ops-scroll">
        <StatsContent game={game} />
      </div>
    </div>
  );
};
