export type RadioRole = 'PLAYER' | 'COPOM';

export type RadioChannel =
  | 'BOMBEIROS'
  | 'POLICIA_CIVIL'
  | 'POLICIA_MILITAR'
  | 'SAMU'
  | 'DEFESA_CIVIL'
  | 'GERAL';

export type RadioCallStatus = 'WAITING' | 'ANSWERED' | 'CLOSED';

export interface RadioUser {
  id: string;
  name: string;
  callsign: string;
  role: RadioRole;
  channel: RadioChannel | null;
  socketId: string;
}

export interface RadioCall {
  id: string;
  callerId: string;
  callerName: string;
  callsign: string;
  channel: RadioChannel;
  message?: string;
  status: RadioCallStatus;
  createdAt: string;
  answeredAt?: string;
  answeredBy?: string;
  closedAt?: string;
  answeredByUid?: string;
  answeredByName?: string;
}

export interface RadioTransmission {
  speakerId: string;
  sourceChannel: RadioChannel;
  targetChannel?: RadioChannel;
  targetUserId?: string;
}

export interface RadioSession {
  userId: string;
  name: string;
  callsign: string;
  role: RadioRole;
  channel: RadioChannel | null;
}
