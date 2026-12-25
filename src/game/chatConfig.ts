// ============================================================================
// SISTEMA DE CHAT EM TEMPO REAL DENTRO DO JOGO — CONFIGURAÇÃO E MODERAÇÃO
// ============================================================================

export type ChatRoomType = 'city' | 'state' | 'general';

export const GAME_CHAT_CONFIG = {
  enabled: true,
  messageType: 'text' as const,
  realTime: true,

  chatRooms: {
    city: {
      enabled: true,
      name: 'Chat da Minha Cidade',
      matchBy: 'city' as const,
    },
    state: {
      enabled: true,
      name: 'Chat do Meu Estado',
      matchBy: 'state' as const,
    },
    general: {
      enabled: true,
      name: 'Chat Geral',
      matchBy: 'all_players' as const,
    },
  },

  features: {
    sendMessages: true,
    receiveMessagesInstantly: true,
    showPlayerName: true,
    showPlayerSkin: true,
    showOnlineStatus: true,
    messageHistory: true,
    timestamps: true,
    notifications: true,
    blockPlayers: true,
    reportMessages: true,
    moderation: true,
  },

  restrictions: {
    textOnly: true,
    maxMessageLength: 500,
    preventSpam: true,
    rateLimit: true,
    blockedUsersCannotSend: true,
  },
} as const;

export interface ChatRoomsMap {
  city: string;
  state: string;
  general: string;
}

export interface ChatProfileRecord {
  uid: string;
  displayName: string;
  city: string;
  citySlug: string;
  state: string;
  skinName: string;
  skinColor: string;
  skinId: string;
  online: boolean;
  lastSeenMs: number | null;
}

export interface ChatMessageRecord {
  id: string;
  playerId: string;
  playerName: string;
  playerSkinName: string;
  playerSkinColor: string;
  playerSkinId: string;
  message: string;
  chatRoom: string;
  roomType: ChatRoomType;
  city: string;
  citySlug: string;
  state: string;
  deleted: boolean;
  createdAtMs: number | null;
}

export interface ChatBlockRecord {
  blockedUid: string;
  blockedName: string;
  createdAtMs: number | null;
}

export interface ChatMuteRecord {
  targetUid: string;
  targetName: string;
  reason: string;
  active: boolean;
  mutedByUid: string;
  mutedUntilMs: number;
  updatedAtMs: number | null;
}

export interface ChatReportRecord {
  id: string;
  reporterUid: string;
  reporterName: string;
  messageId: string;
  chatRoom: string;
  reportedUid: string;
  reportedName: string;
  messageExcerpt: string;
  reason: string;
  status: 'open' | 'resolved' | 'dismissed';
  createdAtMs: number | null;
  updatedAtMs: number | null;
}

export interface PlayerChatIdentity {
  id: string;
  name: string;
  city: string;
  state: string;
  skinName: string;
  skinColor: string;
  skinId: string;
}

export function normalizeCitySlug(city: string): string {
  const slug = city
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return slug || 'brasil';
}

export function normalizeStateCode(state: string): string {
  const uf = state.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2);
  return uf.length === 2 ? uf : 'BR';
}

export function getPlayerChatRooms(player: { city: string; state: string }): ChatRoomsMap {
  const uf = normalizeStateCode(player.state);
  const citySlug = normalizeCitySlug(player.city);
  return {
    city: `city_${citySlug}_${uf}`,
    state: `state_${uf}`,
    general: 'general',
  };
}

export function formatChatRoomLabel(roomId: string): string {
  if (roomId === 'general') return 'Chat Geral';
  if (roomId.startsWith('state_')) {
    return `Estado ${roomId.slice(6)}`;
  }
  if (roomId.startsWith('city_')) {
    const body = roomId.slice(5);
    const lastIdx = body.lastIndexOf('_');
    if (lastIdx > 0) {
      const uf = body.slice(lastIdx + 1);
      const city = body
        .slice(0, lastIdx)
        .split('_')
        .map(w => (w ? w[0].toUpperCase() + w.slice(1) : ''))
        .join(' ');
      return `${city} (${uf})`;
    }
  }
  return roomId;
}

