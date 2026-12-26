import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db } from '../firebase';
import { setPushToTalk, stopMicrophone } from './audio';
import {
  type RadioCall,
  type RadioCallStatus,
  type RadioChannel,
  type RadioRole,
  type RadioSession,
  type RadioTransmission,
  type RadioUser,
} from '../types/radio';
import { canHear, canTransmit } from './radioPermissions';
import { RadioManager } from './radioManager';

export {
  type RadioCall,
  type RadioCallStatus,
  type RadioChannel,
  type RadioRole,
  type RadioSession,
  type RadioTransmission,
  type RadioUser,
  RadioManager,
  canHear,
  canTransmit,
};

export interface RadioIdentity {
  userId: string;
  name: string;
  callsign: string;
  channel: RadioChannel | 'COPOM';
  role: RadioRole;
  transmitting?: boolean;
  copomTargetChannel?: RadioChannel;
  copomTargetUserId?: string;
}

export interface RadioChannelMeta {
  id: RadioChannel;
  name: string;
  short: string;
  color: string;
  defaultCallsign: string;
}

export const RADIO_CHANNELS: RadioChannelMeta[] = [
  {
    id: 'POLICIA_MILITAR',
    name: 'Polícia Militar',
    short: 'PM · 190',
    color: '#3b82f6',
    defaultCallsign: 'VTR-190',
  },
  {
    id: 'POLICIA_CIVIL',
    name: 'Polícia Civil',
    short: 'PC · 197',
    color: '#64748b',
    defaultCallsign: 'DPC-01',
  },
  {
    id: 'BOMBEIROS',
    name: 'Corpo de Bombeiros',
    short: 'CB · 193',
    color: '#ef4444',
    defaultCallsign: 'ABT-193',
  },
  {
    id: 'SAMU',
    name: 'SAMU 192',
    short: 'SAMU · 192',
    color: '#f59e0b',
    defaultCallsign: 'USA-192',
  },
  {
    id: 'DEFESA_CIVIL',
    name: 'Defesa Civil',
    short: 'DC · 199',
    color: '#f97316',
    defaultCallsign: 'DC-199',
  },
  {
    id: 'GERAL',
    name: 'Frequência Geral',
    short: 'GERAL',
    color: '#6366f1',
    defaultCallsign: 'OPS-01',
  },
];

export enum RadioOperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: RadioOperationType;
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

