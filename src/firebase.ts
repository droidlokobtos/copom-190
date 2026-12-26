import { initializeApp } from 'firebase/app';
import { GoogleAuthProvider, User, getAuth } from 'firebase/auth';
import {
  Timestamp,
  Unsubscribe,
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { CITY_PRESETS, CityPreset, makeCustomPreset } from './game/cities';
import { Game } from './game/engine';
import {
  AdminActionLogRecord,
  DEFAULT_MASTER_SETTINGS,
  MAX_STATE_SKIN_DATA_URI_LENGTH,
  MasterSettings,
  StateSkinRecord,
  isAdminMaster,
} from './game/adminConfig';
import {
  ChatBlockRecord,
  ChatMessageRecord,
  ChatMuteRecord,
  ChatProfileRecord,
  ChatReportRecord,
  ChatRoomType,
  GAME_CHAT_CONFIG,
  PlayerChatIdentity,
  getPlayerChatRooms,
  isMuteCurrentlyActive,
  normalizeCitySlug,
  normalizeStateCode,
} from './game/chatConfig';
import {
  DEFAULT_EMERGENCY_CONFIG,
  EmergencySystemConfig,
} from './game/emergencySystem';
import {
  CustomizationType,
  MAX_VEHICLE_SKIN_URL_LENGTH,
  SKIN_ORGANIZATIONS,
  SkinCategory,
  SkinOrganization,
  VehicleSkin,
  resolveSkinCategory,
} from './game/vehicleSkins';

export const app = initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map(provider => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export interface CloudGameSnapshot {
  preset: CityPreset;
  game: Game;
  cityControl: number;
  fastResolvedCount: number;
  endlessMode: boolean;
  skinId?: string;
  skinMandatory?: boolean;
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map(item => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      return value;
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

function sanitizeStateCode(raw: string): string {
  const cleaned = raw.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2);
  return cleaned.length === 2 ? cleaned : 'BR';
}

function sanitizeSafeId(raw: string, fallback: string, maxLen = 64): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, maxLen);
  return cleaned.length >= 1 ? cleaned : fallback;
}

function sanitizeGameForCloud(g: Game): Game {
  const bases = g.bases.slice(0, 60).map(b =>
    stripUndefined({
      id: b.id,
      agency: b.agency,
      pos: [Number(b.pos[0]), Number(b.pos[1])] as [number, number],
      name: b.name ? b.name.slice(0, 100) : undefined,
    })
  );

  const vehicles = g.vehicles.slice(0, 240).map(v => {
    const cleanSkin =
      v.skin && !v.skin.startsWith('data:') && v.skin.length <= 64 ? v.skin : undefined;
    return stripUndefined({
      id: v.id,
      agency: v.agency,
      base: v.base,
      pos: [Number(v.pos[0]), Number(v.pos[1])] as [number, number],
      status: v.status,
      fuel: v.fuel,
      km: v.km,
      skin: cleanSkin,
      vehicleType: v.vehicleType ? v.vehicleType.slice(0, 80) : undefined,
      school: v.school,
      until: v.until,
      call: v.call,
      dest: v.dest ? ([Number(v.dest[0]), Number(v.dest[1])] as [number, number]) : undefined,
      members: v.members?.slice(0, 5),
      permissions: v.permissions?.slice(0, 8),
      history: v.history?.slice(0, 20),
      // Omit v.path: deterministically recomputed on load to stay compact and quota-efficient
    });
  });

  const calls = g.calls.slice(-200).map(c =>
    stripUndefined({
      id: c.id,
      title: c.title.slice(0, 120),
      street: c.street.slice(0, 120),
      pos: [Number(c.pos[0]), Number(c.pos[1])] as [number, number],
      priority: c.priority,
      needs: c.needs.slice(0, 7),
      work: Number(c.work),
      done: Boolean(c.done),
      openedAt: Number(c.openedAt),
      displaced: c.displaced,
      checked: c.checked,
      arrivedAt: c.arrivedAt,
      denied: c.denied,
      lost: c.lost,
      request: c.request,
      supportHistory: c.supportHistory?.slice(-15),
      requiresInvestigation: c.requiresInvestigation,
      investigationId: c.investigationId,
      eagleDeployed: c.eagleDeployed,
    })
  );

  const places = g.places
    ? g.places.slice(0, 40).map(p =>
        stripUndefined({
          id: p.id,
          kind: p.kind,
          name: p.name.slice(0, 100),
          pos: [Number(p.pos[0]), Number(p.pos[1])] as [number, number],
          capacity: Number(p.capacity),
          free: Number(p.free),
          shelter: p.shelter,
        })
      )
    : undefined;

  const ledger = g.ledger
    ? g.ledger.slice(0, 40).map(e => ({
        text: e.text.slice(0, 120),
        value: Number(e.value),
      }))
    : undefined;

  const investigations = g.investigations
    ? g.investigations.slice(0, 60).map(inv =>
        stripUndefined({
          ...inv,
          notes: inv.notes.slice(0, 800),
          report: inv.report.slice(0, 1200),
          timeline: inv.timeline.slice(-12),
        })
      )
    : undefined;

  const eagleDeployments = g.eagleDeployments ? g.eagleDeployments.slice(0, 50) : undefined;
  const eagleBasePos = g.eagleBasePos
    ? ([Number(g.eagleBasePos[0]), Number(g.eagleBasePos[1])] as [number, number])
    : undefined;
  const eagleBaseName = g.eagleBaseName ? g.eagleBaseName.slice(0, 100) : undefined;

  const log = g.log.slice(0, 40).map(line => String(line).slice(0, 240));

  const cleanUf = g.uf ? g.uf.replace(/[^a-zA-Z]/g, '').slice(0, 4).toLowerCase() : undefined;

  return stripUndefined({
    city: g.city.slice(0, 80) || 'Brasil',
    uf: cleanUf,
    center: [Number(g.center[0]), Number(g.center[1])] as [number, number],
    time: Math.max(0, Number(g.time)),
    nextCallAt: Math.max(0, Number(g.nextCallAt)),
    money: Number(g.money),
    resolved: Math.max(0, Math.floor(Number(g.resolved))),
    seq: Math.max(0, Math.floor(Number(g.seq))),
    places,
    floodUntil: g.floodUntil !== undefined ? Math.max(0, Number(g.floodUntil)) : undefined,
    nextBill: g.nextBill !== undefined ? Math.max(0, Number(g.nextBill)) : undefined,
    ledger,
    pendingFlood:
      g.pendingFlood !== undefined
        ? Math.max(0, Math.min(20, Math.floor(Number(g.pendingFlood))))
        : undefined,
    investigations,
    eagleDeployments,
    eagleBasePos,
    eagleBaseName,
    bases,
    vehicles,
    calls,
    log,
  });
}

export async function saveGameToCloud(uid: string, snapshot: CloudGameSnapshot): Promise<void> {
  const path = `saves/${uid}`;
  const saveRef = doc(db, 'saves', uid);

  let exists = false;
  try {
    const existingSnap = await getDoc(saveRef);
    exists = existingSnap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  const cleanSkinId =
    snapshot.skinId !== undefined ? snapshot.skinId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) : undefined;

  const updatableFields = {
    ...stripUndefined({
      cityId: snapshot.preset.id.slice(0, 80),
      cityName: snapshot.preset.name.slice(0, 80) || snapshot.game.city.slice(0, 80),
      cityState: sanitizeStateCode(snapshot.preset.state),
      cityRegion: snapshot.preset.region.slice(0, 80),
      cityDescription: snapshot.preset.description.slice(0, 200),
      cityCenter: [Number(snapshot.preset.center[0]), Number(snapshot.preset.center[1])],
      cityControl: Math.max(0, Math.min(100, Number(snapshot.cityControl))),
      fastResolvedCount: Math.max(0, Math.floor(Number(snapshot.fastResolvedCount))),
      endlessMode: Boolean(snapshot.endlessMode),
      skinId: cleanSkinId,
      skinMandatory: snapshot.skinMandatory !== undefined ? Boolean(snapshot.skinMandatory) : undefined,
      game: sanitizeGameForCloud(snapshot.game),
    }),
    updatedAt: serverTimestamp(),
  };

  if (exists) {
    try {
      await updateDoc(saveRef, updatableFields);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  } else {
    try {
      await setDoc(saveRef, {
        ownerId: uid,
        ...updatableFields,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }
}

export async function loadGameFromCloud(uid: string): Promise<CloudGameSnapshot | null> {
  const path = `saves/${uid}`;
  const saveRef = doc(db, 'saves', uid);

  let snap;
  try {
    snap = await getDoc(saveRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!snap.exists()) return null;
  const data = snap.data();
  const game = data.game as Game | undefined;
  if (!game || !Array.isArray(game.bases) || !Array.isArray(game.vehicles)) {
    return null;
  }

  const cityId = typeof data.cityId === 'string' ? data.cityId : 'sp';
  const knownPreset = CITY_PRESETS.find(c => c.id === cityId);
  const centerArr =
    Array.isArray(data.cityCenter) && data.cityCenter.length === 2
      ? ([Number(data.cityCenter[0]), Number(data.cityCenter[1])] as [number, number])
      : game.center;

  const cityName = typeof data.cityName === 'string' && data.cityName ? data.cityName : game.city;
  const cityState = typeof data.cityState === 'string' && data.cityState ? data.cityState : 'BR';
  const preset: CityPreset = knownPreset ?? {
    ...makeCustomPreset(cityName, cityState, centerArr),
    id: cityId,
    region: typeof data.cityRegion === 'string' ? data.cityRegion : 'Brasil',
    description:
      typeof data.cityDescription === 'string'
        ? data.cityDescription
        : `Operação salva na nuvem para ${game.city}.`,
  };

  return {
    preset,
    game,
    cityControl: typeof data.cityControl === 'number' ? data.cityControl : 100,
    fastResolvedCount: typeof data.fastResolvedCount === 'number' ? data.fastResolvedCount : 0,
    endlessMode: Boolean(data.endlessMode),
    skinId: typeof data.skinId === 'string' ? data.skinId : undefined,
    skinMandatory: typeof data.skinMandatory === 'boolean' ? data.skinMandatory : undefined,
  };
}

// ============================================================================
// Admin Master Global Settings, Mandatory State Skins & Immutable Audit Log
// ============================================================================

export async function loadMasterSettings(): Promise<MasterSettings> {
  const path = 'masterSettings/global';
  try {
    const snap = await getDoc(doc(db, 'masterSettings', 'global'));
    if (!snap.exists()) {
      return { ...DEFAULT_MASTER_SETTINGS };
    }
    const d = snap.data();
    return {
      mandatorySkin:
        typeof d.mandatorySkin === 'boolean' ? d.mandatorySkin : DEFAULT_MASTER_SETTINGS.mandatorySkin,
      automaticSkinAssignment:
        typeof d.automaticSkinAssignment === 'boolean'
          ? d.automaticSkinAssignment
          : DEFAULT_MASTER_SETTINGS.automaticSkinAssignment,
      playerCanChangeSkin:
        typeof d.playerCanChangeSkin === 'boolean'
          ? d.playerCanChangeSkin
          : DEFAULT_MASTER_SETTINGS.playerCanChangeSkin,
      playerCanRemoveSkin:
        typeof d.playerCanRemoveSkin === 'boolean'
          ? d.playerCanRemoveSkin
          : DEFAULT_MASTER_SETTINGS.playerCanRemoveSkin,
      adminMasterOnly:
        typeof d.adminMasterOnly === 'boolean'
          ? d.adminMasterOnly
          : DEFAULT_MASTER_SETTINGS.adminMasterOnly,
      requireSkinForEveryState:
        typeof d.requireSkinForEveryState === 'boolean'
          ? d.requireSkinForEveryState
          : DEFAULT_MASTER_SETTINGS.requireSkinForEveryState,
      startingMoney:
        typeof d.startingMoney === 'number' && Number.isFinite(d.startingMoney)
          ? Math.max(50000, Math.min(10000000, Math.round(d.startingMoney)))
          : DEFAULT_MASTER_SETTINGS.startingMoney,
      shiftTarget:
        typeof d.shiftTarget === 'number' && Number.isFinite(d.shiftTarget)
          ? Math.max(5, Math.min(200, Math.round(d.shiftTarget)))
          : DEFAULT_MASTER_SETTINGS.shiftTarget,
    };
  } catch (error) {
    console.warn('Falha ao ler configurações globais, usando padrão:', error);
    return { ...DEFAULT_MASTER_SETTINGS };
  }
}

export async function logAdminAction(
  user: User | null,
  action: string,
  detail: string
): Promise<void> {
  if (!user || !isAdminMaster(user)) {
    throw new Error('Acesso não autorizado.');
  }
  const cleanAction = action.toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 80) || 'ADMIN_ACTION';
  const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `adminLogs/${logId}`;
  try {
    await setDoc(doc(db, 'adminLogs', logId), {
      adminUid: user.uid,
      adminEmail: (user.email ?? '').slice(0, 120),
      action: cleanAction,
      detail: detail.slice(0, 200),
      timestamp: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateMasterSettings(
  user: User | null,
  settings: MasterSettings
): Promise<{ success: true }> {
  if (!user || !isAdminMaster(user)) {
    throw new Error('Acesso não autorizado.');
  }

  const path = 'masterSettings/global';
  const ref = doc(db, 'masterSettings', 'global');
  const payload = {
    mandatorySkin: Boolean(settings.mandatorySkin),
    automaticSkinAssignment: Boolean(settings.automaticSkinAssignment),
    playerCanChangeSkin: Boolean(settings.playerCanChangeSkin),
    playerCanRemoveSkin: Boolean(settings.playerCanRemoveSkin),
    adminMasterOnly: Boolean(settings.adminMasterOnly),
    requireSkinForEveryState: Boolean(settings.requireSkinForEveryState),
    startingMoney: Math.max(50000, Math.min(10000000, Math.round(Number(settings.startingMoney) || 300000))),
    shiftTarget: Math.max(5, Math.min(200, Math.round(Number(settings.shiftTarget) || 20))),
    updatedByUid: user.uid,
    updatedAt: serverTimestamp(),
  };

  let exists = false;
  try {
    const snap = await getDoc(ref);
    exists = snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  try {
    if (exists) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, exists ? OperationType.UPDATE : OperationType.CREATE, path);
  }

  await logAdminAction(
    user,
    'UPDATE_MASTER_SETTINGS',
    `Obrigatória:${payload.mandatorySkin ? 'SIM' : 'NÃO'} · Verba:R$${payload.startingMoney} · Meta:${payload.shiftTarget}`
  );

  return { success: true };
}

export async function getStateSkin(stateCode: string): Promise<StateSkinRecord | null> {
  const uf = sanitizeStateCode(stateCode);
  if (!/^[A-Z]{2}$/.test(uf) || uf === 'BR') return null;

  const path = `stateSkins/${uf}`;
  try {
    const snap = await getDoc(doc(db, 'stateSkins', uf));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      id: typeof d.id === 'string' ? d.id : `skin_${uf}`,
      state: uf,
      name: typeof d.name === 'string' ? d.name : `Skin Oficial ${uf}`,
      active: Boolean(d.active),
      preset: typeof d.preset === 'string' ? d.preset : '',
      imageData: typeof d.imageData === 'string' ? d.imageData : '',
    };
  } catch (error) {
    console.warn(`Falha ao consultar skin oficial de ${uf}:`, error);
    return null;
  }
}

export async function assignMandatorySkin(
  player: { id?: string | null; state: string }
): Promise<StateSkinRecord> {
  const uf = sanitizeStateCode(player.state);
  if (!uf || uf === 'BR') {
    throw new Error('Estado do jogador não identificado.');
  }

  const skin = await getStateSkin(uf);
  if (!skin || !skin.active) {
    throw new Error('Skin obrigatória ainda não configurada para este estado.');
  }

  // If authenticated player already has a cloud save doc, synchronize skinId & skinMandatory
  const currentUid = auth.currentUser?.uid;
  if (player.id && currentUid && player.id === currentUid) {
    const path = `saves/${currentUid}`;
    try {
      const saveRef = doc(db, 'saves', currentUid);
      const snap = await getDoc(saveRef);
      if (snap.exists()) {
        await updateDoc(saveRef, {
          skinId: sanitizeSafeId(skin.id, `skin_${uf}`, 64),
          skinMandatory: true,
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Non-blocking: local session still enforces mandatory skin even before first cloud save
    }
  }

  return skin;
}

export async function listAllStateSkins(user: User | null): Promise<StateSkinRecord[]> {
  if (!user || !isAdminMaster(user)) {
    throw new Error('Acesso não autorizado.');
  }
  const path = 'stateSkins';
  try {
    const snap = await getDocs(query(collection(db, 'stateSkins'), limit(30)));
    return snap.docs
      .map(docSnap => {
        const d = docSnap.data();
        const uf = sanitizeStateCode(typeof d.state === 'string' ? d.state : docSnap.id);
        return {
          id: typeof d.id === 'string' ? d.id : `skin_${uf}`,
          state: uf,
          name: typeof d.name === 'string' ? d.name : `Skin Oficial ${uf}`,
          active: Boolean(d.active),
          preset: typeof d.preset === 'string' ? d.preset : '',
          imageData: typeof d.imageData === 'string' ? d.imageData : '',
        };
      })
      .sort((a, b) => a.state.localeCompare(b.state));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveStateSkin(user: User | null, skin: StateSkinRecord): Promise<void> {
  if (!user || !isAdminMaster(user)) {
    throw new Error('Acesso não autorizado.');
  }

  const uf = sanitizeStateCode(skin.state);
  if (!/^[A-Z]{2}$/.test(uf) || uf === 'BR') {
    throw new Error('UF inválida.');
  }
  if (skin.imageData.length > MAX_STATE_SKIN_DATA_URI_LENGTH) {
    throw new Error('Imagem excede o limite máximo permitido para skin estadual.');
  }

  const path = `stateSkins/${uf}`;
  const ref = doc(db, 'stateSkins', uf);
  const payload = {
    id: sanitizeSafeId(skin.id || `state_${uf}_${Date.now()}`, `state_${uf}`, 64),
    state: uf,
    name: (skin.name.trim() || `Skin Oficial ${uf}`).slice(0, 80),
    active: Boolean(skin.active),
    preset: (skin.preset || '').slice(0, 40),
    imageData: skin.imageData,
    updatedByUid: user.uid,
    updatedAt: serverTimestamp(),
  };

  let exists = false;
  try {
    const snap = await getDoc(ref);
    exists = snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  try {
    if (exists) {
      await updateDoc(ref, {
        id: payload.id,
        name: payload.name,
        active: payload.active,
        preset: payload.preset,
        imageData: payload.imageData,
        updatedByUid: payload.updatedByUid,
        updatedAt: payload.updatedAt,
      });
    } else {
      await setDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, exists ? OperationType.UPDATE : OperationType.CREATE, path);
  }

  await logAdminAction(
    user,
    'UPDATE_STATE_SKIN',
    `UF:${uf} · ${payload.name} · ${payload.active ? 'Ativa' : 'Inativa'}`
  );
}

export async function deleteStateSkin(user: User | null, stateCode: string): Promise<void> {
  if (!user || !isAdminMaster(user)) {
    throw new Error('Acesso não autorizado.');
  }
  const uf = sanitizeStateCode(stateCode);
  const path = `stateSkins/${uf}`;
  try {
    await deleteDoc(doc(db, 'stateSkins', uf));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
  await logAdminAction(user, 'DELETE_STATE_SKIN', `Skin estadual removida para UF:${uf}`);
}

export async function listAdminLogs(user: User | null): Promise<AdminActionLogRecord[]> {
  if (!user || !isAdminMaster(user)) {
    throw new Error('Acesso não autorizado.');
  }
  const path = 'adminLogs';
  try {
    const snap = await getDocs(
      query(collection(db, 'adminLogs'), orderBy('timestamp', 'desc'), limit(25))
    );
    return snap.docs.map(docSnap => {
      const d = docSnap.data();
      const ts = d.timestamp as Timestamp | undefined;
      return {
        id: docSnap.id,
        adminUid: typeof d.adminUid === 'string' ? d.adminUid : '',
        adminEmail: typeof d.adminEmail === 'string' ? d.adminEmail : '',
        action: typeof d.action === 'string' ? d.action : '',
        detail: typeof d.detail === 'string' ? d.detail : '',
        timestampMs: ts && typeof ts.toMillis === 'function' ? ts.toMillis() : null,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// ============================================================================
// Real-Time In-Game Chat, Presence, Blocking, Reporting & Admin Moderation
// ============================================================================

function sanitizeHexColor(raw: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(raw) ? raw : '#38bdf8';
}

function sanitizeDisplayName(raw: string | null | undefined, fallback = 'Operador'): string {
  const cleaned = (raw ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 60);
  return cleaned || fallback;
}

export async function upsertChatProfile(
  user: User | null,
  profile: {
    displayName?: string | null;
    city: string;
    state: string;
    skinName: string;
    skinColor: string;
    skinId: string;
    online: boolean;
  }
): Promise<void> {
  if (!user) return;
  const path = `chatProfiles/${user.uid}`;
  const ref = doc(db, 'chatProfiles', user.uid);
  const uf = normalizeStateCode(profile.state);
  const cityName = (profile.city.trim() || 'Brasil').slice(0, 80);
  const citySlug = normalizeCitySlug(cityName);

  const updatable = {
    displayName: sanitizeDisplayName(profile.displayName ?? user.displayName),
    city: cityName,
    citySlug,
    state: uf,
    skinName: (profile.skinName.trim() || 'Padrão').slice(0, 60),
    skinColor: sanitizeHexColor(profile.skinColor),
    skinId: profile.skinId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64),
    online: Boolean(profile.online),
    lastSeenAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  let exists = false;
  try {
    const snap = await getDoc(ref);
    exists = snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  try {
    if (exists) {
      await updateDoc(ref, updatable);
    } else {
      await setDoc(ref, {
        uid: user.uid,
        ...updatable,
      });
    }
  } catch (error) {
    handleFirestoreError(error, exists ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function setChatProfileOffline(user: User | null): Promise<void> {
  if (!user) return;
  const ref = doc(db, 'chatProfiles', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        online: false,
        lastSeenAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Best-effort offline transition during sign-out or tab close
  }
}

export async function canSendMessage(uid: string): Promise<boolean> {
  const path = `chatMutes/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'chatMutes', uid));
    if (!snap.exists()) return true;
    const d = snap.data();
    const record: ChatMuteRecord = {
      targetUid: uid,
      targetName: typeof d.targetName === 'string' ? d.targetName : '',
      reason: typeof d.reason === 'string' ? d.reason : '',
      active: Boolean(d.active),
      mutedByUid: typeof d.mutedByUid === 'string' ? d.mutedByUid : '',
      mutedUntilMs: typeof d.mutedUntilMs === 'number' ? d.mutedUntilMs : 0,
      updatedAtMs: null,
    };
    return !isMuteCurrentlyActive(record);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function sendChatMessage(
  user: User | null,
  player: PlayerChatIdentity,
  rawMessage: string,
  roomType: ChatRoomType
): Promise<string> {
  if (!user || !rawMessage?.trim()) {
    throw new Error('Mensagem inválida.');
  }

  const trimmed = rawMessage.trim();
  if (trimmed.length > GAME_CHAT_CONFIG.restrictions.maxMessageLength) {
    throw new Error(`Limite de ${GAME_CHAT_CONFIG.restrictions.maxMessageLength} caracteres.`);
  }

  const allowed = await canSendMessage(user.uid);
  if (!allowed) {
    throw new Error('Envio temporariamente bloqueado pela moderação.');
  }

  const rooms = getPlayerChatRooms({ city: player.city, state: player.state });
  const chatRoom = rooms[roomType];
  const uf = normalizeStateCode(player.state);
  const cityName = (player.city.trim() || 'Brasil').slice(0, 80);
  const citySlug = normalizeCitySlug(cityName);

  const messageId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `chatRooms/${chatRoom}/messages/${messageId}`;

  try {
    await setDoc(doc(db, 'chatRooms', chatRoom, 'messages', messageId), {
      playerId: user.uid,
      playerName: sanitizeDisplayName(player.name),
      playerSkinName: (player.skinName.trim() || 'Padrão').slice(0, 60),
      playerSkinColor: sanitizeHexColor(player.skinColor),
      playerSkinId: player.skinId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64),
      message: trimmed,
      chatRoom,
      roomType,
      city: cityName,
      citySlug,
      state: uf,
      deleted: false,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return messageId;
}

export function subscribeChatMessages(
  roomId: string,
  onData: (messages: ChatMessageRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `chatRooms/${roomId}/messages`;
  const q = query(
    collection(db, 'chatRooms', roomId, 'messages'),
    orderBy('createdAt', 'desc'),
    limit(50)
  );
  return onSnapshot(
    q,
    snap => {
      const list: ChatMessageRecord[] = snap.docs
        .map(docSnap => {
          const d = docSnap.data();
          const ts = d.createdAt as Timestamp | undefined;
          const roomType: ChatRoomType =
            d.roomType === 'city' || d.roomType === 'state' || d.roomType === 'general'
              ? d.roomType
              : 'general';
          return {
            id: docSnap.id,
            playerId: typeof d.playerId === 'string' ? d.playerId : '',
            playerName: typeof d.playerName === 'string' ? d.playerName : 'Operador',
            playerSkinName: typeof d.playerSkinName === 'string' ? d.playerSkinName : 'Padrão',
            playerSkinColor:
              typeof d.playerSkinColor === 'string' ? sanitizeHexColor(d.playerSkinColor) : '#38bdf8',
            playerSkinId: typeof d.playerSkinId === 'string' ? d.playerSkinId : '',
            message: typeof d.message === 'string' ? d.message : '',
            chatRoom: typeof d.chatRoom === 'string' ? d.chatRoom : roomId,
            roomType,
            city: typeof d.city === 'string' ? d.city : '',
            citySlug: typeof d.citySlug === 'string' ? d.citySlug : '',
            state: typeof d.state === 'string' ? d.state : 'BR',
            deleted: Boolean(d.deleted),
            createdAtMs: ts && typeof ts.toMillis === 'function' ? ts.toMillis() : Date.now(),
          };
        })
        .reverse();
      onData(list);
    },
    error => {
      console.error(`Firestore Chat Listener Error (${path}):`, error);
      onError?.(error);
    }
  );
}

export function subscribeOnlineChatProfiles(
  onData: (profiles: ChatProfileRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, 'chatProfiles'), where('online', '==', true), limit(40));
  return onSnapshot(
    q,
    snap => {
      const profiles: ChatProfileRecord[] = snap.docs.map(docSnap => {
        const d = docSnap.data();
        const ts = d.lastSeenAt as Timestamp | undefined;
        return {
          uid: typeof d.uid === 'string' ? d.uid : docSnap.id,
          displayName: typeof d.displayName === 'string' ? d.displayName : 'Operador',
          city: typeof d.city === 'string' ? d.city : '',
          citySlug: typeof d.citySlug === 'string' ? d.citySlug : '',
          state: typeof d.state === 'string' ? d.state : 'BR',
          skinName: typeof d.skinName === 'string' ? d.skinName : 'Padrão',
          skinColor: typeof d.skinColor === 'string' ? sanitizeHexColor(d.skinColor) : '#38bdf8',
          skinId: typeof d.skinId === 'string' ? d.skinId : '',
          online: Boolean(d.online),
          lastSeenMs: ts && typeof ts.toMillis === 'function' ? ts.toMillis() : null,
        };
      });
      onData(profiles);
    },
    error => {
      console.error('Firestore Online Profiles Error:', error);
      onError?.(error);
    }
  );
}

export function subscribeMyChatBlocks(
  uid: string,
  onData: (blocks: ChatBlockRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, 'chatBlocks', uid, 'blocked'), limit(100));
  return onSnapshot(
    q,
    snap => {
      const blocks: ChatBlockRecord[] = snap.docs.map(docSnap => {
        const d = docSnap.data();
        const ts = d.createdAt as Timestamp | undefined;
        return {
          blockedUid: typeof d.blockedUid === 'string' ? d.blockedUid : docSnap.id,
          blockedName: typeof d.blockedName === 'string' ? d.blockedName : 'Jogador',
          createdAtMs: ts && typeof ts.toMillis === 'function' ? ts.toMillis() : null,
        };
      });
      onData(blocks);
    },
    error => {
      console.error('Firestore Chat Blocks Error:', error);
      onError?.(error);
    }
  );
}

export function subscribeMyChatMute(
  uid: string,
  onData: (mute: ChatMuteRecord | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const ref = doc(db, 'chatMutes', uid);
  return onSnapshot(
    ref,
    snap => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data();
      const ts = d.updatedAt as Timestamp | undefined;
      onData({
        targetUid: typeof d.targetUid === 'string' ? d.targetUid : uid,
        targetName: typeof d.targetName === 'string' ? d.targetName : '',
        reason: typeof d.reason === 'string' ? d.reason : 'Moderação ativa',
        active: Boolean(d.active),
        mutedByUid: typeof d.mutedByUid === 'string' ? d.mutedByUid : '',
        mutedUntilMs: typeof d.mutedUntilMs === 'number' ? d.mutedUntilMs : 0,
        updatedAtMs: ts && typeof ts.toMillis === 'function' ? ts.toMillis() : null,
      });
    },
    error => {
      console.error('Firestore Chat Mute Listener Error:', error);
      onError?.(error);
    }
  );
}

export async function blockChatPlayer(
  user: User | null,
  blockedUid: string,
  blockedName: string
): Promise<void> {
  if (!user) throw new Error('Faça login para bloquear jogadores.');
  if (user.uid === blockedUid) throw new Error('Você não pode bloquear a si mesmo.');
  const safeTarget = sanitizeSafeId(blockedUid, '', 128);
  if (!safeTarget) throw new Error('Jogador inválido.');
  const path = `chatBlocks/${user.uid}/blocked/${safeTarget}`;
  try {
    await setDoc(doc(db, 'chatBlocks', user.uid, 'blocked', safeTarget), {
      ownerId: user.uid,
      blockedUid: safeTarget,
      blockedName: sanitizeDisplayName(blockedName, 'Jogador'),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function unblockChatPlayer(user: User | null, blockedUid: string): Promise<void> {
  if (!user) throw new Error('Faça login para desbloquear jogadores.');
  const safeTarget = sanitizeSafeId(blockedUid, '', 128);
  if (!safeTarget) return;
  const path = `chatBlocks/${user.uid}/blocked/${safeTarget}`;
  try {
    await deleteDoc(doc(db, 'chatBlocks', user.uid, 'blocked', safeTarget));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function reportChatMessage(
  user: User | null,
  reporterName: string,
  msg: ChatMessageRecord,
  reason: string
): Promise<void> {
  if (!user) throw new Error('Faça login para denunciar mensagens.');
  const reportId = `rep_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `chatReports/${reportId}`;
  try {
    await setDoc(doc(db, 'chatReports', reportId), {
      reporterUid: user.uid,
      reporterName: sanitizeDisplayName(reporterName),
      messageId: msg.id,
      chatRoom: msg.chatRoom,
      reportedUid: msg.playerId,
      reportedName: sanitizeDisplayName(msg.playerName),
      messageExcerpt: (msg.message || '[vazio]').slice(0, 500),
      reason: (reason.trim() || 'Violação das regras do chat').slice(0, 200),
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function moderateDeleteChatMessage(
  user: User | null,
  roomId: string,
  messageId: string
): Promise<void> {
  if (!user || !isAdminMaster(user)) {
    throw new Error('Acesso não autorizado.');
  }
  const path = `chatRooms/${roomId}/messages/${messageId}`;
  try {
    await updateDoc(doc(db, 'chatRooms', roomId, 'messages', messageId), {
      deleted: true,
      message: '[Mensagem removida pela moderação]',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
  await logAdminAction(user, 'MODERATE_DELETE_MESSAGE', `Sala:${roomId} · Msg:${messageId}`);
}

export async function setChatMute(
  user: User | null,
  targetUid: string,
  targetName: string,
  reason: string,
  durationHours: number
): Promise<void> {
  if (!user || !isAdminMaster(user)) {
    throw new Error('Acesso não autorizado.');
  }
  const safeTarget = sanitizeSafeId(targetUid, '', 128);
  if (!safeTarget) throw new Error('UID alvo inválido.');
  const path = `chatMutes/${safeTarget}`;
  const ref = doc(db, 'chatMutes', safeTarget);
  const mutedUntilMs = durationHours <= 0 ? 0 : Date.now() + durationHours * 3_600_000;
  const payload = {
    targetUid: safeTarget,
    targetName: sanitizeDisplayName(targetName, 'Jogador'),
    reason: (reason.trim() || 'Violação das regras do chat').slice(0, 200),
    active: true,
    mutedByUid: user.uid,
    mutedUntilMs,
    updatedAt: serverTimestamp(),
  };

  let exists = false;
  try {
    const snap = await getDoc(ref);
    exists = snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  try {
    if (exists) {
      await updateDoc(ref, {
        targetName: payload.targetName,
        reason: payload.reason,
        active: payload.active,
        mutedByUid: payload.mutedByUid,
        mutedUntilMs: payload.mutedUntilMs,
        updatedAt: payload.updatedAt,
      });
    } else {
      await setDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, exists ? OperationType.UPDATE : OperationType.CREATE, path);
  }

  await logAdminAction(
    user,
    'MODERATE_MUTE_USER',
    `Jogador:${payload.targetName} · ${durationHours <= 0 ? 'Permanente' : `${durationHours}h`} · ${payload.reason}`
  );
}

export async function unmuteChatUser(user: User | null, targetUid: string): Promise<void> {
  if (!user || !isAdminMaster(user)) {
    throw new Error('Acesso não autorizado.');
  }
  const safeTarget = sanitizeSafeId(targetUid, '', 128);
  if (!safeTarget) return;
  const path = `chatMutes/${safeTarget}`;
  try {
    await deleteDoc(doc(db, 'chatMutes', safeTarget));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
  await logAdminAction(user, 'MODERATE_UNMUTE_USER', `Silenciamento removido para UID:${safeTarget}`);
}

export async function listChatReports(user: User | null): Promise<ChatReportRecord[]> {
  if (!user || !isAdminMaster(user)) {
    throw new Error('Acesso não autorizado.');
  }
  const path = 'chatReports';
  try {
    const snap = await getDocs(
      query(collection(db, 'chatReports'), orderBy('createdAt', 'desc'), limit(40))
    );
    return snap.docs.map(docSnap => {
      const d = docSnap.data();
      const createdTs = d.createdAt as Timestamp | undefined;
      const updatedTs = d.updatedAt as Timestamp | undefined;
      const status: ChatReportRecord['status'] =
        d.status === 'resolved' || d.status === 'dismissed' ? d.status : 'open';
      return {
        id: docSnap.id,
        reporterUid: typeof d.reporterUid === 'string' ? d.reporterUid : '',
        reporterName: typeof d.reporterName === 'string' ? d.reporterName : 'Operador',
        messageId: typeof d.messageId === 'string' ? d.messageId : '',
        chatRoom: typeof d.chatRoom === 'string' ? d.chatRoom : 'general',
        reportedUid: typeof d.reportedUid === 'string' ? d.reportedUid : '',
        reportedName: typeof d.reportedName === 'string' ? d.reportedName : 'Jogador',
        messageExcerpt: typeof d.messageExcerpt === 'string' ? d.messageExcerpt : '',
        reason: typeof d.reason === 'string' ? d.reason : '',
        status,
        createdAtMs: createdTs && typeof createdTs.toMillis === 'function' ? createdTs.toMillis() : null,
        updatedAtMs: updatedTs && typeof updatedTs.toMillis === 'function' ? updatedTs.toMillis() : null,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateChatReportStatus(
  user: User | null,
  reportId: string,
  status: 'resolved' | 'dismissed'
): Promise<void> {
  if (!user || !isAdminMaster(user)) {
    throw new Error('Acesso não autorizado.');
  }
  const path = `chatReports/${reportId}`;
  try {
    await updateDoc(doc(db, 'chatReports', reportId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
  await logAdminAction(user, 'MODERATE_REPORT', `Denúncia:${reportId} -> ${status}`);
}

export async function listChatMutes(user: User | null): Promise<ChatMuteRecord[]> {
  if (!user || !isAdminMaster(user)) {
    throw new Error('Acesso não autorizado.');
  }
  const path = 'chatMutes';
  try {
    const snap = await getDocs(query(collection(db, 'chatMutes'), limit(50)));
    return snap.docs.map(docSnap => {
      const d = docSnap.data();
      const ts = d.updatedAt as Timestamp | undefined;
      return {
        targetUid: typeof d.targetUid === 'string' ? d.targetUid : docSnap.id,
        targetName: typeof d.targetName === 'string' ? d.targetName : 'Jogador',
        reason: typeof d.reason === 'string' ? d.reason : '',
        active: Boolean(d.active),
        mutedByUid: typeof d.mutedByUid === 'string' ? d.mutedByUid : '',
        mutedUntilMs: typeof d.mutedUntilMs === 'number' ? d.mutedUntilMs : 0,
        updatedAtMs: ts && typeof ts.toMillis === 'function' ? ts.toMillis() : null,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// ============================================================================
// Emergency Forces & Helicopter Águia Global Configuration (Admin Master)
// ============================================================================

export async function loadEmergencyConfig(): Promise<EmergencySystemConfig> {
  try {
    const snap = await getDoc(doc(db, 'emergencyConfig', 'global'));
    if (!snap.exists()) {
      return { ...DEFAULT_EMERGENCY_CONFIG };
    }
    const d = snap.data();
    return {
      enabled: typeof d.enabled === 'boolean' ? d.enabled : DEFAULT_EMERGENCY_CONFIG.enabled,
      pmEnabled: typeof d.pmEnabled === 'boolean' ? d.pmEnabled : DEFAULT_EMERGENCY_CONFIG.pmEnabled,
      gcmEnabled:
        typeof d.gcmEnabled === 'boolean' ? d.gcmEnabled : DEFAULT_EMERGENCY_CONFIG.gcmEnabled,
      pcEnabled: typeof d.pcEnabled === 'boolean' ? d.pcEnabled : DEFAULT_EMERGENCY_CONFIG.pcEnabled,
      eagleEnabled:
        typeof d.eagleEnabled === 'boolean'
          ? d.eagleEnabled
          : DEFAULT_EMERGENCY_CONFIG.eagleEnabled,
      samuEnabled:
        typeof d.samuEnabled === 'boolean' ? d.samuEnabled : DEFAULT_EMERGENCY_CONFIG.samuEnabled,
      firefightersEnabled:
        typeof d.firefightersEnabled === 'boolean'
          ? d.firefightersEnabled
          : DEFAULT_EMERGENCY_CONFIG.firefightersEnabled,
      civilDefenseEnabled:
        typeof d.civilDefenseEnabled === 'boolean'
          ? d.civilDefenseEnabled
          : DEFAULT_EMERGENCY_CONFIG.civilDefenseEnabled,
      mutualPoliceSupport:
        typeof d.mutualPoliceSupport === 'boolean'
          ? d.mutualPoliceSupport
          : DEFAULT_EMERGENCY_CONFIG.mutualPoliceSupport,
      policeSupportEmergency:
        typeof d.policeSupportEmergency === 'boolean'
          ? d.policeSupportEmergency
          : DEFAULT_EMERGENCY_CONFIG.policeSupportEmergency,
      pcAutoInvestigation:
        typeof d.pcAutoInvestigation === 'boolean'
          ? d.pcAutoInvestigation
          : DEFAULT_EMERGENCY_CONFIG.pcAutoInvestigation,
      eagleAdminOnly:
        typeof d.eagleAdminOnly === 'boolean'
          ? d.eagleAdminOnly
          : DEFAULT_EMERGENCY_CONFIG.eagleAdminOnly,
      eagleBaseConfigurable:
        typeof d.eagleBaseConfigurable === 'boolean'
          ? d.eagleBaseConfigurable
          : DEFAULT_EMERGENCY_CONFIG.eagleBaseConfigurable,
      eagleBaseName:
        typeof d.eagleBaseName === 'string' && d.eagleBaseName.trim()
          ? d.eagleBaseName.slice(0, 100)
          : DEFAULT_EMERGENCY_CONFIG.eagleBaseName,
      eagleBaseLon:
        typeof d.eagleBaseLon === 'number' &&
        Number.isFinite(d.eagleBaseLon) &&
        d.eagleBaseLon >= -180 &&
        d.eagleBaseLon <= 180
          ? d.eagleBaseLon
          : null,
      eagleBaseLat:
        typeof d.eagleBaseLat === 'number' &&
        Number.isFinite(d.eagleBaseLat) &&
        d.eagleBaseLat >= -90 &&
        d.eagleBaseLat <= 90
          ? d.eagleBaseLat
          : null,
    };
  } catch (error) {
    console.warn('Falha ao ler configuração de forças de emergência, usando padrão:', error);
    return { ...DEFAULT_EMERGENCY_CONFIG };
  }
}

export async function updateEmergencyConfig(
  user: User | null,
  cfg: EmergencySystemConfig
): Promise<{ success: true }> {
  if (!user || !isAdminMaster(user)) {
    throw new Error('Acesso não autorizado.');
  }

  const path = 'emergencyConfig/global';
  const ref = doc(db, 'emergencyConfig', 'global');
  const lon =
    cfg.eagleBaseLon !== null &&
    Number.isFinite(cfg.eagleBaseLon) &&
    cfg.eagleBaseLon >= -180 &&
    cfg.eagleBaseLon <= 180
      ? Number(cfg.eagleBaseLon)
      : null;
  const lat =
    cfg.eagleBaseLat !== null &&
    Number.isFinite(cfg.eagleBaseLat) &&
    cfg.eagleBaseLat >= -90 &&
    cfg.eagleBaseLat <= 90
      ? Number(cfg.eagleBaseLat)
      : null;

  const payload = {
    enabled: Boolean(cfg.enabled),
    pmEnabled: Boolean(cfg.pmEnabled),
    gcmEnabled: Boolean(cfg.gcmEnabled),
    pcEnabled: Boolean(cfg.pcEnabled),
    eagleEnabled: Boolean(cfg.eagleEnabled),
    samuEnabled: Boolean(cfg.samuEnabled),
    firefightersEnabled: Boolean(cfg.firefightersEnabled),
    civilDefenseEnabled: Boolean(cfg.civilDefenseEnabled),
    mutualPoliceSupport: Boolean(cfg.mutualPoliceSupport),
    policeSupportEmergency: Boolean(cfg.policeSupportEmergency),
    pcAutoInvestigation: Boolean(cfg.pcAutoInvestigation),
    eagleAdminOnly: Boolean(cfg.eagleAdminOnly),
    eagleBaseConfigurable: Boolean(cfg.eagleBaseConfigurable),
    eagleBaseName: (cfg.eagleBaseName.trim() || DEFAULT_EMERGENCY_CONFIG.eagleBaseName).slice(
      0,
      100
    ),
    eagleBaseLon: lon,
    eagleBaseLat: lat,
    updatedByUid: user.uid,
    updatedAt: serverTimestamp(),
  };

  let exists = false;
  try {
    const snap = await getDoc(ref);
    exists = snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  try {
    if (exists) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, exists ? OperationType.UPDATE : OperationType.CREATE, path);
  }

  await logAdminAction(
    user,
    'UPDATE_EMERGENCY_CONFIG',
    `Águia:${payload.eagleEnabled ? 'ON' : 'OFF'} · PC:${payload.pcEnabled ? 'ON' : 'OFF'} · Base:${payload.eagleBaseName}`
  );

  return { success: true };
}

// ============================================================================
// Individualized Vehicle Skins per State, Institution & Vehicle Type
// ============================================================================

const VALID_SKIN_CATEGORIES: SkinCategory[] = [
  'SEGURANCA_PUBLICA',
  'EMERGENCIA_RESGATE',
  'AEREA',
  'OUTROS',
];

const VALID_CUSTOMIZATION_TYPES: CustomizationType[] = ['PADRAO', 'IMAGEM', 'GIF'];

function parseVehicleSkinDoc(docId: string, d: Record<string, unknown>): VehicleSkin {
  const organization: SkinOrganization =
    typeof d.organization === 'string' &&
    SKIN_ORGANIZATIONS.includes(d.organization as SkinOrganization)
      ? (d.organization as SkinOrganization)
      : 'OUTROS';
  const vehicleType =
    typeof d.vehicleType === 'string' && d.vehicleType.trim()
      ? d.vehicleType.slice(0, 80)
      : 'Viatura operacional';
  const category: SkinCategory =
    typeof d.category === 'string' &&
    VALID_SKIN_CATEGORIES.includes(d.category as SkinCategory)
      ? (d.category as SkinCategory)
      : resolveSkinCategory(organization, vehicleType);
  const customizationType: CustomizationType =
    typeof d.customizationType === 'string' &&
    VALID_CUSTOMIZATION_TYPES.includes(d.customizationType as CustomizationType)
      ? (d.customizationType as CustomizationType)
      : 'PADRAO';

  return {
    id: typeof d.id === 'string' && d.id ? d.id : docId,
    state: sanitizeStateCode(typeof d.state === 'string' ? d.state : 'SP'),
    officialName:
      typeof d.officialName === 'string' && d.officialName.trim()
        ? d.officialName.slice(0, 100)
        : 'Skin Oficial',
    organization,
    category,
    vehicleType,
    customizationType,
    fileUrl: typeof d.fileUrl === 'string' && d.fileUrl ? d.fileUrl : undefined,
    fileFormat: typeof d.fileFormat === 'string' && d.fileFormat ? d.fileFormat : undefined,
    active: Boolean(d.active),
    createdAt:
      typeof d.createdAt === 'string' && d.createdAt ? d.createdAt : new Date().toISOString(),
  };
}

export async function listVehicleSkinsForState(stateCode: string): Promise<VehicleSkin[]> {
  const uf = sanitizeStateCode(stateCode);
  if (!/^[A-Z]{2}$/.test(uf) || uf === 'BR') return [];

  try {
    const q = query(
      collection(db, 'vehicleSkins'),
      where('state', '==', uf),
      where('active', '==', true),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map(docSnap => parseVehicleSkinDoc(docSnap.id, docSnap.data()))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    console.warn(`Falha ao carregar skins individualizadas de ${uf}:`, error);
    return [];
  }
}

export async function listAllVehicleSkins(user: User | null): Promise<VehicleSkin[]> {
  if (!user || !isAdminMaster(user)) {
    throw new Error('Acesso não autorizado.');
  }
  const path = 'vehicleSkins';
  try {
    const snap = await getDocs(query(collection(db, 'vehicleSkins'), limit(200)));
    return snap.docs
      .map(docSnap => parseVehicleSkinDoc(docSnap.id, docSnap.data()))
      .sort((a, b) => a.state.localeCompare(b.state) || b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveVehicleSkin(user: User | null, skin: VehicleSkin): Promise<VehicleSkin> {
  if (!user || !isAdminMaster(user)) {
    throw new Error('Acesso não autorizado.');
  }

  const uf = sanitizeStateCode(skin.state);
  if (!/^[A-Z]{2}$/.test(uf) || uf === 'BR') {
    throw new Error('Estado (UF) inválido.');
  }

  const safeId = sanitizeSafeId(skin.id, `vs_${Date.now()}`, 128);
  const officialName = (skin.officialName.trim() || `Skin ${uf}`).slice(0, 100);
  const vehicleType = (skin.vehicleType.trim() || 'Viatura operacional').slice(0, 80);
  const fileUrl =
    skin.customizationType === 'PADRAO' ? undefined : skin.fileUrl?.trim() || undefined;
  const fileFormat =
    skin.customizationType === 'PADRAO'
      ? undefined
      : skin.fileFormat?.trim().slice(0, 40) || undefined;

  if (fileUrl && fileUrl.length > MAX_VEHICLE_SKIN_URL_LENGTH) {
    throw new Error('Arquivo excede o limite máximo permitido na nuvem (180 KB).');
  }

  const createdAt = (skin.createdAt || new Date().toISOString()).slice(0, 40);
  const path = `vehicleSkins/${safeId}`;
  const ref = doc(db, 'vehicleSkins', safeId);

  const fullPayload = {
    ...stripUndefined({
      id: safeId,
      state: uf,
      officialName,
      organization: skin.organization,
      category: skin.category,
      vehicleType,
      customizationType: skin.customizationType,
      fileUrl,
      fileFormat,
      active: Boolean(skin.active),
      createdAt,
      updatedByUid: user.uid,
    }),
    updatedAt: serverTimestamp(),
  };

  let exists = false;
  try {
    const snap = await getDoc(ref);
    exists = snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  try {
    if (exists) {
      const updatePayload = {
        ...stripUndefined({
          state: uf,
          officialName,
          organization: skin.organization,
          category: skin.category,
          vehicleType,
          customizationType: skin.customizationType,
          fileUrl: fileUrl ?? '',
          fileFormat: fileFormat ?? '',
          active: Boolean(skin.active),
          updatedByUid: user.uid,
        }),
        updatedAt: serverTimestamp(),
      };
      await updateDoc(ref, updatePayload);
    } else {
      await setDoc(ref, fullPayload);
    }
  } catch (error) {
    handleFirestoreError(error, exists ? OperationType.UPDATE : OperationType.CREATE, path);
  }

  await logAdminAction(
    user,
    'SAVE_VEHICLE_SKIN',
    `UF:${uf} · ${skin.organization} · ${vehicleType} · ${officialName}`
  );

  return {
    id: safeId,
    state: uf,
    officialName,
    organization: skin.organization,
    category: skin.category,
    vehicleType,
    customizationType: skin.customizationType,
    fileUrl,
    fileFormat,
    active: Boolean(skin.active),
    createdAt,
  };
}

export async function toggleVehicleSkinActive(
  user: User | null,
  skinId: string,
  active: boolean
): Promise<void> {
  if (!user || !isAdminMaster(user)) {
    throw new Error('Acesso não autorizado.');
  }
  const safeId = sanitizeSafeId(skinId, '', 128);
  if (!safeId) throw new Error('ID de skin inválido.');
  const path = `vehicleSkins/${safeId}`;
  try {
    await updateDoc(doc(db, 'vehicleSkins', safeId), {
      active: Boolean(active),
      updatedByUid: user.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
  await logAdminAction(
    user,
    'TOGGLE_VEHICLE_SKIN',
    `Skin:${safeId} -> ${active ? 'Ativa' : 'Inativa'}`
  );
}

export async function deleteVehicleSkin(user: User | null, skinId: string): Promise<void> {
  if (!user || !isAdminMaster(user)) {
    throw new Error('Acesso não autorizado.');
  }
  const safeId = sanitizeSafeId(skinId, '', 128);
  if (!safeId) return;
  const path = `vehicleSkins/${safeId}`;
  try {
    await deleteDoc(doc(db, 'vehicleSkins', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
  await logAdminAction(user, 'DELETE_VEHICLE_SKIN', `Skin individualizada removida: ${safeId}`);
}

/* ==========================================
   MODO ONLINE COOPERATIVO (SALAS MULTIPLAYER)
   ========================================== */

export type OnlineRole = 'OPERADOR' | 'PM' | 'GM' | 'PC' | 'BOMBEIROS' | 'SAMU' | 'DC';

export interface OnlinePlayerRecord {
  uid: string;
  roomCode: string;
  name: string;
  role: OnlineRole;
  go: string;
}

export interface OnlineRoomRecord {
  roomCode: string;
  hostUid: string;
  hostName: string;
  city: string;
  uf: string;
  center: [number, number];
  game: Game;
  orders: Record<string, string>;
  status: 'active' | 'closed';
}

export function sanitizeOnlineRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
}

function sanitizeOrdersMap(orders: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  let count = 0;
  for (const [k, v] of Object.entries(orders)) {
    if (count >= 60) break;
    const key = String(k).trim().slice(0, 80);
    const val = String(v).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
    if (key && val) {
      out[key] = val;
      count++;
    }
  }
  return out;
}

export async function createOnlineRoom(
  user: User,
  params: {
    roomCode: string;
    hostName: string;
    city: string;
    uf: string;
    center: [number, number];
    game: Game;
  }
): Promise<{ room: OnlineRoomRecord; player: OnlinePlayerRecord }> {
  const code = sanitizeOnlineRoomCode(params.roomCode);
  if (code.length < 4) {
    throw new Error('Código da sala inválido.');
  }
  const cleanHostName = params.hostName.trim().slice(0, 60) || 'Operador';
  const cleanCity = params.city.trim().slice(0, 80) || 'Brasil';
  const cleanUf = sanitizeStateCode(params.uf);
  const cleanCenter: [number, number] = [Number(params.center[0]), Number(params.center[1])];
  const cleanGame = sanitizeGameForCloud(params.game);

  const roomPath = `rooms/${code}`;
  const roomRef = doc(db, 'rooms', code);
  try {
    await setDoc(roomRef, {
      roomCode: code,
      hostUid: user.uid,
      hostName: cleanHostName,
      city: cleanCity,
      uf: cleanUf,
      center: cleanCenter,
      game: cleanGame,
      orders: {},
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, roomPath);
  }

  const playerPath = `rooms/${code}/players/${user.uid}`;
  const playerRef = doc(db, 'rooms', code, 'players', user.uid);
  try {
    await setDoc(playerRef, {
      uid: user.uid,
      roomCode: code,
      name: cleanHostName,
      role: 'OPERADOR',
      go: '',
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, playerPath);
  }

  return {
    room: {
      roomCode: code,
      hostUid: user.uid,
      hostName: cleanHostName,
      city: cleanCity,
      uf: cleanUf,
      center: cleanCenter,
      game: cleanGame,
      orders: {},
      status: 'active',
    },
    player: {
      uid: user.uid,
      roomCode: code,
      name: cleanHostName,
      role: 'OPERADOR',
      go: '',
    },
  };
}

export async function joinOnlineRoom(
  user: User,
  params: {
    roomCode: string;
    name: string;
    role: Exclude<OnlineRole, 'OPERADOR'>;
  }
): Promise<{ room: OnlineRoomRecord; player: OnlinePlayerRecord }> {
  const code = sanitizeOnlineRoomCode(params.roomCode);
  if (code.length < 4) {
    throw new Error('Informe um código de sala válido.');
  }
  const cleanName = params.name.trim().slice(0, 60) || 'Viatura';
  const roomPath = `rooms/${code}`;
  const roomRef = doc(db, 'rooms', code);

  let snap;
  try {
    snap = await getDoc(roomRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, roomPath);
  }
  if (!snap.exists()) {
    throw new Error('Sala não encontrada. Verifique o código informado.');
  }
  const data = snap.data() as OnlineRoomRecord;
  if (data.status === 'closed') {
    throw new Error('Esta sala já foi encerrada pelo Operador.');
  }

  const resolvedRole: OnlineRole = data.hostUid === user.uid ? 'OPERADOR' : params.role;
  const playerPath = `rooms/${code}/players/${user.uid}`;
  const playerRef = doc(db, 'rooms', code, 'players', user.uid);

  let existingPlayer = false;
  try {
    const pSnap = await getDoc(playerRef);
    existingPlayer = pSnap.exists();
  } catch {
    existingPlayer = false;
  }

  try {
    if (existingPlayer) {
      await updateDoc(playerRef, {
        name: cleanName,
        go: '',
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(playerRef, {
        uid: user.uid,
        roomCode: code,
        name: cleanName,
        role: resolvedRole,
        go: '',
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      existingPlayer ? OperationType.UPDATE : OperationType.CREATE,
      playerPath
    );
  }

  return {
    room: {
      roomCode: code,
      hostUid: data.hostUid,
      hostName: data.hostName,
      city: data.city,
      uf: data.uf || 'BR',
      center: data.center,
      game: data.game,
      orders: data.orders ?? {},
      status: data.status,
    },
    player: {
      uid: user.uid,
      roomCode: code,
      name: cleanName,
      role: resolvedRole,
      go: '',
    },
  };
}

export async function updateOnlineRoomState(
  roomCode: string,
  game: Game,
  orders: Record<string, string>
): Promise<void> {
  const code = sanitizeOnlineRoomCode(roomCode);
  if (code.length < 4) return;
  const path = `rooms/${code}`;
  try {
    await updateDoc(doc(db, 'rooms', code), {
      game: sanitizeGameForCloud(game),
      orders: sanitizeOrdersMap(orders),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function closeOnlineRoom(roomCode: string): Promise<void> {
  const code = sanitizeOnlineRoomCode(roomCode);
  if (code.length < 4) return;
  try {
    await updateDoc(doc(db, 'rooms', code), {
      status: 'closed',
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore cleanup failure when exiting
  }
}

export async function confirmOnlineMission(
  roomCode: string,
  uid: string,
  callId: string
): Promise<void> {
  const code = sanitizeOnlineRoomCode(roomCode);
  if (code.length < 4) return;
  const cleanCallId = callId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  const path = `rooms/${code}/players/${uid}`;
  try {
    await updateDoc(doc(db, 'rooms', code, 'players', uid), {
      go: cleanCallId,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function leaveOnlineRoom(roomCode: string, uid: string): Promise<void> {
  const code = sanitizeOnlineRoomCode(roomCode);
  if (code.length < 4) return;
  try {
    await deleteDoc(doc(db, 'rooms', code, 'players', uid));
  } catch {
    // Ignore cleanup errors on exit
  }
}

export function subscribeOnlineRoom(
  roomCode: string,
  onData: (room: OnlineRoomRecord | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const code = sanitizeOnlineRoomCode(roomCode);
  return onSnapshot(
    doc(db, 'rooms', code),
    snap => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data() as OnlineRoomRecord;
      onData({
        roomCode: d.roomCode || code,
        hostUid: d.hostUid,
        hostName: d.hostName,
        city: d.city,
        uf: d.uf || 'BR',
        center: d.center,
        game: d.game,
        orders: d.orders ?? {},
        status: d.status || 'active',
      });
    },
    err => {
      console.error('Online room subscription error:', err);
      onError?.(err);
    }
  );
}

export function subscribeOnlineRoomPlayers(
  roomCode: string,
  onData: (players: OnlinePlayerRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const code = sanitizeOnlineRoomCode(roomCode);
  const q = query(collection(db, 'rooms', code, 'players'), where('roomCode', '==', code));
  return onSnapshot(
    q,
    snap => {
      const list = snap.docs.map(d => {
        const p = d.data() as OnlinePlayerRecord;
        return {
          uid: p.uid || d.id,
          roomCode: p.roomCode || code,
          name: p.name || 'Jogador',
          role: p.role,
          go: p.go || '',
        };
      });
      onData(list);
    },
    err => {
      console.error('Online players subscription error:', err);
      onError?.(err);
    }
  );
}

export interface OnlineRadioMessageRecord {
  id: string;
  uid: string;
  roomCode: string;
  name: string;
  audio: string;
}

export async function sendOnlineRadioMessage(
  roomCode: string,
  name: string,
  audioDataUrl: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Faça login para transmitir no rádio.');
  }
  const code = sanitizeOnlineRoomCode(roomCode);
  if (code.length < 4) {
    throw new Error('Código de sala inválido.');
  }
  if (!audioDataUrl.startsWith('data:audio/') || audioDataUrl.length > 900000) {
    throw new Error('Mensagem de áudio inválida ou longa demais.');
  }
  const cleanName = name.trim().slice(0, 60) || 'Operador';
  const path = `rooms/${code}/radio`;
  try {
    await addDoc(collection(db, 'rooms', code, 'radio'), {
      uid: user.uid,
      roomCode: code,
      name: cleanName,
      audio: audioDataUrl,
      at: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeOnlineRadio(
  roomCode: string,
  onNewMessage: (msg: OnlineRadioMessageRecord) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const code = sanitizeOnlineRoomCode(roomCode);
  const q = query(collection(db, 'rooms', code, 'radio'), orderBy('at', 'desc'), limit(1));
  let firstSnapshot = true;
  return onSnapshot(
    q,
    snap => {
      if (!firstSnapshot) {
        for (const change of snap.docChanges()) {
          if (change.type !== 'added') continue;
          const d = change.doc.data() as {
            uid?: string;
            roomCode?: string;
            name?: string;
            audio?: string;
          };
          if (!d.audio || !d.uid || d.uid === auth.currentUser?.uid) continue;
          onNewMessage({
            id: change.doc.id,
            uid: d.uid,
            roomCode: d.roomCode || code,
            name: d.name || 'Equipe',
            audio: d.audio,
          });
        }
      }
      firstSnapshot = false;
    },
    err => {
      console.error('Online radio subscription error:', err);
      onError?.(err);
    }
  );
}






