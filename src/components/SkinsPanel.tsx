import React, { useState } from 'react';
import { Crown, Lock, Trash2, Upload } from 'lucide-react';
import { AGENCIES, Agency, VEHICLE_SKINS, Vehicle } from '../game/engine';
import { StateSkinRecord } from '../game/adminConfig';
import {
  ALLOWED_SKIN_TYPES,
  MAX_SKIN_BYTES,
  MAX_SKIN_DIMENSION,
  Skin,
  saveSkins,
} from '../game/skins';
import {
  SKIN_CATEGORY_LABELS,
  SKIN_ORGANIZATION_LABELS,
  VEHICLE_TYPES,
  VehicleSkin,
  agencyToSkinOrganization,
  filterVehicleSkins,
  getDefaultVehicleType,
  getVehicleSkinToken,
} from '../game/vehicleSkins';

interface SkinsPanelProps {
  library: Skin[];
  vehicleSkins?: VehicleSkin[];
  onSetLibrary: (skins: Skin[]) => void;
  vehicles: Vehicle[];
  onAssign: (vehicleId: string, skinId?: string) => void;
  onSetVehicleType?: (vehicleId: string, vehicleType: string) => void;
  canEdit: boolean;
  canRemove: boolean;
  isAdmin: boolean;
  cityState: string;
  mandatoryStateSkin: StateSkinRecord | null;
  mandatoryNotice: string | null;
  onOpenAdmin?: () => void;
  onOpenAdminVehicleSkins?: () => void;
}