export function handleRadioFirestoreError(
  error: unknown,
  operationType: RadioOperationType,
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
  console.error('Firestore Radio Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function getChannelMeta(channel: RadioChannel | 'COPOM'): RadioChannelMeta {
  if (channel === 'COPOM') {
    return {
      id: 'GERAL',
      name: 'Central COPOM',
      short: 'COPOM',
      color: '#10b981',
      defaultCallsign: 'COPOM-01',
    };
  }
  return RADIO_CHANNELS.find(c => c.id === channel) ?? RADIO_CHANNELS[5];
}

export function formatRadioTimestamp(ts: unknown): string {
  if (ts instanceof Timestamp) {
    return ts.toDate().toISOString();
  }
  if (typeof ts === 'string' && ts) {
    return ts;
  }
  return new Date().toISOString();
}

export function toRadioUser(identity: RadioIdentity): RadioUser {
  return {
    id: identity.userId,
    name: identity.name,
    callsign: identity.callsign,
    role: identity.role,
    channel: identity.channel === 'COPOM' ? null : identity.channel,
    socketId: identity.userId,
  };
}

export function toRadioSession(identity: RadioIdentity): RadioSession {
  return {
    userId: identity.userId,
    name: identity.name,
    callsign: identity.callsign,
    role: identity.role,
    channel: identity.channel === 'COPOM' ? null : identity.channel,
  };
}

export function buildTransmissionForIdentity(identity: RadioIdentity): RadioTransmission {
  if (identity.role === 'COPOM') {
    const targetChannel = identity.copomTargetChannel || 'GERAL';
    return {
      speakerId: identity.userId,
      sourceChannel: targetChannel,
      targetChannel: identity.copomTargetUserId ? undefined : targetChannel,
      targetUserId: identity.copomTargetUserId || undefined,
    };
  }

  return {
    speakerId: identity.userId,
    sourceChannel: identity.channel === 'COPOM' ? 'GERAL' : identity.channel,
  };
}

export function shouldHearRadioPeer(me: RadioIdentity, peer: RadioIdentity): boolean {
  const listener = toRadioUser(me);
  const speaker = toRadioUser(peer);
  const transmission = buildTransmissionForIdentity(peer);
  return canHear(listener, transmission, speaker);
}

let activeIdentity: RadioIdentity | null = null;

export function getActiveRadioIdentity(): RadioIdentity | null {
  return activeIdentity;
}

export interface JoinRadioOptions {
  name?: string;
  callsign?: string;
  role?: 'PLAYER' | 'COPOM';
  copomTargetChannel?: RadioChannel;
}

export async function joinRadio(
  channel: RadioChannel | 'COPOM',
  options?: JoinRadioOptions
): Promise<RadioIdentity> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Faça login com Google para acessar o rádio operacional.');
  }

  const role: 'PLAYER' | 'COPOM' =
    options?.role ?? (channel === 'COPOM' ? 'COPOM' : 'PLAYER');
  const resolvedChannel: RadioChannel | 'COPOM' =
    role === 'COPOM' ? 'COPOM' : channel === 'COPOM' ? 'GERAL' : channel;
  const targetChannel: RadioChannel =
    options?.copomTargetChannel ??
    (resolvedChannel === 'COPOM' ? 'POLICIA_MILITAR' : resolvedChannel);

  const cleanName = (
    options?.name ||
    activeIdentity?.name ||
    user.displayName?.split(' ')[0] ||
    'Agente'
  )
    .trim()
    .slice(0, 40);
  const cleanCallsign = (
    options?.callsign ||
    activeIdentity?.callsign ||
    getChannelMeta(resolvedChannel).defaultCallsign
  )
    .trim()
    .toUpperCase()
    .slice(0, 24);

  setPushToTalk(false);

  const path = `radioUnits/${user.uid}`;
  const unitRef = doc(db, 'radioUnits', user.uid);
  try {
    const existing = await getDoc(unitRef).catch(() => null);
    if (existing?.exists()) {
      await updateDoc(unitRef, {
        name: cleanName,
        callsign: cleanCallsign,
        channel: resolvedChannel,
        role,
        active: true,
        transmitting: false,
        copomTargetChannel: targetChannel,
        copomTargetUserId: '',
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(unitRef, {
        userId: user.uid,
        name: cleanName,
        callsign: cleanCallsign,
        channel: resolvedChannel,
        role,
        active: true,
        transmitting: false,
        copomTargetChannel: targetChannel,
        copomTargetUserId: '',
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleRadioFirestoreError(error, RadioOperationType.WRITE, path);
  }

  activeIdentity = {
    userId: user.uid,
    name: cleanName,
    callsign: cleanCallsign,
    channel: resolvedChannel,
    role,
    transmitting: false,
    copomTargetChannel: targetChannel,
    copomTargetUserId: '',
  };

  return activeIdentity;
}

export async function leaveRadio(): Promise<void> {
  const uid = auth.currentUser?.uid ?? activeIdentity?.userId;
  activeIdentity = null;
  setPushToTalk(false);
  stopMicrophone();
  if (!uid) return;
  try {
    await deleteDoc(doc(db, 'radioUnits', uid));
  } catch {
    // Best-effort cleanup on disconnect
  }
}

export async function startTransmission(): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid || !activeIdentity) return;

  const user = toRadioUser(activeIdentity);
  const transmission = buildTransmissionForIdentity(activeIdentity);
  if (!canTransmit(user, transmission)) {
    setPushToTalk(false);
    return;
  }

  setPushToTalk(true);
  activeIdentity = { ...activeIdentity, transmitting: true };
  const path = `radioUnits/${uid}`;
  try {
    await updateDoc(doc(db, 'radioUnits', uid), {
      transmitting: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleRadioFirestoreError(error, RadioOperationType.UPDATE, path);
  }
}

export async function stopTransmission(): Promise<void> {
  setPushToTalk(false);
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  if (activeIdentity) {
    activeIdentity = { ...activeIdentity, transmitting: false };
  }
  try {
    await updateDoc(doc(db, 'radioUnits', uid), {
      transmitting: false,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore if already left radio
  }
}

export async function callCopom(message?: string): Promise<string> {
  const user = auth.currentUser;
  if (!user || !activeIdentity) {
    throw new Error('Entre em um canal de rádio antes de chamar o COPOM.');
  }
  if (activeIdentity.role !== 'PLAYER' || activeIdentity.channel === 'COPOM') {
    throw new Error('Somente equipes operacionais podem chamar o COPOM.');
  }

  // Prevent duplicate open calls from the same operational unit
  try {
    const existingSnap = await getDocs(
      query(collection(db, 'radioCalls'), where('callerId', '==', user.uid), limit(20))
    );
    const openCall = existingSnap.docs.find(d => {
      const status = (d.data() as { status?: string }).status;
      return status === 'WAITING' || status === 'ANSWERED';
    });
    if (openCall) {
      return openCall.id;
    }
  } catch (error) {
    handleRadioFirestoreError(error, RadioOperationType.LIST, 'radioCalls');
  }

  const callId = `call_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const cleanMessage = (message || '').trim().slice(0, 200);
  const path = `radioCalls/${callId}`;

  try {
    await setDoc(doc(db, 'radioCalls', callId), {
      id: callId,
      callerId: user.uid,
      callerName: activeIdentity.name,
      callsign: activeIdentity.callsign,
      channel: activeIdentity.channel,
      message: cleanMessage,
      status: 'WAITING',
      answeredByUid: '',
      answeredByName: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleRadioFirestoreError(error, RadioOperationType.CREATE, path);
  }

  return callId;
}

export async function answerCopomCall(callId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !activeIdentity || activeIdentity.role !== 'COPOM') {
    throw new Error('Apenas operadores COPOM podem atender chamadas.');
  }

  const path = `radioCalls/${callId}`;
  const callRef = doc(db, 'radioCalls', callId);
  try {
    const snap = await getDoc(callRef);
    if (!snap.exists()) return;
    const callData = snap.data() as {
      callerId?: string;
      channel?: RadioChannel;
      status?: string;
    };
    if (callData.status !== 'WAITING') return;

    await updateDoc(callRef, {
      status: 'ANSWERED',
      answeredByUid: user.uid,
      answeredByName: activeIdentity.name.slice(0, 40),
      updatedAt: serverTimestamp(),
    });

    if (callData.channel && callData.callerId) {
      await updateDoc(doc(db, 'radioUnits', user.uid), {
        copomTargetChannel: callData.channel,
        copomTargetUserId: callData.callerId,
        updatedAt: serverTimestamp(),
      });
      activeIdentity = {
        ...activeIdentity,
        copomTargetChannel: callData.channel,
        copomTargetUserId: callData.callerId,
      };
    }
  } catch (error) {
    handleRadioFirestoreError(error, RadioOperationType.UPDATE, path);
  }
}

export async function closeCopomCall(callId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const path = `radioCalls/${callId}`;
  try {
    const callRef = doc(db, 'radioCalls', callId);
    const snap = await getDoc(callRef);
    if (!snap.exists()) return;
    const data = snap.data() as { callerId?: string; status?: string };
    if (data.status === 'CLOSED') return;

    await updateDoc(callRef, {
      status: 'CLOSED',
      updatedAt: serverTimestamp(),
    });

    if (
      activeIdentity?.role === 'COPOM' &&
      activeIdentity.copomTargetUserId &&
      data.callerId === activeIdentity.copomTargetUserId
    ) {
      await selectCopomRecipient('');
    }
  } catch (error) {
    handleRadioFirestoreError(error, RadioOperationType.UPDATE, path);
  }
}

export async function selectCopomChannel(channel: RadioChannel): Promise<void> {
  const user = auth.currentUser;
  if (!user || !activeIdentity || activeIdentity.role !== 'COPOM') return;
  const path = `radioUnits/${user.uid}`;
  try {
    await updateDoc(doc(db, 'radioUnits', user.uid), {
      copomTargetChannel: channel,
      copomTargetUserId: '',
      updatedAt: serverTimestamp(),
    });
    activeIdentity = {
      ...activeIdentity,
      copomTargetChannel: channel,
      copomTargetUserId: '',
    };
  } catch (error) {
    handleRadioFirestoreError(error, RadioOperationType.UPDATE, path);
  }
}

export async function selectCopomRecipient(userId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !activeIdentity || activeIdentity.role !== 'COPOM') return;
  const cleanId = userId.trim().slice(0, 128);
  const path = `radioUnits/${user.uid}`;
  try {
    await updateDoc(doc(db, 'radioUnits', user.uid), {
      copomTargetUserId: cleanId,
      updatedAt: serverTimestamp(),
    });
    activeIdentity = {
      ...activeIdentity,
      copomTargetUserId: cleanId,
    };
  } catch (error) {
    handleRadioFirestoreError(error, RadioOperationType.UPDATE, path);
  }
}
