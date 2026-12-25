import React, { useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Ban,
  ChevronDown,
  ChevronUp,
  Flag,
  Globe,
  LogIn,
  MapPin,
  MessageSquare,
  Send,
  Shield,
  ShieldAlert,
  Trash2,
  Users,
  VolumeX,
  X,
} from 'lucide-react';
import {
  blockChatPlayer,
  moderateDeleteChatMessage,
  reportChatMessage,
  sendChatMessage,
  setChatMute,
  setChatProfileOffline,
  subscribeChatMessages,
  subscribeMyChatBlocks,
  subscribeMyChatMute,
  subscribeOnlineChatProfiles,
  unblockChatPlayer,
  upsertChatProfile,
} from '../firebase';
import {
  CHAT_REPORT_REASONS,
  ChatBlockRecord,
  ChatMessageRecord,
  ChatMuteRecord,
  ChatProfileRecord,
  ChatRoomType,
  GAME_CHAT_CONFIG,
  SentMessageMemory,
  getPlayerChatRooms,
  isMuteCurrentlyActive,
  normalizeCitySlug,
  normalizeStateCode,
  validateAndFilterMessage,
} from '../game/chatConfig';

interface ChatDrawerProps {
  open: boolean;
  onClose: () => void;
  user: User | null;
  cityName: string;
  cityState: string;
  playerSkinName: string;
  playerSkinColor: string;
  playerSkinId: string;
  isAdminMasterUser: boolean;
  onSignIn: () => Promise<void>;
  onOpenAdminModeration?: () => void;
  onUnreadChange?: (count: number) => void;
}

function formatTime(ms: number | null): string {
  if (!ms) return '--:--';
  try {
    return new Date(ms).toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '--:--';
  }
}

function formatMuteUntil(mutedUntilMs: number): string {
  if (mutedUntilMs <= 0) return 'Permanente';
  try {
    return `até ${new Date(mutedUntilMs).toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })}`;
  } catch {
    return 'Temporário';
  }
}

