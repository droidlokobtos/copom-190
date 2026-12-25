import React, { useState } from 'react';
import { Award, Home, Play, RotateCcw, ShieldAlert, Trash2, Volume2, VolumeX } from 'lucide-react';
import {
  AGENCIES,
  Game,
  formatMoney,
  formatResponseTime,
  getAverageResponseTime,
} from '../game/engine';

interface PauseModalProps {
  game: Game;
  muted: boolean;
  onResume: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
  onDeleteSave?: () => void;
  onToggleMute: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  game,
  muted,
  onResume,
  onRestart,
  onReturnTitle,
  onDeleteSave,
  onToggleMute,
}) => {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const avgResponse = getAverageResponseTime(game);
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-md bg-[#0f1726] border border-white/15 rounded-xl p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2
              className="text-2xl font-bold tracking-wide text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              OPERAÇÃO PAUSADA
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {game.city}
              {avgResponse !== null ? ` · TMR ${formatResponseTime(avgResponse)}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleMute}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#162238] border border-white/10 text-xs text-slate-200 hover:bg-[#1e2d4a] cursor-pointer"
          >
            {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            {muted ? 'Mudo' : 'Áudio ativo'}
          </button>
        </div>

        {/* Concise Operational Guide */}
        <div className="py-3.5 border-y border-white/10 space-y-2 text-xs text-slate-300">
          <div className="flex justify-between gap-2">
            <span className="text-slate-400">Fase 2 (GM, Bombeiros, SAMU)</span>
            <span className="font-mono text-slate-100">Libera em 5 ocorrências</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-400">Fase 3 (Defesa Civil · 199)</span>
            <span className="font-mono text-orange-400">Libera em 10 ocorrências</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-400">Bônus de resposta rápida</span>
            <span className="font-mono text-emerald-400">Concluir em menos de 30m</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-400">Proteção escolar / Abrigo</span>
            <span className="font-mono text-teal-400">+R$ 2.000 · Abrigo R$ 5.000</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-400">Base PM / GM / DC</span>
            <span className="font-mono text-slate-100">
              {formatMoney(AGENCIES.PM.base + AGENCIES.PM.car)} /{' '}
              {formatMoney(AGENCIES.GM.base + AGENCIES.GM.car)} /{' '}
              {formatMoney(AGENCIES.DC.base + AGENCIES.DC.car)}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-400">Base Bombeiros / SAMU</span>
            <span className="font-mono text-slate-100">
              {formatMoney(AGENCIES.BOMBEIROS.base + AGENCIES.BOMBEIROS.car)} /{' '}
              {formatMoney(AGENCIES.SAMU.base + AGENCIES.SAMU.car)}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-400">Custo fixo / Manutenção</span>
            <span className="font-mono text-slate-200">R$ 500/base · R$ 150/viat · 40 km</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-400">Apoio via rádio</span>
            <span className="font-mono text-amber-400">Autorizar (Crítica) ou Negar (60%)</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-400">Atalhos</span>
            <span className="font-mono text-slate-200">WASD · Espaço · F · Esc</span>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            Retomar Operação
          </button>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onRestart}
              className="inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg bg-[#162238] hover:bg-[#1e2d4a] border border-white/10 text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reiniciar Turno
            </button>
            <button
              type="button"
              onClick={onReturnTitle}
              className="inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg bg-[#162238] hover:bg-[#1e2d4a] border border-white/10 text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
            >
              <Home className="w-3.5 h-3.5" />
              Trocar Cidade
            </button>
          </div>
          {onDeleteSave && (
            <button
              type="button"
              onClick={() => {
                if (!confirmDelete) {
                  setConfirmDelete(true);
                  return;
                }
                onDeleteSave();
              }}
              className={`w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                confirmDelete
                  ? 'bg-rose-600 hover:bg-rose-500 border-rose-400/60 text-white'
                  : 'bg-transparent hover:bg-rose-500/10 border-rose-500/25 text-rose-400'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              {confirmDelete ? 'Confirmar: apagar partida salva' : 'Apagar partida'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

interface EndModalProps {
  mode: 'VICTORY' | 'GAME_OVER';
  game: Game;
  fastResolvedCount: number;
  cityControl: number;
  onContinueEndless?: () => void;
  onPlayAgain: () => void;
  onReturnTitle: () => void;
}

export const EndModal: React.FC<EndModalProps> = ({
  mode,
  game,
  fastResolvedCount,
  cityControl,
  onContinueEndless,
  onPlayAgain,
  onReturnTitle,
}) => {
  const isVictory = mode === 'VICTORY';
  const fastRate =
    game.resolved > 0 ? Math.round((fastResolvedCount / game.resolved) * 100) : 0;
  const avgResponse = getAverageResponseTime(game);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-md bg-[#0f1726] border border-white/15 rounded-xl p-6 shadow-2xl">
        <div className="flex items-center gap-3 mb-3">
          {isVictory ? (
            <Award className="w-7 h-7 text-emerald-400 shrink-0" />
          ) : (
            <ShieldAlert className="w-7 h-7 text-red-400 shrink-0" />
          )}
          <div>
            <h2
              className="text-2xl font-bold tracking-wide text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {isVictory ? 'TURNO CONCLUÍDO' : 'COLAPSO OPERACIONAL'}
            </h2>
            <p className="text-xs text-slate-400">
              {isVictory
                ? `A central de ${game.city} atingiu a meta operacional do turno.`
                : `O tempo de resposta excedeu o limite crítico em ${game.city}.`}
            </p>
          </div>
        </div>

        <div className="my-5 py-4 border-y border-white/10 grid grid-cols-2 gap-4 font-mono tabular-nums">
          <div>
            <div className="text-[11px] font-sans text-slate-400">Ocorrências resolvidas</div>
            <div className="text-xl font-semibold text-white mt-0.5">{game.resolved}</div>
          </div>
          <div>
            <div className="text-[11px] font-sans text-slate-400">Verba em caixa</div>
            <div className="text-xl font-semibold text-emerald-400 mt-0.5">
              {formatMoney(game.money)}
            </div>
          </div>
          <div>
            <div className="text-[11px] font-sans text-slate-400">Respostas no prazo</div>
            <div className="text-xl font-semibold text-blue-400 mt-0.5">{fastRate}%</div>
          </div>
          <div>
            <div className="text-[11px] font-sans text-slate-400">Tempo médio de chegada</div>
            <div className="text-xl font-semibold text-sky-300 mt-0.5">
              {avgResponse !== null ? formatResponseTime(avgResponse) : '—'}
            </div>
          </div>
          <div className="col-span-2 pt-2 border-t border-white/8 flex items-center justify-between">
            <span className="text-[11px] font-sans text-slate-400">Controle da cidade</span>
            <span className="text-sm font-semibold text-slate-100">{Math.round(cityControl)}%</span>
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          {isVictory && onContinueEndless && (
            <button
              type="button"
              onClick={onContinueEndless}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              Continuar em Modo Livre
            </button>
          )}
          <button
            type="button"
            onClick={onPlayAgain}
            className={`w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
              isVictory
                ? 'bg-[#162238] hover:bg-[#1e2d4a] border border-white/10 text-slate-100'
                : 'bg-blue-600 hover:bg-blue-500 text-white'
            }`}
          >
            <RotateCcw className="w-4 h-4" />
            Jogar Novamente
          </button>
          <button
            type="button"
            onClick={onReturnTitle}
            className="w-full inline-flex items-center justify-center gap-2 py-2 px-4 rounded-lg text-xs font-medium text-slate-400 hover:text-slate-100 transition-colors cursor-pointer"
          >
            Voltar à Seleção de Cidade
          </button>
        </div>
      </div>
    </div>
  );
};