export const SkinsPanel: React.FC<SkinsPanelProps> = ({
  library,
  vehicleSkins = [],
  onSetLibrary,
  vehicles,
  onAssign,
  onSetVehicleType,
  canEdit,
  canRemove,
  isAdmin,
  cityState,
  mandatoryStateSkin,
  mandatoryNotice,
  onOpenAdmin,
  onOpenAdminVehicleSkins,
}) => {
  const [agency, setAgency] = useState<Agency>('PM');
  const [message, setMessage] = useState('');

  const store = (list: Skin[]) => {
    if (saveSkins(list)) {
      onSetLibrary(list);
      setMessage('');
    } else {
      setMessage('Sem espaço no navegador. Remova uma skin.');
    }
  };

  const handleUpload = (file?: File) => {
    if (!canEdit) {
      setMessage('Alteração de skins permitida apenas ao Admin Master.');
      return;
    }
    if (!file) return;
    if (!ALLOWED_SKIN_TYPES.includes(file.type)) {
      setMessage('Use GIF, PNG ou WebP.');
      return;
    }
    if (file.size > MAX_SKIN_BYTES) {
      setMessage('Máximo de 300 KB por imagem.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const data = String(reader.result);
      const img = new Image();
      img.onload = () => {
        if (img.width > MAX_SKIN_DIMENSION || img.height > MAX_SKIN_DIMENSION) {
          setMessage('Máximo de 512 x 512 pixels.');
          return;
        }
        store([...library, { id: `S${Date.now()}`, name: file.name, agency, data }]);
      };
      img.onerror = () => setMessage('Arquivo de imagem inválido.');
      img.src = data;
    };
    reader.readAsDataURL(file);
  };

  const handleRemove = (skinId: string) => {
    if (!canRemove) {
      setMessage('Remoção de skins bloqueada pelo Admin Master.');
      return;
    }
    store(library.filter(x => x.id !== skinId));
    for (const v of vehicles) {
      if (v.skin === skinId) {
        onAssign(v.id, undefined);
      }
    }
  };

  const assignableVehicles = vehicles.filter(v => library.some(k => k.agency === v.agency));
  const presetObj = mandatoryStateSkin
    ? VEHICLE_SKINS.find(p => p.id === mandatoryStateSkin.preset)
    : null;

  return (
    <section className="pt-3 border-t border-white/10 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold text-slate-300 inline-flex items-center gap-1.5">
          {!canEdit && <Lock className="w-3 h-3 text-amber-400" />}
          Skins{canEdit && library.length > 0 ? ` (${library.length})` : ''}
        </h2>
        {isAdmin && onOpenAdmin ? (
          <button
            type="button"
            onClick={onOpenAdmin}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-[10px] font-semibold text-amber-300 cursor-pointer"
          >
            <Crown className="w-3 h-3" />
            Estados ({cityState})
          </button>
        ) : (
          <span className="font-mono text-[10px] text-slate-500">
            {canEdit ? 'GIF/PNG/WebP · 300KB' : `Oficial · ${cityState}`}
          </span>
        )}
      </div>

      {/* Active Mandatory State Skin Status Banner */}
      {mandatoryStateSkin && mandatoryStateSkin.active ? (
        <div className="flex items-center gap-2.5 p-2 rounded-md bg-[#090f19] border border-amber-400/35">
          {mandatoryStateSkin.imageData ? (
            <img
              src={mandatoryStateSkin.imageData}
              alt=""
              className="w-10 h-10 rounded object-contain bg-[#081326] border border-white/10 shrink-0"
            />
          ) : (
            <span
              className="w-10 h-10 rounded border border-white/15 relative overflow-hidden shrink-0 flex items-center justify-center font-mono text-[11px] font-bold text-white"
              style={{ backgroundColor: presetObj?.body ?? '#2563eb' }}
            >
              {presetObj && (
                <span
                  className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-1.5 opacity-80"
                  style={{ backgroundColor: presetObj.stripe }}
                />
              )}
              <span className="relative z-10">{mandatoryStateSkin.state}</span>
            </span>
          )}
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-amber-300 truncate">
              Skin obrigatória ({mandatoryStateSkin.state})
            </div>
            <div className="text-xs text-slate-100 truncate">{mandatoryStateSkin.name}</div>
            <div className="text-[10px] text-slate-400">
              Atribuição automática · Admin Master
            </div>
          </div>
        </div>
      ) : (
        mandatoryNotice && (
          <div className="px-2.5 py-2 rounded-md bg-[#1a1308] border border-amber-500/35 text-[11px] text-amber-200 leading-relaxed">
            {mandatoryNotice}
          </div>
        )
      )}

      {/* Individualized Vehicle Skins Active for This State */}
      <div className="p-2.5 rounded-md bg-[#090f19] border border-white/10 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-slate-200">
            Skins Individualizadas ({cityState}) · {vehicleSkins.length}
          </span>
          {isAdmin && onOpenAdminVehicleSkins && (
            <button
              type="button"
              onClick={onOpenAdminVehicleSkins}
              className="px-2 py-0.5 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-[10px] font-semibold text-amber-300 cursor-pointer"
            >
              Cadastrar
            </button>
          )}
        </div>

        {vehicleSkins.length === 0 ? (
          <p className="text-[11px] text-slate-500 leading-relaxed">
            Nenhuma skin individualizada ativa para {cityState}.
            {isAdmin ? ' Use "Cadastrar" para vincular por instituição e tipo de veículo.' : ''}
          </p>
        ) : (
          <div className="space-y-1.5 max-h-36 overflow-y-auto ops-scroll pr-0.5">
            {vehicleSkins.map(vs => (
              <div
                key={vs.id}
                className="flex items-center gap-2 p-1.5 rounded bg-[#0d1626] border border-white/8"
              >
                {vs.fileUrl ? (
                  <img
                    src={vs.fileUrl}
                    alt=""
                    className="w-8 h-8 rounded object-contain bg-[#081326] border border-white/10 shrink-0"
                  />
                ) : (
                  <span className="w-8 h-8 rounded bg-[#142238] border border-white/10 flex items-center justify-center font-mono text-[9px] font-bold text-slate-300 shrink-0">
                    {vs.customizationType}
                  </span>
                )}
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-slate-100 truncate">
                    {vs.officialName}
                  </div>
                  <div className="text-[10px] text-slate-400 truncate">
                    {SKIN_ORGANIZATION_LABELS[vs.organization]} · {vs.vehicleType}
                  </div>
                  <div className="text-[9px] font-mono text-slate-500">
                    {SKIN_CATEGORY_LABELS[vs.category]} · {vs.customizationType}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {vehicles.length > 0 && canEdit && (
          <div className="pt-1.5 border-t border-white/8 space-y-2">
            <div className="text-[10px] uppercase tracking-wider text-slate-500">
              Tipo e Skin Compatível por Viatura
            </div>
            {vehicles.map(v => {
              const org = agencyToSkinOrganization(v.agency);
              const vType = v.vehicleType ?? getDefaultVehicleType(v.agency);
              const compatible = filterVehicleSkins(vehicleSkins, org, vType, cityState);
              const selectedIndiv = compatible.some(s => getVehicleSkinToken(s.id) === v.skin)
                ? v.skin ?? ''
                : '';

              return (
                <div key={v.id} className="space-y-1 p-1.5 rounded bg-[#0c1422] border border-white/6">
                  <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                    <span className="text-slate-200 font-semibold">{v.id}</span>
                    <span className="text-slate-500 truncate">{SKIN_ORGANIZATION_LABELS[org]}</span>
                  </div>
                  {onSetVehicleType && (
                    <select
                      value={vType}
                      onChange={e => onSetVehicleType(v.id, e.target.value)}
                      aria-label={`Tipo de veículo de ${v.id}`}
                      className="w-full px-2 py-1 rounded bg-[#08101c] border border-white/10 text-[11px] text-slate-200 cursor-pointer"
                    >
                      {VEHICLE_TYPES[org].map(vt => (
                        <option key={vt} value={vt}>
                          {vt}
                        </option>
                      ))}
                    </select>
                  )}
                  {compatible.length > 0 && (
                    <select
                      value={selectedIndiv}
                      onChange={e => onAssign(v.id, e.target.value || undefined)}
                      aria-label={`Skin individualizada de ${v.id}`}
                      className="w-full px-2 py-1 rounded bg-[#08101c] border border-amber-400/30 text-[11px] text-amber-200 cursor-pointer"
                    >
                      <option value="">Padrão / Estadual</option>
                      {compatible.map(cs => (
                        <option key={cs.id} value={getVehicleSkinToken(cs.id)}>
                          {cs.officialName} ({cs.customizationType})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {!canEdit ? (
        <p className="text-[11px] text-slate-400 leading-relaxed">
          A troca e remoção de skins estão bloqueadas para jogadores. A padronização por estado e
          por tipo de veículo é controlada exclusivamente pelo Admin Master.
        </p>
      ) : (
        <>
          <div className="space-y-1.5">
            <select
              value={agency}
              onChange={e => setAgency(e.target.value as Agency)}
              aria-label="Instituição da skin"
              className="w-full px-2.5 py-1.5 rounded bg-[#090f19] border border-white/10 text-xs text-slate-200 focus:outline-none focus:border-blue-500 cursor-pointer"
            >
              {(Object.keys(AGENCIES) as Agency[]).map(a => (
                <option key={a} value={a}>
                  {AGENCIES[a].name}
                </option>
              ))}
            </select>

            <label className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded bg-[#142033] hover:bg-[#1b2b44] border border-white/10 text-xs font-medium text-slate-200 transition-colors cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-slate-400" />
              Enviar skin ({AGENCIES[agency].short})
              <input
                type="file"
                accept="image/gif,image/png,image/webp"
                aria-label="Enviar skin"
                className="hidden"
                onChange={e => {
                  handleUpload(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          {message && (
            <p
              className="text-[11px] text-amber-400 cursor-pointer hover:text-amber-300"
              role="alert"
              title="Clique para fechar"
              onClick={() => setMessage('')}
            >
              {message}
            </p>
          )}

          {library.length > 0 && (
            <div className="space-y-1.5">
              {library.map(k => (
                <div
                  key={k.id}
                  className="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-[#0b121e] border border-white/8"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <img
                      src={k.data}
                      alt=""
                      className="w-10 h-10 rounded object-contain bg-[#081326] border border-white/10 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-[11px] text-slate-200 truncate">{k.name}</div>
                      <div
                        className="text-[10px] font-mono"
                        style={{ color: AGENCIES[k.agency].color }}
                      >
                        {AGENCIES[k.agency].short}
                      </div>
                    </div>
                  </div>
                  {canRemove && (
                    <button
                      type="button"
                      onClick={() => handleRemove(k.id)}
                      aria-label={`Remover skin ${k.name}`}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] text-slate-300 hover:text-rose-300 bg-white/5 hover:bg-rose-500/15 transition-colors cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3 h-3" />
                      Remover
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {assignableVehicles.length > 0 && (
            <div className="pt-2 border-t border-white/8 space-y-2">
              {assignableVehicles.map(v => {
                const agencySkins = library.filter(k => k.agency === v.agency);
                const selectedLibSkin = agencySkins.some(k => k.id === v.skin) ? v.skin ?? '' : '';
                return (
                  <label key={v.id} className="block space-y-1">
                    <span className="text-[11px] font-mono text-slate-400">Skin de {v.id}</span>
                    <select
                      value={selectedLibSkin}
                      onChange={e => onAssign(v.id, e.target.value || undefined)}
                      className="w-full px-2 py-1 rounded bg-[#090f19] border border-white/10 text-xs text-slate-200 focus:outline-none focus:border-blue-500 cursor-pointer"
                    >
                      <option value="">Padrão</option>
                      {agencySkins.map(k => (
                        <option key={k.id} value={k.id}>
                          {k.name}
                        </option>
                      ))}
                    </select>
                  </label>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
};
