import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Car,
  CheckCircle2,
  ClipboardList,
  Crown,
  Loader2,
  MapPin,
  MessageSquareWarning,
  Navigation,
  Settings2,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  ADMIN_MASTER,
  AdminActionLogRecord,
  BRAZILIAN_STATES,
  MAX_STATE_SKIN_DATA_URI_LENGTH,
  MAX_STATE_SKIN_IMAGE_BYTES,
  MasterSettings,
  StateSkinRecord,
  isAdminMaster,
} from '../game/adminConfig';
import {
  ChatMuteRecord,
  ChatReportRecord,
  formatChatRoomLabel,
  isMuteCurrentlyActive,
} from '../game/chatConfig';
import {
  DEFAULT_EMERGENCY_CONFIG,
  EmergencySystemConfig,
} from '../game/emergencySystem';
import {
  CUSTOMIZATION_TYPE_LABELS,
  CustomizationType,
  MAX_VEHICLE_SKIN_FILE_BYTES,
  MAX_VEHICLE_SKIN_URL_LENGTH,
  SKIN_CATEGORY_LABELS,
  SKIN_ORGANIZATIONS,
  SKIN_ORGANIZATION_LABELS,
  SkinCategory,
  SkinOrganization,
  VEHICLE_TYPES,
  VehicleSkin,
  createVehicleSkin,
  resolveSkinCategory,
  validateSkinFile,
} from '../game/vehicleSkins';
import { Pos, VEHICLE_SKINS, formatMoney } from '../game/engine';
import {
  deleteStateSkin,
  deleteVehicleSkin,
  listAdminLogs,
  listAllStateSkins,
  listAllVehicleSkins,
  listChatMutes,
  listChatReports,
  moderateDeleteChatMessage,
  saveStateSkin,
  saveVehicleSkin,
  setChatMute,
  toggleVehicleSkinActive,
  unmuteChatUser,
  updateChatReportStatus,
  updateEmergencyConfig,
  updateMasterSettings,
} from '../firebase';

export type AdminTab = 'states' | 'vehicle_skins' | 'settings' | 'forces' | 'chat' | 'logs';

interface AdminMasterModalProps {
  user: User;
  currentStateCode: string;
  cityCenter?: Pos;
  masterSettings: MasterSettings;
  emergencyConfig?: EmergencySystemConfig;
  initialTab?: AdminTab;
  onSettingsUpdated: (next: MasterSettings) => void;
  onEmergencyConfigUpdated?: (next: EmergencySystemConfig) => void;
  onStartPlaceEagleBase?: () => void;
  onStateSkinUpdated: (stateCode: string, skin: StateSkinRecord | null) => void;
  onVehicleSkinsUpdated?: (stateCode: string, activeForState: VehicleSkin[]) => void;
  onClose: () => void;
}