export function isMuteCurrentlyActive(mute: ChatMuteRecord | null): boolean {
  if (!mute || !mute.active) return false;
  if (mute.mutedUntilMs === 0) return true;
  return mute.mutedUntilMs > Date.now();
}

// ============================================================================
// Filtro automático contra ofensas, abuso, links suspeitos e spam
// ============================================================================

const BLOCKED_TERMS_PATTERN = new RegExp(
  '\\b(' +
    [
      'fdp',
      'filho da puta',
      'filha da puta',
      'arrombado',
      'arrombada',
      'desgracado',
      'desgracada',
      'desgraçado',
      'desgraçada',
      'vagabundo',
      'vagabunda',
      'otario',
      'otário',
      'imbecil',
      'idiota',
      'retardado',
      'retardada',
      'macaco',
      'lixo humano',
      'vai se foder',
      'vai tomar no cu',
      'vtnc',
      'vsf',
      'pqp',
      'caralho',
      'porra',
      'buceta',
      'piranha',
      'corno',
      'nazista',
      'hitler',
      'se mata',
      'suicida',
    ].join('|') +
    ')\\b',
  'i'
);

const SUSPICIOUS_LINK_PATTERN = /(https?:\/\/|www\.|bit\.ly|tinyurl|t\.me\/|discord\.gg\/|wa\.me\/)/i;
const REPEATED_CHAR_SPAM = /(.)\1{9,}/;

export interface SentMessageMemory {
  text: string;
  at: number;
}

export type ChatValidationResult =
  | { ok: true; text: string }
  | { ok: false; error: string };

export function validateAndFilterMessage(
  rawText: string,
  recentSent: SentMessageMemory[],
  now = Date.now()
): ChatValidationResult {
  const cleaned = rawText
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) {
    return { ok: false, error: 'Mensagem inválida. Digite algum texto.' };
  }

  if (cleaned.length > GAME_CHAT_CONFIG.restrictions.maxMessageLength) {
    return { ok: false, error: `Limite de ${GAME_CHAT_CONFIG.restrictions.maxMessageLength} caracteres.` };
  }

  if (BLOCKED_TERMS_PATTERN.test(cleaned)) {
    return {
      ok: false,
      error: 'Mensagem bloqueada pela moderação automática (linguagem ofensiva ou abusiva).',
    };
  }

  if (SUSPICIOUS_LINK_PATTERN.test(cleaned)) {
    return {
      ok: false,
      error: 'Links externos não são permitidos no chat tático (somente texto).',
    };
  }

  if (REPEATED_CHAR_SPAM.test(cleaned)) {
    return {
      ok: false,
      error: 'Mensagem identificada como spam por repetição excessiva de caracteres.',
    };
  }

  // Rate limit: mínimo 1.5s entre envios e no máximo 4 mensagens em 10s
  const last10s = recentSent.filter(item => now - item.at < 10_000);
  const mostRecent = last10s[last10s.length - 1];
  if (mostRecent && now - mostRecent.at < 1_500) {
    return {
      ok: false,
      error: 'Aguarde um instante antes de enviar outra mensagem.',
    };
  }
  if (last10s.length >= 4) {
    return {
      ok: false,
      error: 'Limite de velocidade atingido. Aguarde alguns segundos para enviar novamente.',
    };
  }

  // Prevenção de duplicata em sequência (spam)
  const normalizedLower = cleaned.toLowerCase();
  const duplicateRecent = last10s.some(item => item.text.toLowerCase() === normalizedLower);
  if (duplicateRecent) {
    return {
      ok: false,
      error: 'Evite repetir a mesma mensagem em sequência (anti-spam).',
    };
  }

  return { ok: true, text: cleaned };
}

export const CHAT_REPORT_REASONS = [
  'Ofensa ou assédio',
  'Spam ou flood',
  'Conteúdo impróprio',
] as const;
