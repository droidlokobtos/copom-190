import React, { useEffect, useState } from 'react';
import { Crown, Headphones, Loader2, MapPin, Play, RotateCcw, Search, Users } from 'lucide-react';
import { CITY_PRESETS, CityPreset, searchBrazilianCity } from '../game/cities';
import { formatMoney } from '../game/engine';
import { PlayerRecords, SavedSession } from '../game/storage';
import { CloudGameSnapshot } from '../firebase';
import { CloudSync } from './CloudSync';

const BACKDROP_URL = '/src/assets/images/central_ops_backdrop_1798127857425.jpg';

interface TitleScreenProps {
  selectedCityId: string;
  onSelectCity: (cityId: string) => void;
  onStartNew: (cityId: string) => void;
  onStartCustomCity: (preset: CityPreset) => void;
  onLoadCloud: (snapshot: CloudGameSnapshot) => void;
  savedSession: SavedSession | null;
  onResumeSaved: () => void;
  records: PlayerRecords;
  isAdminMasterUser?: boolean;
  onOpenAdmin?: () => void;
  onOpenOnline?: () => void;
  onOpenVoiceChat?: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  selectedCityId,
  onSelectCity,
  onStartNew,
  onStartCustomCity,
  onLoadCloud,
  savedSession,
  onResumeSaved,
  records,
  isAdminMasterUser = false,
  onOpenAdmin,
  onOpenOnline,
  onOpenVoiceChat,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const [query, setQuery] = useState('Barretos, SP');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLButtonElement
      ) {
        return;
      }
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onStartNew(selectedCityId);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onStartNew, selectedCityId]);

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (searching) return;
    setSearchError('');
    setSearching(true);
    try {
      const preset = await searchBrazilianCity(query);
      onStartCustomCity(preset);
    } catch (err) {
      setSearchError(
        err instanceof Error ? err.message : 'Cidade não encontrada. Tente "Cidade, UF".'
      );
    } finally {
      setSearching(false);
    }
  };

  const activePreset: CityPreset =
    CITY_PRESETS.find(c => c.id === selectedCityId) ?? CITY_PRESETS[0];

  return (
    <div className="relative w-full h-full overflow-y-auto overflow-x-hidden bg-[#0b1b33] text-[#e8eef7]">
      {/* Illustrated Key-Art Backdrop with Zero-Broken-Image Fallback */}
      {!imgFailed ? (
        <img
          src={BACKDROP_URL}
          alt="Vista aérea noturna tática de avenidas urbanas com viaturas de emergência"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="fixed inset-0 w-full h-full object-cover object-right select-none pointer-events-none"
        />
      ) : (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(circle at 74% 48%, rgba(30, 58, 138, 0.34), rgba(11, 27, 51, 0.98) 64%)',
          }}
        />
      )}

      {/* Measured Scrim over Left Column for WCAG AA Contrast */}
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(90deg, rgba(8, 19, 38, 0.96) 0%, rgba(11, 27, 51, 0.92) 40%, rgba(11, 27, 51, 0.45) 70%, rgba(11, 27, 51, 0.18) 100%)',
        }}
      />

      {/* Main Layout */}
      <div className="relative z-10 min-h-full flex flex-col justify-between px-6 py-7 md:px-14 md:py-10 max-w-2xl">
        {/* Top Agency Identity Strip (Unboxed Typography) */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-slate-400 tracking-wide">
          <span className="text-blue-400">190 Polícia Militar</span>
          <span aria-hidden="true">·</span>
          <span className="text-teal-400">153 Guarda Municipal</span>
          <span aria-hidden="true">·</span>
          <span className="text-red-400">193 Bombeiros</span>
          <span aria-hidden="true">·</span>
          <span className="text-amber-400">192 SAMU</span>
          <span aria-hidden="true">·</span>
          <span className="text-orange-400">199 Defesa Civil</span>
        </div>

        {/* Center Hero Lockup & City Selector */}
        <div className="my-auto py-6">
          {/* Bespoke Inline SVG Title Lockup */}
          <div className="mb-6">
            <svg
              viewBox="0 0 420 96"
              className="w-full max-w-[390px] h-auto"
              role="img"
              aria-label="Central 190"
            >
              <g>
                {/* Tactical Hex Emblem */}
                <polygon
                  points="36,10 64,26 64,58 36,74 8,58 8,26"
                  fill="#0f1829"
                  stroke="#3b82f6"
                  strokeWidth="2.5"
                />
                <polygon
                  points="36,19 55,30 55,54 36,65 17,54 17,30"
                  fill="none"
                  stroke="rgba(148,163,184,0.35)"
                  strokeWidth="1.2"
                />
                <path
                  d="M36 27 L36 57 M23 42 L49 42"
                  stroke="#ef4444"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                <circle cx="36" cy="42" r="5" fill="#f59e0b" />

                {/* Wordmark */}
                <text
                  x="82"
                  y="52"
                  fill="#f8fafc"
                  fontFamily="Barlow Condensed, sans-serif"
                  fontWeight="700"
                  fontSize="52"
                  letterSpacing="2"
                >
                  CENTRAL
                </text>
                <text
                  x="270"
                  y="52"
                  fill="#3b82f6"
                  fontFamily="Barlow Condensed, sans-serif"
                  fontWeight="700"
                  fontSize="52"
                  letterSpacing="1"
                >
                  190
                </text>
                <text
                  x="84"
                  y="76"
                  fill="#94a3b8"
                  fontFamily="IBM Plex Sans, sans-serif"
                  fontWeight="500"
                  fontSize="13.5"
                  letterSpacing="0.4"
                >
                  Centro de Operações e Despacho de Emergências
                </text>
              </g>
            </svg>
          </div>

          <p className="text-sm text-slate-300 leading-relaxed max-w-md mb-1.5">
            Construa bases estratégicas, coordene viaturas pelas vias da cidade, proteja escolas e
            gerencie a rede de hospitais e UPAs ao liberar Guarda Municipal, Bombeiros, SAMU e
            Defesa Civil.
          </p>
          <p className="text-[11px] text-slate-400 mb-5">
            Simulador independente, sem vínculo com órgãos oficiais.
          </p>

          {/* Search Any Brazilian City */}
          <form onSubmit={handleSearchSubmit} className="mb-5">
            <label
              htmlFor="city-search-input"
              className="block text-xs font-medium text-slate-400 mb-1.5"
            >
              Jogar em qualquer cidade do Brasil
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="city-search-input"
                  aria-label="Cidade"
                  type="text"
                  value={query}
                  onChange={e => {
                    setQuery(e.target.value);
                    if (searchError) setSearchError('');
                  }}
                  placeholder="Ex: Barretos, SP"
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-[#0f1724] border border-white/15 focus:border-blue-500 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500"
                />
              </div>
              <button
                type="submit"
                disabled={searching}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#162339] hover:bg-[#1e304e] disabled:opacity-60 border border-blue-500/40 text-blue-200 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {searching ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Buscando...
                  </>
                ) : (
                  'Abrir Cidade'
                )}
              </button>
            </div>
            {searchError && (
              <p
                role="alert"
                title="Clique para fechar"
                onClick={() => setSearchError('')}
                className="text-xs text-amber-400 hover:text-amber-300 mt-1.5 cursor-pointer"
              >
                {searchError}
              </p>
            )}
          </form>

          {/* City Selector Grid */}
          <div className="mb-6">
            <div className="text-xs font-medium text-slate-400 mb-2">
              Ou selecione um polo rápido
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {CITY_PRESETS.map(city => {
                const selected = city.id === selectedCityId;
                return (
                  <button
                    key={city.id}
                    type="button"
                    onClick={() => onSelectCity(city.id)}
                    className={`text-left px-3.5 py-2.5 rounded-lg border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#162236] border-blue-500 text-slate-50'
                        : 'bg-[#0f1724]/90 border-white/10 text-slate-300 hover:border-white/25 hover:bg-[#131e30]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-sm whitespace-nowrap">
                        {city.name}, {city.state}
                      </span>
                      <MapPin
                        className={`w-3.5 h-3.5 shrink-0 ${
                          selected ? 'text-blue-400' : 'text-slate-500'
                        }`}
                      />
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5 truncate">{city.region}</div>
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-slate-400 mt-2.5">{activePreset.description}</p>
          </div>

          {/* Primary & Optional Resume Actions */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onStartNew(selectedCityId)}
              className="inline-flex items-center gap-2.5 px-6 py-3 rounded-lg bg-blue-600 hover:bg-blue-500 active:bg-blue-700 text-white font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Play className="w-4 h-4 fill-current" />
              Iniciar Operação
            </button>

            {onOpenOnline && (
              <button
                type="button"
                onClick={onOpenOnline}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-lg bg-teal-600/20 hover:bg-teal-600/35 border border-teal-400/50 text-teal-200 font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Users className="w-4 h-4" />
                Modo Online
              </button>
            )}

            {onOpenVoiceChat && (
              <button
                type="button"
                onClick={onOpenVoiceChat}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/35 border border-indigo-400/50 text-indigo-200 font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Headphones className="w-4 h-4" />
                Rádio / COPOM
              </button>
            )}

            {savedSession && (
              <button
                type="button"
                onClick={onResumeSaved}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-lg bg-[#152033] hover:bg-[#1b2942] border border-white/15 text-slate-200 font-medium text-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-4 h-4 text-slate-400" />
                Continuar ({savedSession.game.city} · {savedSession.game.resolved} resolvidas)
              </button>
            )}

            {isAdminMasterUser && onOpenAdmin && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/50 text-amber-300 font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Crown className="w-4 h-4" />
                Painel Admin Master
              </button>
            )}
          </div>

          {/* Quiet Records Line (if player has history) */}
          {records.bestResolved > 0 && (
            <div className="mt-5 flex items-center gap-2 text-xs text-slate-400 font-mono tabular-nums">
              <span>Recorde: {records.bestResolved} ocorrências</span>
              <span aria-hidden="true">·</span>
              <span>Melhor caixa: {formatMoney(records.bestMoney)}</span>
              {records.shiftsCompleted > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Turnos concluídos: {records.shiftsCompleted}</span>
                </>
              )}
            </div>
          )}

          {/* Google Cloud Save Sync */}
          <CloudSync variant="title" currentSnapshot={null} onLoadCloud={onLoadCloud} />
        </div>

        {/* Flat Single-Line Control Hint */}
        <div className="text-xs text-slate-400/90 font-mono tracking-tight">
          Clique Mapa Construir · Clique Ocorrência Despachar · WASD Mover · Scroll Zoom · Espaço Pausar
        </div>
      </div>
    </div>
  );
};