export const ChatDrawer: React.FC<ChatDrawerProps> = ({
  open,
  onClose,
  user,
  cityName,
  cityState,
  playerSkinName,
  playerSkinColor,
  playerSkinId,
  isAdminMasterUser,
  onSignIn,
  onOpenAdminModeration,
  onUnreadChange,
}) => {
  const [roomType, setRoomType] = useState<ChatRoomType>('city');
  const [profileReadyKey, setProfileReadyKey] = useState<string>('');
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [onlineProfiles, setOnlineProfiles] = useState<ChatProfileRecord[]>([]);
  const [blocks, setBlocks] = useState<ChatBlockRecord[]>([]);
  const [myMute, setMyMute] = useState<ChatMuteRecord | null>(null);

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null);

  const [showOnlineList, setShowOnlineList] = useState(false);
  const [showBlockedList, setShowBlockedList] = useState(false);
  const [reportingMsgId, setReportingMsgId] = useState<string | null>(null);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  const recentSentRef = useRef<SentMessageMemory[]>([]);
  const lastReadAtRef = useRef<number>(Date.now());
  const seenIdsRef = useRef<Set<string>>(new Set());
  const openRef = useRef<boolean>(open);
  const scrollEndRef = useRef<HTMLDivElement>(null);

  openRef.current = open;

  const uf = useMemo(() => normalizeStateCode(cityState), [cityState]);
  const citySlug = useMemo(() => normalizeCitySlug(cityName), [cityName]);
  const rooms = useMemo(() => getPlayerChatRooms({ city: cityName, state: uf }), [cityName, uf]);
  const activeRoomId = rooms[roomType];
  const expectedProfileKey = user ? `${user.uid}|${citySlug}|${uf}` : '';

  const blockedUidSet = useMemo(() => new Set(blocks.map(b => b.blockedUid)), [blocks]);
  const onlineUidSet = useMemo(() => new Set(onlineProfiles.map(p => p.uid)), [onlineProfiles]);
  const isMuted = useMemo(() => isMuteCurrentlyActive(myMute), [myMute]);

  const playerDisplayName = useMemo(() => {
    if (!user) return 'Operador';
    return (user.displayName || 'Operador').trim().slice(0, 60) || 'Operador';
  }, [user]);

  // 1. Synchronize player's server-side chat profile BEFORE subscribing to city/state rooms
  useEffect(() => {
    if (!user) {
      setProfileReadyKey('');
      setMessages([]);
      setOnlineProfiles([]);
      setBlocks([]);
      setMyMute(null);
      onUnreadChange?.(0);
      return;
    }

    let cancelled = false;
    void upsertChatProfile(user, {
      displayName: playerDisplayName,
      city: cityName,
      state: uf,
      skinName: playerSkinName,
      skinColor: playerSkinColor,
      skinId: playerSkinId,
      online: true,
    })
      .then(() => {
        if (!cancelled) {
          setProfileReadyKey(expectedProfileKey);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFeedback({ kind: 'error', text: 'Não foi possível sincronizar seu perfil no chat.' });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    user,
    playerDisplayName,
    cityName,
    uf,
    playerSkinName,
    playerSkinColor,
    playerSkinId,
    expectedProfileKey,
    onUnreadChange,
  ]);

  // Best-effort offline update on page unload
  useEffect(() => {
    if (!user) return;
    const handleUnload = () => {
      void setChatProfileOffline(user);
    };
    window.addEventListener('beforeunload', handleUnload);
    return () => {
      window.removeEventListener('beforeunload', handleUnload);
    };
  }, [user]);

  // 2. Subscribe to personal block list & mute status when signed in
  useEffect(() => {
    if (!user) return;
    const unsubBlocks = subscribeMyChatBlocks(user.uid, setBlocks);
    const unsubMute = subscribeMyChatMute(user.uid, setMyMute);
    return () => {
      unsubBlocks();
      unsubMute();
    };
  }, [user]);

  // 3. Subscribe to online profiles while chat drawer is open
  useEffect(() => {
    if (!user || !open) return;
    const unsub = subscribeOnlineChatProfiles(setOnlineProfiles);
    return () => unsub();
  }, [user, open]);

  // 4. Subscribe to real-time messages for the active room once profile matches room scope
  const roomAccessible =
    Boolean(user) &&
    (roomType === 'general' || isAdminMasterUser || profileReadyKey === expectedProfileKey);

  useEffect(() => {
    if (!user || !roomAccessible) {
      setMessages([]);
      return;
    }

    let initialBatch = true;
    const unsub = subscribeChatMessages(
      activeRoomId,
      list => {
        setMessages(list);
        if (initialBatch) {
          initialBatch = false;
          for (const m of list) seenIdsRef.current.add(m.id);
          return;
        }
        if (openRef.current) {
          for (const m of list) seenIdsRef.current.add(m.id);
          lastReadAtRef.current = Date.now();
          onUnreadChange?.(0);
        } else {
          let newCount = 0;
          for (const m of list) {
            if (
              !seenIdsRef.current.has(m.id) &&
              m.playerId !== user.uid &&
              !blockedUidSet.has(m.playerId) &&
              !m.deleted
            ) {
              newCount += 1;
            }
          }
          if (newCount > 0) {
            onUnreadChange?.(newCount);
          }
        }
      },
      () => {
        setFeedback({
          kind: 'error',
          text: 'Acesso à sala indisponível no momento. Verifique sua conexão.',
        });
      }
    );

    return () => unsub();
  }, [user, roomAccessible, activeRoomId, blockedUidSet, onUnreadChange]);

  // Reset unread count when opening drawer
  useEffect(() => {
    if (open) {
      lastReadAtRef.current = Date.now();
      for (const m of messages) seenIdsRef.current.add(m.id);
      onUnreadChange?.(0);
    }
  }, [open, messages, onUnreadChange]);

  // Auto-scroll to newest message when drawer is open
  useEffect(() => {
    if (!open) return;
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [open, messages.length, roomType]);

  // Filter online players relevant to the current room tab
  const scopedOnlineProfiles = useMemo(() => {
    if (roomType === 'city') {
      return onlineProfiles.filter(p => p.state === uf && p.citySlug === citySlug);
    }
    if (roomType === 'state') {
      return onlineProfiles.filter(p => p.state === uf);
    }
    return onlineProfiles;
  }, [onlineProfiles, roomType, uf, citySlug]);

  const visibleMessages = useMemo(
    () => messages.filter(m => !blockedUidSet.has(m.playerId)),
    [messages, blockedUidSet]
  );

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!user || sending) return;
    setFeedback(null);

    if (isMuted) {
      setFeedback({
        kind: 'error',
        text: `Seu envio está silenciado (${formatMuteUntil(myMute?.mutedUntilMs ?? 0)}).`,
      });
      return;
    }

    const check = validateAndFilterMessage(draft, recentSentRef.current);
    if (!check.ok) {
      setFeedback({ kind: 'error', text: check.error });
      return;
    }

    setSending(true);
    try {
      await sendChatMessage(
        user,
        {
          id: user.uid,
          name: playerDisplayName,
          city: cityName,
          state: uf,
          skinName: playerSkinName,
          skinColor: playerSkinColor,
          skinId: playerSkinId,
        },
        check.text,
        roomType
      );
      const now = Date.now();
      recentSentRef.current = [
        ...recentSentRef.current.filter(item => now - item.at < 15_000),
        { text: check.text, at: now },
      ];
      setDraft('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Falha ao enviar mensagem.';
      setFeedback({
        kind: 'error',
        text: msg.includes('PERMISSION_DENIED') || msg.includes('Missing or insufficient permissions')
          ? 'Envio bloqueado pelas regras de segurança ou moderação.'
          : msg,
      });
    } finally {
      setSending(false);
    }
  }

  async function handleBlock(targetUid: string, targetName: string) {
    if (!user) return;
    setBusyActionId(`block_${targetUid}`);
    setFeedback(null);
    try {
      await blockChatPlayer(user, targetUid, targetName);
      setFeedback({ kind: 'ok', text: `${targetName} foi bloqueado no seu chat.` });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Erro ao bloquear jogador.',
      });
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleUnblock(targetUid: string) {
    if (!user) return;
    setBusyActionId(`unblock_${targetUid}`);
    try {
      await unblockChatPlayer(user, targetUid);
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleReport(msg: ChatMessageRecord, reason: string) {
    if (!user) return;
    setBusyActionId(`report_${msg.id}`);
    setFeedback(null);
    try {
      await reportChatMessage(user, playerDisplayName, msg, reason);
      setReportingMsgId(null);
      setFeedback({ kind: 'ok', text: 'Denúncia enviada ao Admin Master para moderação.' });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Erro ao registrar denúncia.',
      });
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleAdminDelete(msg: ChatMessageRecord) {
    if (!user || !isAdminMasterUser) return;
    setBusyActionId(`del_${msg.id}`);
    setFeedback(null);
    try {
      await moderateDeleteChatMessage(user, msg.chatRoom, msg.id);
      setFeedback({ kind: 'ok', text: 'Mensagem removida pela moderação Master.' });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Erro ao apagar mensagem.',
      });
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleAdminMute24h(msg: ChatMessageRecord) {
    if (!user || !isAdminMasterUser) return;
    setBusyActionId(`mute_${msg.id}`);
    setFeedback(null);
    try {
      await setChatMute(user, msg.playerId, msg.playerName, 'Moderação rápida no chat (24h)', 24);
      setFeedback({ kind: 'ok', text: `${msg.playerName} silenciado por 24 horas.` });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Erro ao silenciar jogador.',
      });
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleGoogleLogin() {
    setSigningIn(true);
    setFeedback(null);
    try {
      await onSignIn();
    } catch {
      setFeedback({ kind: 'error', text: 'Não foi possível entrar com Google.' });
    } finally {
      setSigningIn(false);
    }
  }

  if (!open) return null;

  return (
    <aside
      aria-label="Chat tático em tempo real"
      className="fixed top-14 right-4 z-30 w-[372px] max-w-[94vw] h-[540px] max-h-[80vh] rounded-xl bg-[#0d1117]/95 backdrop-blur-md border border-slate-700/80 shadow-2xl flex flex-col overflow-hidden text-slate-100"
    >
      {/* Header */}
      <div className="px-3.5 py-2.5 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <MessageSquare className="w-4 h-4 text-sky-400 shrink-0" />
          <div className="min-w-0">
            <h2 className="text-[12px] font-black tracking-wider uppercase text-slate-100 truncate">
              Chat da Operação
            </h2>
            <p className="text-[10px] text-slate-400 truncate">
              {cityName}, {uf} · Tempo Real
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {user && (
            <button
              type="button"
              onClick={() => {
                setShowOnlineList(v => !v);
                setShowBlockedList(false);
              }}
              className={`h-7 px-2 rounded-md border text-[10px] font-bold flex items-center gap-1 transition-colors cursor-pointer ${
                showOnlineList
                  ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                  : 'bg-slate-800/80 border-slate-700 text-slate-300 hover:bg-slate-800'
              }`}
              title="Jogadores online nesta sala"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              <Users className="w-3 h-3" />
              <span>{scopedOnlineProfiles.length}</span>
              {showOnlineList ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>
          )}

          {user && (
            <button
              type="button"
              onClick={() => {
                setShowBlockedList(v => !v);
                setShowOnlineList(false);
              }}
              className={`h-7 px-2 rounded-md border text-[10px] font-bold flex items-center gap-1 transition-colors cursor-pointer ${
                showBlockedList
                  ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                  : 'bg-slate-800/80 border-slate-700 text-slate-300 hover:bg-slate-800'
              }`}
              title="Jogadores bloqueados"
            >
              <Ban className="w-3 h-3" />
              <span>{blocks.length}</span>
            </button>
          )}

          {isAdminMasterUser && onOpenAdminModeration && (
            <button
              type="button"
              onClick={onOpenAdminModeration}
              className="h-7 px-2 rounded-md bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-[10px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
              title="Abrir painel de moderação Admin Master"
            >
              <ShieldAlert className="w-3 h-3" />
              <span>Mod</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar chat"
            className="w-7 h-7 rounded-md bg-slate-800/80 hover:bg-slate-700 border border-slate-700 text-slate-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Automatic Room Selector Tabs */}
      <div className="grid grid-cols-3 gap-1 p-1.5 bg-slate-900/90 border-b border-slate-800 shrink-0">
        {(
          [
            {
              key: 'city' as ChatRoomType,
              label: 'Cidade',
              sub: cityName,
              icon: <MapPin className="w-3 h-3 shrink-0" />,
            },
            {
              key: 'state' as ChatRoomType,
              label: 'Estado',
              sub: uf,
              icon: <Shield className="w-3 h-3 shrink-0" />,
            },
            {
              key: 'general' as ChatRoomType,
              label: 'Geral',
              sub: 'Brasil',
              icon: <Globe className="w-3 h-3 shrink-0" />,
            },
          ] as const
        ).map(tab => {
          const active = roomType === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                setRoomType(tab.key);
                setReportingMsgId(null);
                setFeedback(null);
              }}
              className={`px-2 py-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                active
                  ? 'bg-sky-500/20 border-sky-500/50 text-sky-200'
                  : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider">
                {tab.icon}
                <span>{tab.label}</span>
              </div>
              <div className="text-[10px] text-slate-400 truncate mt-0.5">{tab.sub}</div>
            </button>
          );
        })}
      </div>

      {/* Expandable Online Players Strip */}
      {user && showOnlineList && (
        <div className="px-3 py-2 bg-slate-900/95 border-b border-slate-800 max-h-36 overflow-y-auto shrink-0">
          <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 mb-1.5">
            Online em {GAME_CHAT_CONFIG.chatRooms[roomType].name} ({scopedOnlineProfiles.length})
          </div>
          {scopedOnlineProfiles.length === 0 ? (
            <p className="text-[11px] text-slate-400">Nenhum outro operador online nesta sala.</p>
          ) : (
            <div className="space-y-1">
              {scopedOnlineProfiles.map(p => (
                <div
                  key={p.uid}
                  className="flex items-center justify-between gap-2 text-[11px] py-0.5"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                    <span className="font-semibold text-slate-200 truncate">
                      {p.displayName}
                      {p.uid === user.uid ? ' (Você)' : ''}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[9px] text-slate-300">
                      <svg width="8" height="8" aria-hidden="true">
                        <circle cx="4" cy="4" r="4" fill={p.skinColor} />
                      </svg>
                      <span className="max-w-[78px] truncate">{p.skinName}</span>
                    </span>
                    <span className="text-[10px] text-slate-500">{p.state}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Expandable Blocked Players List */}
      {user && showBlockedList && (
        <div className="px-3 py-2 bg-slate-900/95 border-b border-slate-800 max-h-36 overflow-y-auto shrink-0">
          <div className="text-[10px] font-bold uppercase tracking-wider text-amber-400 mb-1.5">
            Jogadores Bloqueados ({blocks.length})
          </div>
          {blocks.length === 0 ? (
            <p className="text-[11px] text-slate-400">Você não bloqueou nenhum jogador.</p>
          ) : (
            <div className="space-y-1">
              {blocks.map(b => (
                <div
                  key={b.blockedUid}
                  className="flex items-center justify-between gap-2 text-[11px] py-0.5"
                >
                  <span className="text-slate-200 truncate">{b.blockedName}</span>
                  <button
                    type="button"
                    disabled={busyActionId === `unblock_${b.blockedUid}`}
                    onClick={() => void handleUnblock(b.blockedUid)}
                    className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[10px] font-semibold text-slate-200 cursor-pointer"
                  >
                    Desbloquear
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main Message Feed or Auth Gate */}
      {!user ? (
        <div className="flex-1 p-5 flex flex-col items-center justify-center text-center gap-3">
          <div className="w-11 h-11 rounded-full bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
            <MessageSquare className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-100">Chat em Tempo Real</h3>
            <p className="text-xs text-slate-400 mt-1 max-w-[260px]">
              Entre com sua conta Google para conversar nas salas da sua cidade ({cityName}), do seu
              estado ({uf}) e no Chat Geral.
            </p>
          </div>
          <button
            type="button"
            disabled={signingIn}
            onClick={() => void handleGoogleLogin()}
            className="mt-1 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>{signingIn ? 'Conectando...' : 'Entrar com Google'}</span>
          </button>
        </div>
      ) : (
        <>
          {/* Player Identity Ribbon */}
          <div className="px-3 py-1.5 bg-slate-950/60 border-b border-slate-800/80 flex items-center justify-between gap-2 text-[10px] text-slate-400 shrink-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
              <span className="text-slate-200 font-semibold truncate">{playerDisplayName}</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <svg width="8" height="8" aria-hidden="true">
                <circle cx="4" cy="4" r="4" fill={playerSkinColor} />
              </svg>
              <span className="text-slate-300 max-w-[130px] truncate">{playerSkinName}</span>
            </div>
          </div>

          {/* Messages List */}
          <div className="flex-1 overflow-y-auto px-3 py-2.5 space-y-2">
            {!roomAccessible ? (
              <div className="text-center py-8 text-xs text-slate-400">
                Sincronizando acesso à sala {GAME_CHAT_CONFIG.chatRooms[roomType].name}...
              </div>
            ) : visibleMessages.length === 0 ? (
              <div className="text-center py-10 px-4">
                <p className="text-xs font-semibold text-slate-300">
                  Nenhuma mensagem em {GAME_CHAT_CONFIG.chatRooms[roomType].name}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Inicie a coordenação tática com outros operadores da região.
                </p>
              </div>
            ) : (
              visibleMessages.map(msg => {
                const isMine = msg.playerId === user.uid;
                const authorOnline = onlineUidSet.has(msg.playerId) || isMine;
                const isReporting = reportingMsgId === msg.id;

                return (
                  <div
                    key={msg.id}
                    className={`rounded-lg border px-2.5 py-2 transition-colors ${
                      isMine
                        ? 'bg-sky-950/40 border-sky-800/60'
                        : 'bg-slate-900/75 border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            authorOnline ? 'bg-emerald-400' : 'bg-slate-600'
                          }`}
                          title={authorOnline ? 'Online' : 'Offline'}
                        />
                        <span className="text-[11px] font-bold text-slate-100 truncate">
                          {msg.playerName}
                        </span>
                        <span
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-950/80 border border-slate-700/70 text-[9px] text-slate-300 shrink-0"
                          title={`Skin: ${msg.playerSkinName}`}
                        >
                          <svg width="7" height="7" aria-hidden="true">
                            <circle cx="3.5" cy="3.5" r="3.5" fill={msg.playerSkinColor} />
                          </svg>
                          <span className="max-w-[74px] truncate">{msg.playerSkinName}</span>
                        </span>
                      </div>
                      <span className="text-[10px] font-mono text-slate-500 shrink-0">
                        {formatTime(msg.createdAtMs)}
                      </span>
                    </div>

                    {roomType !== 'city' && (
                      <div className="text-[9px] text-slate-500 mt-0.5">
                        {msg.city} / {msg.state}
                      </div>
                    )}

                    <p
                      className={`text-[12px] leading-snug mt-1 break-words ${
                        msg.deleted ? 'italic text-slate-500' : 'text-slate-200'
                      }`}
                    >
                      {msg.message}
                    </p>

                    {!msg.deleted && (!isMine || isAdminMasterUser) && (
                      <div className="mt-1.5 pt-1 border-t border-slate-800/70 flex items-center justify-end gap-2">
                        {!isMine && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                setReportingMsgId(prev => (prev === msg.id ? null : msg.id))
                              }
                              className="text-[10px] text-slate-400 hover:text-amber-300 flex items-center gap-1 cursor-pointer"
                            >
                              <Flag className="w-2.5 h-2.5" />
                              <span>Denunciar</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyActionId === `block_${msg.playerId}`}
                              onClick={() => void handleBlock(msg.playerId, msg.playerName)}
                              className="text-[10px] text-slate-400 hover:text-rose-300 flex items-center gap-1 cursor-pointer"
                            >
                              <Ban className="w-2.5 h-2.5" />
                              <span>Bloquear</span>
                            </button>
                          </>
                        )}

                        {isAdminMasterUser && (
                          <>
                            <button
                              type="button"
                              disabled={busyActionId === `del_${msg.id}`}
                              onClick={() => void handleAdminDelete(msg)}
                              className="text-[10px] text-amber-400 hover:text-amber-200 flex items-center gap-1 cursor-pointer"
                              title="Remover mensagem (Admin Master)"
                            >
                              <Trash2 className="w-2.5 h-2.5" />
                              <span>Apagar</span>
                            </button>
                            {!isMine && (
                              <button
                                type="button"
                                disabled={busyActionId === `mute_${msg.id}`}
                                onClick={() => void handleAdminMute24h(msg)}
                                className="text-[10px] text-rose-400 hover:text-rose-200 flex items-center gap-1 cursor-pointer"
                                title="Silenciar jogador por 24h (Admin Master)"
                              >
                                <VolumeX className="w-2.5 h-2.5" />
                                <span>Silenciar 24h</span>
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    )}

                    {isReporting && (
                      <div className="mt-2 p-2 rounded-md bg-slate-950/90 border border-amber-500/40 space-y-1.5">
                        <div className="text-[10px] font-bold text-amber-300">
                          Motivo da denúncia:
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {CHAT_REPORT_REASONS.map(reason => (
                            <button
                              key={reason}
                              type="button"
                              disabled={busyActionId === `report_${msg.id}`}
                              onClick={() => void handleReport(msg, reason)}
                              className="px-2 py-1 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-[10px] font-semibold text-amber-200 cursor-pointer"
                            >
                              {reason}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => setReportingMsgId(null)}
                            className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[10px] text-slate-300 cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
            <div ref={scrollEndRef} />
          </div>

          {/* Moderation / Validation Feedback */}
          {feedback && (
            <div
              role="alert"
              className={`mx-3 mb-2 px-2.5 py-1.5 rounded-md border text-[11px] font-medium ${
                feedback.kind === 'error'
                  ? 'bg-rose-950/80 border-rose-700/70 text-rose-200'
                  : 'bg-emerald-950/80 border-emerald-700/70 text-emerald-200'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* Mute Warning or Text-Only Composer */}
          {isMuted && myMute ? (
            <div className="px-3 py-2.5 bg-rose-950/60 border-t border-rose-800/70 text-[11px] text-rose-200 shrink-0">
              <div className="font-bold flex items-center gap-1.5">
                <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                <span>Envio silenciado ({formatMuteUntil(myMute.mutedUntilMs)})</span>
              </div>
              <p className="text-[10px] text-rose-300/80 mt-0.5">Motivo: {myMute.reason}</p>
            </div>
          ) : (
            <form
              onSubmit={e => void handleSend(e)}
              className="p-2.5 bg-slate-950/90 border-t border-slate-800 shrink-0"
            >
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={draft}
                  onChange={e => setDraft(e.target.value)}
                  maxLength={GAME_CHAT_CONFIG.restrictions.maxMessageLength}
                  disabled={sending || !roomAccessible}
                  placeholder={`Mensagem em ${GAME_CHAT_CONFIG.chatRooms[roomType].name}...`}
                  aria-label="Escrever mensagem no chat"
                  className="flex-1 h-9 px-3 rounded-lg bg-slate-900 border border-slate-700 focus:border-sky-500 focus:outline-none text-xs text-slate-100 placeholder:text-slate-500"
                />
                <button
                  type="submit"
                  disabled={sending || !roomAccessible || !draft.trim()}
                  aria-label="Enviar mensagem"
                  className="h-9 px-3 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500">
                <span>Somente texto · Filtro anti-spam e ofensas ativo</span>
                <span className="font-mono">
                  {draft.length}/{GAME_CHAT_CONFIG.restrictions.maxMessageLength}
                </span>
              </div>
            </form>
          )}
        </>
      )}
    </aside>
  );
};