export const AdminMasterModal: React.FC<AdminMasterModalProps> = ({
  user,
  currentStateCode,
  cityCenter,
  masterSettings,
  emergencyConfig = DEFAULT_EMERGENCY_CONFIG,
  initialTab = 'states',
  onSettingsUpdated,
  onEmergencyConfigUpdated,
  onStartPlaceEagleBase,
  onStateSkinUpdated,
  onVehicleSkinsUpdated,
  onClose,
}) => {
  const [tab, setTab] = useState<AdminTab>(initialTab);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Global settings & emergency config drafts
  const [draftSettings, setDraftSettings] = useState<MasterSettings>(masterSettings);
  const [draftEmergency, setDraftEmergency] = useState<EmergencySystemConfig>(emergencyConfig);

  // State skins catalog + editor draft
  const [stateSkins, setStateSkins] = useState<StateSkinRecord[]>([]);
  const initialUf = BRAZILIAN_STATES.some(s => s.code === currentStateCode)
    ? currentStateCode
    : 'SP';
  const [selectedUf, setSelectedUf] = useState<string>(initialUf);
  const [skinName, setSkinName] = useState<string>(`Skin Oficial ${initialUf}`);
  const [skinActive, setSkinActive] = useState<boolean>(true);
  const [skinPreset, setSkinPreset] = useState<string>('azul_metro');
  const [skinImageData, setSkinImageData] = useState<string>('');

  // Individualized vehicle skins catalog + creation form
  const [vehicleSkins, setVehicleSkins] = useState<VehicleSkin[]>([]);
  const [vsState, setVsState] = useState<string>(initialUf);
  const [vsOrg, setVsOrg] = useState<SkinOrganization>('POLICIA_MILITAR');
  const [vsVehicleType, setVsVehicleType] = useState<string>(VEHICLE_TYPES.POLICIA_MILITAR[0]);
  const [vsCategory, setVsCategory] = useState<SkinCategory>(
    resolveSkinCategory('POLICIA_MILITAR', VEHICLE_TYPES.POLICIA_MILITAR[0])
  );
  const [vsOfficialName, setVsOfficialName] = useState<string>('');
  const [vsCustomType, setVsCustomType] = useState<CustomizationType>('IMAGEM');
  const [vsFileUrl, setVsFileUrl] = useState<string>('');
  const [vsFileFormat, setVsFileFormat] = useState<string>('');
  const [vsFilterUf, setVsFilterUf] = useState<string>('ALL');
  const [vsFilterOrg, setVsFilterOrg] = useState<SkinOrganization | 'ALL'>('ALL');

  // Chat moderation state
  const [chatReports, setChatReports] = useState<ChatReportRecord[]>([]);
  const [chatMutes, setChatMutes] = useState<ChatMuteRecord[]>([]);

  // Audit logs
  const [logs, setLogs] = useState<AdminActionLogRecord[]>([]);

  const authorized = isAdminMaster(user);

  const loadFormForUf = (uf: string, list: StateSkinRecord[]) => {
    const existing = list.find(item => item.state === uf);
    if (existing) {
      setSkinName(existing.name);
      setSkinActive(existing.active);
      setSkinPreset(existing.preset || (existing.imageData ? 'custom' : 'azul_metro'));
      setSkinImageData(existing.imageData || '');
    } else {
      const ufLabel = BRAZILIAN_STATES.find(s => s.code === uf)?.name ?? uf;
      setSkinName(`Frota Oficial · ${ufLabel}`);
      setSkinActive(true);
      setSkinPreset('azul_metro');
      setSkinImageData('');
    }
  };

  useEffect(() => {
    if (!authorized) return;
    let cancelled = false;
    setLoading(true);
    void Promise.all([
      listAllStateSkins(user),
      listAllVehicleSkins(user),
      listAdminLogs(user),
      listChatReports(user),
      listChatMutes(user),
    ])
      .then(([skinsList, indivList, logsList, reportsList, mutesList]) => {
        if (cancelled) return;
        setStateSkins(skinsList);
        setVehicleSkins(indivList);
        setLogs(logsList);
        setChatReports(reportsList);
        setChatMutes(mutesList);
        loadFormForUf(initialUf, skinsList);
      })
      .catch(err => {
        if (!cancelled) {
          setFeedback({
            kind: 'err',
            text: err instanceof Error ? err.message : 'Falha ao carregar dados administrativos.',
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authorized, initialUf, user]);

  useEffect(() => {
    setDraftSettings(masterSettings);
  }, [masterSettings]);

  useEffect(() => {
    setDraftEmergency(emergencyConfig);
  }, [emergencyConfig]);

  if (!authorized) {
    return null;
  }

  const refreshLogs = async () => {
    try {
      const latest = await listAdminLogs(user);
      setLogs(latest);
    } catch {
      // Non-fatal
    }
  };

  const handleSelectUf = (uf: string) => {
    setSelectedUf(uf);
    loadFormForUf(uf, stateSkins);
    setFeedback(null);
  };

  const handleUploadImage = (file?: File) => {
    if (!file) return;
    if (!['image/gif', 'image/png', 'image/webp'].includes(file.type)) {
      setFeedback({ kind: 'err', text: 'Use GIF, PNG ou WebP para skin estadual.' });
      return;
    }
    if (file.size > MAX_STATE_SKIN_IMAGE_BYTES) {
      setFeedback({ kind: 'err', text: 'Máximo de 180 KB por skin estadual na nuvem.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const data = String(reader.result);
      if (data.length > MAX_STATE_SKIN_DATA_URI_LENGTH) {
        setFeedback({ kind: 'err', text: 'Imagem codificada excede o limite permitido.' });
        return;
      }
      const img = new Image();
      img.onload = () => {
        if (img.width > 512 || img.height > 512) {
          setFeedback({ kind: 'err', text: 'Máximo de 512 × 512 pixels.' });
          return;
        }
        setSkinImageData(data);
        setSkinPreset('custom');
        setFeedback({ kind: 'ok', text: `Imagem ${file.name} carregada. Clique em Salvar.` });
      };
      img.onerror = () => setFeedback({ kind: 'err', text: 'Arquivo de imagem inválido.' });
      img.src = data;
    };
    reader.readAsDataURL(file);
  };

  const handleSaveStateSkin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const existing = stateSkins.find(s => s.state === selectedUf);
      const record: StateSkinRecord = {
        id: existing?.id || `state_${selectedUf}_${Date.now()}`,
        state: selectedUf,
        name: skinName.trim() || `Skin Oficial ${selectedUf}`,
        active: skinActive,
        preset: skinImageData ? 'custom' : skinPreset,
        imageData: skinImageData,
      };
      await saveStateSkin(user, record);
      const nextList = [
        ...stateSkins.filter(s => s.state !== selectedUf),
        record,
      ].sort((a, b) => a.state.localeCompare(b.state));
      setStateSkins(nextList);
      onStateSkinUpdated(selectedUf, record);
      await refreshLogs();
      setFeedback({ kind: 'ok', text: `Skin obrigatória de ${selectedUf} salva e publicada.` });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Erro ao salvar skin do estado.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteStateSkin = async (uf: string) => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      await deleteStateSkin(user, uf);
      const nextList = stateSkins.filter(s => s.state !== uf);
      setStateSkins(nextList);
      if (selectedUf === uf) {
        loadFormForUf(uf, nextList);
      }
      onStateSkinUpdated(uf, null);
      await refreshLogs();
      setFeedback({ kind: 'ok', text: `Skin estadual de ${uf} removida.` });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Erro ao remover skin do estado.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      await updateMasterSettings(user, draftSettings);
      onSettingsUpdated(draftSettings);
      await refreshLogs();
      setFeedback({ kind: 'ok', text: 'Configurações globais salvas com auditoria.' });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Erro ao salvar configurações globais.',
      });
    } finally {
      setBusy(false);
    }
  };

  const refreshModeration = async () => {
    try {
      const [reportsList, mutesList, latestLogs] = await Promise.all([
        listChatReports(user),
        listChatMutes(user),
        listAdminLogs(user),
      ]);
      setChatReports(reportsList);
      setChatMutes(mutesList);
      setLogs(latestLogs);
    } catch {
      // Non-fatal
    }
  };

  const handleModDeleteMessage = async (rep: ChatReportRecord) => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      await moderateDeleteChatMessage(user, rep.chatRoom, rep.messageId);
      await updateChatReportStatus(user, rep.id, 'resolved');
      await refreshModeration();
      setFeedback({ kind: 'ok', text: 'Mensagem removida e denúncia marcada como resolvida.' });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Erro ao remover mensagem.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleModMutePlayer = async (rep: ChatReportRecord, durationHours: number) => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      await setChatMute(
        user,
        rep.reportedUid,
        rep.reportedName,
        `Denúncia: ${rep.reason}`,
        durationHours
      );
      await updateChatReportStatus(user, rep.id, 'resolved');
      await refreshModeration();
      setFeedback({
        kind: 'ok',
        text: `${rep.reportedName} silenciado (${durationHours <= 0 ? 'permanente' : `${durationHours}h`}).`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Erro ao silenciar jogador.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleModReportStatus = async (reportId: string, status: 'resolved' | 'dismissed') => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      await updateChatReportStatus(user, reportId, status);
      await refreshModeration();
      setFeedback({
        kind: 'ok',
        text: status === 'resolved' ? 'Denúncia resolvida.' : 'Denúncia descartada.',
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Erro ao atualizar denúncia.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleModUnmute = async (targetUid: string, targetName: string) => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      await unmuteChatUser(user, targetUid);
      await refreshModeration();
      setFeedback({ kind: 'ok', text: `Silenciamento removido para ${targetName}.` });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Erro ao remover silenciamento.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEmergencyConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      await updateEmergencyConfig(user, draftEmergency);
      onEmergencyConfigUpdated?.(draftEmergency);
      await refreshLogs();
      setFeedback({
        kind: 'ok',
        text: 'Configurações das Forças de Segurança e Base Águia salvas com auditoria.',
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Erro ao salvar configuração de forças.',
      });
    } finally {
      setBusy(false);
    }
  };

  const emitVehicleSkinsForCurrentState = (nextAll: VehicleSkin[]) => {
    const activeForCurrent = nextAll.filter(
      s => s.state.toUpperCase() === currentStateCode.toUpperCase() && s.active
    );
    onVehicleSkinsUpdated?.(currentStateCode, activeForCurrent);
  };

  const handleVsOrgChange = (nextOrg: SkinOrganization) => {
    setVsOrg(nextOrg);
    const defaultType = VEHICLE_TYPES[nextOrg][0];
    setVsVehicleType(defaultType);
    setVsCategory(resolveSkinCategory(nextOrg, defaultType));
  };

  const handleVsVehicleTypeChange = (nextType: string) => {
    setVsVehicleType(nextType);
    setVsCategory(resolveSkinCategory(vsOrg, nextType));
  };

  const handleVsFileUpload = (file?: File) => {
    if (!file) return;
    if (!validateSkinFile(file, vsCustomType)) {
      setFeedback({
        kind: 'err',
        text:
          vsCustomType === 'GIF'
            ? 'Formato inválido: selecione um arquivo GIF (.gif).'
            : 'Formato inválido: use PNG, JPEG ou WebP para tipo IMAGEM.',
      });
      return;
    }
    if (file.size > MAX_VEHICLE_SKIN_FILE_BYTES) {
      setFeedback({ kind: 'err', text: 'Máximo de 180 KB por arquivo para armazenamento na nuvem.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const data = String(reader.result);
      if (data.length > MAX_VEHICLE_SKIN_URL_LENGTH) {
        setFeedback({ kind: 'err', text: 'Arquivo codificado excede o limite permitido.' });
        return;
      }
      const img = new Image();
      img.onload = () => {
        if (img.width > 512 || img.height > 512) {
          setFeedback({ kind: 'err', text: 'Máximo de 512 × 512 pixels.' });
          return;
        }
        setVsFileUrl(data);
        setVsFileFormat(file.type);
        setFeedback({ kind: 'ok', text: `Arquivo ${file.name} validado (${file.type}).` });
      };
      img.onerror = () => setFeedback({ kind: 'err', text: 'Arquivo de imagem/GIF inválido.' });
      img.src = data;
    };
    reader.readAsDataURL(file);
  };

  const handleCreateVehicleSkin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!vsOfficialName.trim()) {
      setFeedback({ kind: 'err', text: 'Informe o nome oficial da skin individualizada.' });
      return;
    }
    if (vsCustomType !== 'PADRAO' && !vsFileUrl.trim()) {
      setFeedback({
        kind: 'err',
        text: `Envie um arquivo ou informe uma URL para customização do tipo ${vsCustomType}.`,
      });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const created = createVehicleSkin({
        state: vsState,
        officialName: vsOfficialName.trim(),
        organization: vsOrg,
        category: vsCategory,
        vehicleType: vsVehicleType,
        customizationType: vsCustomType,
        fileUrl: vsCustomType === 'PADRAO' ? undefined : vsFileUrl.trim(),
        fileFormat:
          vsCustomType === 'PADRAO'
            ? undefined
            : vsFileFormat || (vsCustomType === 'GIF' ? 'image/gif' : 'image/png'),
      });
      const saved = await saveVehicleSkin(user, created);
      const nextList = [saved, ...vehicleSkins];
      setVehicleSkins(nextList);
      emitVehicleSkinsForCurrentState(nextList);
      setVsOfficialName('');
      setVsFileUrl('');
      setVsFileFormat('');
      await refreshLogs();
      setFeedback({
        kind: 'ok',
        text: `Skin "${saved.officialName}" cadastrada para ${saved.vehicleType} (${saved.state}).`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Erro ao cadastrar skin individualizada.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleVehicleSkin = async (skin: VehicleSkin) => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const nextActive = !skin.active;
      await toggleVehicleSkinActive(user, skin.id, nextActive);
      const nextList = vehicleSkins.map(item =>
        item.id === skin.id ? { ...item, active: nextActive } : item
      );
      setVehicleSkins(nextList);
      emitVehicleSkinsForCurrentState(nextList);
      await refreshLogs();
      setFeedback({
        kind: 'ok',
        text: `Skin "${skin.officialName}" ${nextActive ? 'ativada' : 'desativada'}.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Erro ao atualizar status da skin.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteVehicleSkin = async (skin: VehicleSkin) => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      await deleteVehicleSkin(user, skin.id);
      const nextList = vehicleSkins.filter(item => item.id !== skin.id);
      setVehicleSkins(nextList);
      emitVehicleSkinsForCurrentState(nextList);
      await refreshLogs();
      setFeedback({ kind: 'ok', text: `Skin "${skin.officialName}" removida.` });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Erro ao remover skin individualizada.',
      });
    } finally {
      setBusy(false);
    }
  };

  const filteredVehicleSkins = vehicleSkins.filter(s => {
    if (vsFilterUf !== 'ALL' && s.state !== vsFilterUf) return false;
    if (vsFilterOrg !== 'ALL' && s.organization !== vsFilterOrg) return false;
    return true;
  });

  const openReportsCount = chatReports.filter(r => r.status === 'open').length;

  return (
    <div className="fixed inset-0 z-50 bg-[#050a14]/85 flex items-center justify-center p-4">
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col bg-[#0d1522] border border-amber-400/35 rounded-xl shadow-2xl overflow-hidden text-slate-100">
        {/* Header */}
        <div className="px-5 py-3.5 bg-[#081120] border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Crown className="w-5 h-5 text-amber-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-sm font-bold text-white tracking-wide">
                PAINEL ADMIN MASTER
              </div>
              <div className="text-[11px] font-mono text-amber-300/80 truncate">
                {ADMIN_MASTER} · Controle exclusivo
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar painel Admin Master"
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-6 p-1.5 bg-[#090f19] border-b border-white/10 gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              setTab('states');
              setFeedback(null);
            }}
            className={`py-2 px-1.5 rounded-md text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer ${
              tab === 'states'
                ? 'bg-[#1a2942] text-amber-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <MapPin className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Estados ({stateSkins.filter(s => s.active).length}/27)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('vehicle_skins');
              setFeedback(null);
            }}
            className={`py-2 px-1.5 rounded-md text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer ${
              tab === 'vehicle_skins'
                ? 'bg-[#1a2942] text-amber-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Car className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Viaturas ({vehicleSkins.filter(s => s.active).length})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('forces');
              setFeedback(null);
            }}
            className={`py-2 px-2 rounded-md text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              tab === 'forces'
                ? 'bg-[#1a2942] text-amber-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Navigation className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Forças & Águia</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('settings');
              setFeedback(null);
            }}
            className={`py-2 px-2 rounded-md text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              tab === 'settings'
                ? 'bg-[#1a2942] text-amber-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Settings2 className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Globais</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('chat');
              setFeedback(null);
            }}
            className={`py-2 px-2 rounded-md text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              tab === 'chat'
                ? 'bg-[#1a2942] text-amber-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <MessageSquareWarning className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Chat</span>
            {openReportsCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold leading-none">
                {openReportsCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('logs');
              setFeedback(null);
            }}
            className={`py-2 px-2 rounded-md text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              tab === 'logs'
                ? 'bg-[#1a2942] text-amber-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <ClipboardList className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Auditoria ({logs.length})</span>
          </button>
        </div>

        {/* Feedback Banner */}
        {feedback && (
          <div
            role="alert"
            onClick={() => setFeedback(null)}
            className={`px-5 py-2 text-xs font-medium cursor-pointer border-b shrink-0 ${
              feedback.kind === 'ok'
                ? 'bg-emerald-950/70 border-emerald-500/30 text-emerald-300'
                : 'bg-amber-950/70 border-amber-500/40 text-amber-300'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Modal Body */}
        <div className="flex-1 min-h-0 overflow-y-auto ops-scroll p-5">
          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
              Carregando painel administrativo...
            </div>
          ) : tab === 'vehicle_skins' ? (
            <div className="space-y-5">
              <form
                onSubmit={handleCreateVehicleSkin}
                className="space-y-4 bg-[#090f19] border border-white/10 rounded-lg p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-amber-300 uppercase tracking-wider">
                      Cadastro de Skin Individualizada
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Vincule skins específicas por Estado, Instituição, Tipo de Veículo e formato
                      (Padrão, Imagem ou GIF).
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-blue-500/15 border border-blue-400/30 text-[10px] font-mono text-blue-300 shrink-0">
                    {SKIN_CATEGORY_LABELS[vsCategory]}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-400">Estado (UF)</span>
                    <select
                      value={vsState}
                      onChange={e => setVsState(e.target.value)}
                      className="w-full px-2.5 py-2 rounded bg-[#0d1522] border border-white/15 text-xs text-slate-100 cursor-pointer"
                    >
                      {BRAZILIAN_STATES.map(st => (
                        <option key={st.code} value={st.code}>
                          {st.code} — {st.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-400">Nome Oficial da Skin</span>
                    <input
                      type="text"
                      maxLength={100}
                      value={vsOfficialName}
                      onChange={e => setVsOfficialName(e.target.value)}
                      placeholder="Ex: PMESP · Força Tática / SAMU USA 01"
                      className="w-full px-2.5 py-2 rounded bg-[#0d1522] border border-white/15 text-xs text-slate-100"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-400">Instituição</span>
                    <select
                      value={vsOrg}
                      onChange={e => handleVsOrgChange(e.target.value as SkinOrganization)}
                      className="w-full px-2.5 py-2 rounded bg-[#0d1522] border border-white/15 text-xs text-slate-100 cursor-pointer"
                    >
                      {SKIN_ORGANIZATIONS.map(org => (
                        <option key={org} value={org}>
                          {SKIN_ORGANIZATION_LABELS[org]}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-400">Tipo de Veículo</span>
                    <select
                      value={vsVehicleType}
                      onChange={e => handleVsVehicleTypeChange(e.target.value)}
                      className="w-full px-2.5 py-2 rounded bg-[#0d1522] border border-white/15 text-xs text-slate-100 cursor-pointer"
                    >
                      {VEHICLE_TYPES[vsOrg].map(vt => (
                        <option key={vt} value={vt}>
                          {vt}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-400">Categoria (automática)</span>
                    <select
                      value={vsCategory}
                      onChange={e => setVsCategory(e.target.value as SkinCategory)}
                      className="w-full px-2.5 py-2 rounded bg-[#0d1522] border border-white/15 text-xs text-slate-100 cursor-pointer"
                    >
                      {(['SEGURANCA_PUBLICA', 'EMERGENCIA_RESGATE', 'AEREA', 'OUTROS'] as SkinCategory[]).map(
                        cat => (
                          <option key={cat} value={cat}>
                            {SKIN_CATEGORY_LABELS[cat]}
                          </option>
                        )
                      )}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-400">Tipo de Customização</span>
                    <select
                      value={vsCustomType}
                      onChange={e => {
                        const nextType = e.target.value as CustomizationType;
                        setVsCustomType(nextType);
                        if (nextType === 'PADRAO') {
                          setVsFileUrl('');
                          setVsFileFormat('');
                        }
                      }}
                      className="w-full px-2.5 py-2 rounded bg-[#0d1522] border border-white/15 text-xs text-slate-100 cursor-pointer"
                    >
                      {(['PADRAO', 'IMAGEM', 'GIF'] as CustomizationType[]).map(ct => (
                        <option key={ct} value={ct}>
                          {CUSTOMIZATION_TYPE_LABELS[ct]}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {vsCustomType !== 'PADRAO' && (
                  <div className="space-y-2.5 pt-2 border-t border-white/10">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#142033] hover:bg-[#1c2c46] border border-white/15 text-xs font-semibold text-slate-100 cursor-pointer">
                        <Upload className="w-3.5 h-3.5 text-amber-300" />
                        {vsCustomType === 'GIF'
                          ? 'Enviar GIF animado (máx 180 KB)'
                          : 'Enviar PNG / JPG / WebP (máx 180 KB)'}
                        <input
                          type="file"
                          accept={
                            vsCustomType === 'GIF'
                              ? 'image/gif'
                              : 'image/png,image/jpeg,image/webp'
                          }
                          className="hidden"
                          onChange={e => {
                            handleVsFileUpload(e.target.files?.[0]);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      {vsFileUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            setVsFileUrl('');
                            setVsFileFormat('');
                          }}
                          className="px-2.5 py-1.5 rounded bg-white/5 hover:bg-white/10 text-[11px] text-slate-300 cursor-pointer"
                        >
                          Limpar arquivo
                        </button>
                      )}
                    </div>

                    <label className="block space-y-1">
                      <span className="text-[11px] text-slate-400">
                        Ou informe URL direta da imagem / GIF (opcional)
                      </span>
                      <input
                        type="url"
                        value={vsFileUrl.startsWith('data:') ? '' : vsFileUrl}
                        onChange={e => {
                          setVsFileUrl(e.target.value);
                          setVsFileFormat(vsCustomType === 'GIF' ? 'image/gif' : 'image/png');
                        }}
                        placeholder="https://..."
                        className="w-full px-2.5 py-1.5 rounded bg-[#0d1522] border border-white/15 text-xs text-slate-100"
                      />
                    </label>

                    {vsFileUrl && (
                      <div className="flex items-center gap-3 p-2 rounded bg-[#0d1522] border border-white/10">
                        <img
                          src={vsFileUrl}
                          alt="Prévia da skin individualizada"
                          className="w-12 h-12 rounded object-contain bg-[#081326] border border-white/10 shrink-0"
                        />
                        <div className="min-w-0 text-[11px]">
                          <div className="text-emerald-300 font-semibold">Prévia pronta</div>
                          <div className="text-slate-400 font-mono truncate">
                            {vsCustomType} · {vsFileFormat || 'URL externa'}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-xs font-bold text-slate-950 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Cadastrar Skin Individualizada
                  </button>
                </div>
              </form>

              {/* Filterable Catalog */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-300">
                    Skins cadastradas ({filteredVehicleSkins.length}/{vehicleSkins.length})
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={vsFilterUf}
                      onChange={e => setVsFilterUf(e.target.value)}
                      aria-label="Filtrar por estado"
                      className="px-2 py-1 rounded bg-[#090f19] border border-white/10 text-[11px] text-slate-200 cursor-pointer"
                    >
                      <option value="ALL">Todos os Estados</option>
                      {BRAZILIAN_STATES.map(st => (
                        <option key={st.code} value={st.code}>
                          {st.code}
                        </option>
                      ))}
                    </select>
                    <select
                      value={vsFilterOrg}
                      onChange={e => setVsFilterOrg(e.target.value as SkinOrganization | 'ALL')}
                      aria-label="Filtrar por instituição"
                      className="px-2 py-1 rounded bg-[#090f19] border border-white/10 text-[11px] text-slate-200 cursor-pointer"
                    >
                      <option value="ALL">Todas as Instituições</option>
                      {SKIN_ORGANIZATIONS.map(org => (
                        <option key={org} value={org}>
                          {SKIN_ORGANIZATION_LABELS[org]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {filteredVehicleSkins.length === 0 ? (
                  <p className="text-xs text-slate-500 bg-[#090f19] border border-white/8 rounded-lg p-5 text-center">
                    Nenhuma skin individualizada cadastrada para o filtro atual.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {filteredVehicleSkins.map(item => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg bg-[#090f19] border border-white/10"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {item.fileUrl ? (
                            <img
                              src={item.fileUrl}
                              alt=""
                              className="w-11 h-11 rounded object-contain bg-[#081326] border border-white/10 shrink-0"
                            />
                          ) : (
                            <div className="w-11 h-11 rounded bg-[#132036] border border-white/10 flex items-center justify-center font-mono text-[10px] font-bold text-slate-300 shrink-0">
                              {item.state}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-semibold text-white truncate">
                                {item.officialName}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 font-mono text-[10px]">
                                {item.state}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-white/8 text-slate-300 font-mono text-[10px]">
                                {item.customizationType}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-300 truncate mt-0.5">
                              {SKIN_ORGANIZATION_LABELS[item.organization]} · {item.vehicleType}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {SKIN_CATEGORY_LABELS[item.category]} ·{' '}
                              {item.active ? 'Ativa' : 'Inativa'}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleToggleVehicleSkin(item)}
                            className={`px-2.5 py-1 rounded text-[11px] font-semibold border transition-colors cursor-pointer ${
                              item.active
                                ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300 hover:bg-emerald-500/25'
                                : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
                            }`}
                          >
                            {item.active ? 'Ativa' : 'Inativa'}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDeleteVehicleSkin(item)}
                            aria-label={`Remover ${item.officialName}`}
                            className="p-1.5 rounded bg-white/5 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : tab === 'states' ? (
            <div className="space-y-5">
              <form onSubmit={handleSaveStateSkin} className="space-y-4 bg-[#090f19] border border-white/10 rounded-lg p-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-300">Estado (UF)</span>
                    <select
                      value={selectedUf}
                      onChange={e => handleSelectUf(e.target.value)}
                      className="w-full px-2.5 py-2 rounded bg-[#0d1522] border border-white/15 text-xs text-slate-100 cursor-pointer"
                    >
                      {BRAZILIAN_STATES.map(st => {
                        const configured = stateSkins.find(k => k.state === st.code && k.active);
                        return (
                          <option key={st.code} value={st.code}>
                            {st.code} — {st.name} {configured ? '✓' : ''}
                          </option>
                        );
                      })}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-300">Nome oficial da skin</span>
                    <input
                      type="text"
                      maxLength={80}
                      value={skinName}
                      onChange={e => setSkinName(e.target.value)}
                      placeholder="Ex.: Frota Oficial PMESP"
                      className="w-full px-2.5 py-2 rounded bg-[#0d1522] border border-white/15 text-xs text-slate-100"
                    />
                  </label>
                </div>

                {/* Preset Livery Picker */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-300">
                    Pintura padrão ou imagem personalizada (GIF / PNG / WebP · máx. 180 KB)
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {VEHICLE_SKINS.map(preset => {
                      const activePresetBtn = !skinImageData && skinPreset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            setSkinImageData('');
                            setSkinPreset(preset.id);
                          }}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border text-[11px] transition-colors cursor-pointer ${
                            activePresetBtn
                              ? 'bg-[#1a2942] border-amber-400 text-white'
                              : 'bg-[#0d1522] border-white/10 text-slate-300 hover:border-white/25'
                          }`}
                        >
                          <span
                            className="w-4 h-3 rounded-xs border border-white/25 relative overflow-hidden shrink-0"
                            style={{ backgroundColor: preset.body }}
                          >
                            <span
                              className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-[3px]"
                              style={{ backgroundColor: preset.stripe }}
                            />
                          </span>
                          {preset.name}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#142033] hover:bg-[#1c2d48] border border-white/15 text-xs font-medium text-slate-200 cursor-pointer">
                      <Upload className="w-3.5 h-3.5 text-amber-400" />
                      Enviar imagem da skin ({selectedUf})
                      <input
                        type="file"
                        accept="image/gif,image/png,image/webp"
                        className="hidden"
                        onChange={e => {
                          handleUploadImage(e.target.files?.[0]);
                          e.target.value = '';
                        }}
                      />
                    </label>

                    {skinImageData && (
                      <div className="inline-flex items-center gap-2 px-2 py-1 rounded bg-[#0d1522] border border-amber-400/40">
                        <img
                          src={skinImageData}
                          alt="Prévia da skin estadual"
                          className="w-9 h-9 object-contain rounded bg-[#081326]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setSkinImageData('');
                            setSkinPreset('azul_metro');
                          }}
                          className="text-[11px] text-rose-300 hover:text-rose-200 cursor-pointer"
                        >
                          Limpar imagem
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={skinActive}
                      onChange={e => setSkinActive(e.target.checked)}
                      className="accent-amber-500 w-4 h-4"
                    />
                    Skin ativa e obrigatória para o estado {selectedUf}
                  </label>

                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-bold cursor-pointer"
                  >
                    {busy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    )}
                    Salvar Skin de {selectedUf}
                  </button>
                </div>
              </form>

              {/* Configured States List */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-300">
                  Estados configurados ({stateSkins.length})
                </div>
                {stateSkins.length === 0 ? (
                  <p className="text-xs text-slate-500 bg-[#090f19] border border-white/8 rounded-lg p-4 text-center">
                    Nenhuma skin estadual cadastrada ainda. Selecione uma UF acima para configurar.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {stateSkins.map(item => {
                      const presetObj = VEHICLE_SKINS.find(p => p.id === item.preset);
                      return (
                        <div
                          key={item.state}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#090f19] border border-white/10"
                        >
                          <button
                            type="button"
                            onClick={() => handleSelectUf(item.state)}
                            className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer flex-1"
                          >
                            {item.imageData ? (
                              <img
                                src={item.imageData}
                                alt=""
                                className="w-9 h-9 rounded object-contain bg-[#081326] border border-white/10 shrink-0"
                              />
                            ) : (
                              <span
                                className="w-9 h-9 rounded border border-white/15 relative overflow-hidden shrink-0 flex items-center justify-center font-mono text-[11px] font-bold text-white"
                                style={{ backgroundColor: presetObj?.body ?? '#2563eb' }}
                              >
                                {presetObj && (
                                  <span
                                    className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-1.5 opacity-80"
                                    style={{ backgroundColor: presetObj.stripe }}
                                  />
                                )}
                                <span className="relative z-10 drop-shadow">{item.state}</span>
                              </span>
                            )}
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-100 truncate">
                                {item.state} · {item.name}
                              </div>
                              <div className="text-[10px] font-mono text-slate-400">
                                {item.active ? (
                                  <span className="text-emerald-400">Ativa · Obrigatória</span>
                                ) : (
                                  <span className="text-slate-500">Inativa</span>
                                )}
                              </div>
                            </div>
                          </button>

                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleDeleteStateSkin(item.state)}
                            aria-label={`Remover skin de ${item.state}`}
                            className="p-1.5 rounded text-slate-400 hover:text-rose-400 hover:bg-white/5 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : tab === 'settings' ? (
            <form onSubmit={handleSaveSettings} className="space-y-4">
              <div className="bg-[#090f19] border border-white/10 rounded-lg p-4 space-y-3">
                <div className="text-xs font-semibold text-amber-300">
                  Política de Skins Obrigatórias
                </div>

                {[
                  {
                    key: 'mandatorySkin' as const,
                    label: 'Skin obrigatória ativada',
                    desc: 'Aplica a skin oficial do estado e bloqueia personalização por jogadores.',
                  },
                  {
                    key: 'automaticSkinAssignment' as const,
                    label: 'Atribuição automática por estado',
                    desc: 'Vincula automaticamente a skin cadastrada para a UF da cidade ativa.',
                  },
                  {
                    key: 'playerCanChangeSkin' as const,
                    label: 'Permitir que jogadores troquem de skin',
                    desc: 'Desativado por padrão (controle exclusivo do Admin Master).',
                  },
                  {
                    key: 'playerCanRemoveSkin' as const,
                    label: 'Permitir que jogadores removam skins',
                    desc: 'Desativado por padrão para preservar a padronização da frota.',
                  },
                  {
                    key: 'requireSkinForEveryState' as const,
                    label: 'Exigir skin oficial configurada em todos os estados',
                    desc: 'Sinaliza no painel quando uma UF ainda não possui skin ativa.',
                  },
                ].map(opt => (
                  <label
                    key={opt.key}
                    className="flex items-start justify-between gap-3 py-1.5 border-b border-white/6 last:border-b-0 cursor-pointer"
                  >
                    <div>
                      <div className="text-xs font-medium text-slate-100">{opt.label}</div>
                      <div className="text-[11px] text-slate-400">{opt.desc}</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={draftSettings[opt.key]}
                      onChange={e =>
                        setDraftSettings(prev => ({ ...prev, [opt.key]: e.target.checked }))
                      }
                      className="accent-amber-500 w-4 h-4 mt-0.5 shrink-0"
                    />
                  </label>
                ))}
              </div>

              <div className="bg-[#090f19] border border-white/10 rounded-lg p-4 space-y-3">
                <div className="text-xs font-semibold text-amber-300">
                  Moedas & Campanha Global
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-300">
                      Verba inicial ({formatMoney(draftSettings.startingMoney)})
                    </span>
                    <input
                      type="number"
                      min={50000}
                      max={10000000}
                      step={10000}
                      value={draftSettings.startingMoney}
                      onChange={e =>
                        setDraftSettings(prev => ({
                          ...prev,
                          startingMoney: Number(e.target.value) || 300000,
                        }))
                      }
                      className="w-full px-2.5 py-2 rounded bg-[#0d1522] border border-white/15 font-mono text-xs text-slate-100"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-300">
                      Meta do turno (ocorrências)
                    </span>
                    <input
                      type="number"
                      min={5}
                      max={200}
                      step={1}
                      value={draftSettings.shiftTarget}
                      onChange={e =>
                        setDraftSettings(prev => ({
                          ...prev,
                          shiftTarget: Number(e.target.value) || 20,
                        }))
                      }
                      className="w-full px-2.5 py-2 rounded bg-[#0d1522] border border-white/15 font-mono text-xs text-slate-100"
                    />
                  </label>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-bold cursor-pointer"
                >
                  {busy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  Salvar Configurações Globais
                </button>
              </div>
            </form>
          ) : tab === 'forces' ? (
            <form onSubmit={e => void handleSaveEmergencyConfig(e)} className="space-y-4">
              {/* Active Forces Toggles */}
              <div className="bg-[#090f19] border border-white/10 rounded-lg p-4 space-y-2.5">
                <div className="text-xs font-semibold text-amber-300">
                  Forças de Segurança e Serviços de Emergência Ativos
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {[
                    { key: 'pmEnabled' as const, label: 'Polícia Militar (190)' },
                    { key: 'gcmEnabled' as const, label: 'Guarda Civil Municipal (153)' },
                    { key: 'pcEnabled' as const, label: 'Polícia Civil · Investigação (197)' },
                    { key: 'eagleEnabled' as const, label: 'Helicóptero Águia (Apoio Aéreo)' },
                    { key: 'samuEnabled' as const, label: 'SAMU (192)' },
                    { key: 'firefightersEnabled' as const, label: 'Corpo de Bombeiros (193)' },
                    { key: 'civilDefenseEnabled' as const, label: 'Defesa Civil (199)' },
                  ].map(item => (
                    <label
                      key={item.key}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded bg-[#0d1522] border border-white/8 text-xs text-slate-200 cursor-pointer"
                    >
                      <span>{item.label}</span>
                      <input
                        type="checkbox"
                        checked={draftEmergency[item.key]}
                        onChange={e =>
                          setDraftEmergency(prev => ({ ...prev, [item.key]: e.target.checked }))
                        }
                        className="accent-amber-500 w-4 h-4 shrink-0"
                      />
                    </label>
                  ))}
                </div>
              </div>

              {/* Integration Rules */}
              <div className="bg-[#090f19] border border-white/10 rounded-lg p-4 space-y-2.5">
                <div className="text-xs font-semibold text-amber-300">
                  Regras de Integração e Apoio Mútuo
                </div>
                {[
                  {
                    key: 'mutualPoliceSupport' as const,
                    label: 'Apoio mútuo entre Polícia Militar e GCM',
                    desc: 'PM e Guarda Civil Municipal podem apoiar ocorrências uma da outra.',
                  },
                  {
                    key: 'policeSupportEmergency' as const,
                    label: 'Forças policiais apoiam SAMU, Bombeiros e Defesa Civil',
                    desc: 'Permite despachar PM/GCM como apoio a ocorrências de emergência.',
                  },
                  {
                    key: 'pcAutoInvestigation' as const,
                    label: 'Designação automática de investigações à Polícia Civil',
                    desc: 'Encaminha automaticamente ocorrências criminais para o módulo de investigação da PC.',
                  },
                  {
                    key: 'eagleAdminOnly' as const,
                    label: 'Restringir acionamento do Helicóptero Águia ao Admin Master',
                    desc: 'Quando ativo, apenas o Admin Master pode acionar o Águia (nunca automático).',
                  },
                  {
                    key: 'eagleBaseConfigurable' as const,
                    label: 'Permitir reposicionamento da Base do Águia no mapa',
                    desc: 'Habilita configurar a localização do heliponto diretamente no mapa.',
                  },
                ].map(opt => (
                  <label
                    key={opt.key}
                    className="flex items-start justify-between gap-3 py-1.5 border-b border-white/6 last:border-b-0 cursor-pointer"
                  >
                    <div>
                      <div className="text-xs font-medium text-slate-100">{opt.label}</div>
                      <div className="text-[11px] text-slate-400">{opt.desc}</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={draftEmergency[opt.key]}
                      onChange={e =>
                        setDraftEmergency(prev => ({ ...prev, [opt.key]: e.target.checked }))
                      }
                      className="accent-amber-500 w-4 h-4 mt-0.5 shrink-0"
                    />
                  </label>
                ))}
              </div>

              {/* Helicopter Águia Base Location */}
              <div className="bg-[#090f19] border border-cyan-500/30 rounded-lg p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-cyan-300">
                    Base Aérea do Helicóptero Águia (Configurável)
                  </div>
                  {onStartPlaceEagleBase && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onStartPlaceEagleBase();
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/45 text-[11px] font-semibold text-cyan-200 cursor-pointer"
                    >
                      <MapPin className="w-3 h-3" />
                      Escolher no Mapa
                    </button>
                  )}
                </div>

                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-300">Nome do Heliponto / Base Águia</span>
                  <input
                    type="text"
                    maxLength={100}
                    value={draftEmergency.eagleBaseName}
                    onChange={e =>
                      setDraftEmergency(prev => ({ ...prev, eagleBaseName: e.target.value }))
                    }
                    className="w-full px-2.5 py-2 rounded bg-[#0d1522] border border-white/15 text-xs text-slate-100"
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-300">Latitude da Base (opcional)</span>
                    <input
                      type="number"
                      step="0.0001"
                      value={draftEmergency.eagleBaseLat ?? ''}
                      onChange={e =>
                        setDraftEmergency(prev => ({
                          ...prev,
                          eagleBaseLat: e.target.value === '' ? null : Number(e.target.value),
                        }))
                      }
                      placeholder="Automático pela cidade"
                      className="w-full px-2.5 py-2 rounded bg-[#0d1522] border border-white/15 font-mono text-xs text-slate-100"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-300">Longitude da Base (opcional)</span>
                    <input
                      type="number"
                      step="0.0001"
                      value={draftEmergency.eagleBaseLon ?? ''}
                      onChange={e =>
                        setDraftEmergency(prev => ({
                          ...prev,
                          eagleBaseLon: e.target.value === '' ? null : Number(e.target.value),
                        }))
                      }
                      placeholder="Automático pela cidade"
                      className="w-full px-2.5 py-2 rounded bg-[#0d1522] border border-white/15 font-mono text-xs text-slate-100"
                    />
                  </label>
                </div>

                {cityCenter && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setDraftEmergency(prev => ({
                          ...prev,
                          eagleBaseLon: Number((cityCenter[0] + 0.0055).toFixed(5)),
                          eagleBaseLat: Number((cityCenter[1] + 0.0045).toFixed(5)),
                        }))
                      }
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200 cursor-pointer"
                    >
                      Usar perímetro da cidade atual
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDraftEmergency(prev => ({
                          ...prev,
                          eagleBaseLon: null,
                          eagleBaseLat: null,
                        }))
                      }
                      className="px-2.5 py-1 rounded bg-slate-800/70 hover:bg-slate-700 text-[11px] text-slate-400 cursor-pointer"
                    >
                      Limpar coordenadas fixas
                    </button>
                  </div>
                )}
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-bold cursor-pointer"
                >
                  {busy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  Salvar Forças & Base Águia
                </button>
              </div>
            </form>
          ) : tab === 'chat' ? (
            <div className="space-y-5">
              {/* Reported Messages Queue */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-amber-300">
                    Denúncias do Chat ({openReportsCount} abertas · {chatReports.length} total)
                  </div>
                </div>
                {chatReports.length === 0 ? (
                  <p className="text-xs text-slate-500 bg-[#090f19] border border-white/8 rounded-lg p-5 text-center">
                    Nenhuma denúncia registrada no chat até o momento.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {chatReports.map(rep => (
                      <div
                        key={rep.id}
                        className={`p-3 rounded-lg border space-y-2 ${
                          rep.status === 'open'
                            ? 'bg-[#17111a] border-rose-500/35'
                            : 'bg-[#090f19] border-white/10 opacity-75'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold uppercase ${
                                rep.status === 'open'
                                  ? 'bg-rose-500/20 text-rose-300'
                                  : rep.status === 'resolved'
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : 'bg-slate-700/60 text-slate-300'
                              }`}
                            >
                              {rep.status === 'open'
                                ? 'Aberta'
                                : rep.status === 'resolved'
                                  ? 'Resolvida'
                                  : 'Descartada'}
                            </span>
                            <span className="font-semibold text-slate-100 truncate">
                              {rep.reportedName}
                            </span>
                            <span className="text-slate-500 font-mono text-[10px] truncate">
                              {formatChatRoomLabel(rep.chatRoom)}
                            </span>
                          </div>
                          <span className="text-[10px] font-mono text-slate-500 shrink-0">
                            {rep.createdAtMs
                              ? new Date(rep.createdAtMs).toLocaleString('pt-BR')
                              : 'agora'}
                          </span>
                        </div>

                        <div className="text-xs text-slate-200 bg-black/30 border border-white/5 rounded px-2.5 py-1.5 break-words">
                          “{rep.messageExcerpt}”
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                          <span>
                            Motivo: <strong className="text-amber-200">{rep.reason}</strong> ·
                            Denunciado por {rep.reporterName}
                          </span>
                        </div>

                        {rep.status === 'open' && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-white/10">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleModDeleteMessage(rep)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-[11px] font-semibold text-amber-200 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              Apagar Msg
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleModMutePlayer(rep, 24)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-[11px] font-semibold text-rose-200 cursor-pointer"
                            >
                              <VolumeX className="w-3 h-3" />
                              Silenciar 24h
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleModMutePlayer(rep, 0)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-700/30 hover:bg-rose-700/45 border border-rose-500/50 text-[11px] font-semibold text-rose-100 cursor-pointer"
                            >
                              <VolumeX className="w-3 h-3" />
                              Silenciar Perm.
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleModReportStatus(rep.id, 'resolved')}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-[11px] font-semibold text-emerald-200 cursor-pointer"
                            >
                              Resolver
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleModReportStatus(rep.id, 'dismissed')}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-white/10 text-[11px] text-slate-300 cursor-pointer"
                            >
                              Descartar
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Active Muted Users */}
              <div className="space-y-2.5 pt-2 border-t border-white/10">
                <div className="text-xs font-semibold text-amber-300">
                  Jogadores Silenciados ({chatMutes.filter(isMuteCurrentlyActive).length} ativos)
                </div>
                {chatMutes.length === 0 ? (
                  <p className="text-xs text-slate-500 bg-[#090f19] border border-white/8 rounded-lg p-4 text-center">
                    Nenhum jogador silenciado no chat.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {chatMutes.map(m => {
                      const activeNow = isMuteCurrentlyActive(m);
                      return (
                        <div
                          key={m.targetUid}
                          className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-[#090f19] border border-white/10"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                              <span className="truncate">{m.targetName}</span>
                              <span
                                className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                                  activeNow
                                    ? 'bg-rose-500/20 text-rose-300'
                                    : 'bg-slate-800 text-slate-400'
                                }`}
                              >
                                {m.mutedUntilMs === 0
                                  ? 'Permanente'
                                  : activeNow
                                    ? `Até ${new Date(m.mutedUntilMs).toLocaleString('pt-BR')}`
                                    : 'Expirado'}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-400 truncate mt-0.5">
                              {m.reason}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleModUnmute(m.targetUid, m.targetName)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/40 text-xs font-semibold text-emerald-200 cursor-pointer shrink-0"
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                            Liberar
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {logs.length === 0 ? (
                <p className="text-xs text-slate-500 bg-[#090f19] border border-white/8 rounded-lg p-6 text-center">
                  Nenhuma ação administrativa registrada ainda.
                </p>
              ) : (
                logs.map(entry => (
                  <div
                    key={entry.id}
                    className="px-3.5 py-2.5 rounded-lg bg-[#090f19] border border-white/10 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                      <span className="font-semibold text-amber-300">{entry.action}</span>
                      <span className="text-slate-500">
                        {entry.timestampMs
                          ? new Date(entry.timestampMs).toLocaleString('pt-BR')
                          : 'agora'}
                      </span>
                    </div>
                    <div className="text-xs text-slate-200">{entry.detail}</div>
                    <div className="text-[10px] font-mono text-slate-500">{entry.adminEmail}</div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
