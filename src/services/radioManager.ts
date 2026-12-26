import type {
  RadioCall,
  RadioChannel,
  RadioSession,
  RadioUser,
} from '../types/radio';

function generateCallId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `call_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export class RadioManager {
  private users = new Map<string, RadioUser>();
  private calls = new Map<string, RadioCall>();

  registerUser(session: RadioSession, socketId: string): RadioUser {
    const user: RadioUser = {
      id: session.userId,
      name: session.name,
      callsign: session.callsign,
      role: session.role,
      channel: session.channel,
      socketId,
    };

    this.users.set(user.id, user);

    return user;
  }

  removeUser(userId: string): void {
    this.users.delete(userId);
  }

  getUser(userId: string): RadioUser | undefined {
    return this.users.get(userId);
  }

  getUserBySocket(socketId: string): RadioUser | undefined {
    return [...this.users.values()].find(user => user.socketId === socketId);
  }

  getUsers(): RadioUser[] {
    return [...this.users.values()];
  }

  getUsersByChannel(channel: RadioChannel): RadioUser[] {
    return [...this.users.values()].filter(
      user => user.role === 'PLAYER' && user.channel === channel
    );
  }

  getCopomUsers(): RadioUser[] {
    return [...this.users.values()].filter(user => user.role === 'COPOM');
  }

  createCall(caller: RadioUser, message?: string): RadioCall {
    if (caller.role !== 'PLAYER' || !caller.channel) {
      throw new Error('Somente equipes operacionais podem chamar o COPOM.');
    }

    const existingCall = [...this.calls.values()].find(
      call => call.callerId === caller.id && call.status !== 'CLOSED'
    );

    if (existingCall) {
      return existingCall;
    }

    const call: RadioCall = {
      id: generateCallId(),
      callerId: caller.id,
      callerName: caller.name,
      callsign: caller.callsign,
      channel: caller.channel,
      message,
      status: 'WAITING',
      createdAt: new Date().toISOString(),
    };

    this.calls.set(call.id, call);

    return call;
  }

  answerCall(callId: string, copom: RadioUser): RadioCall {
    this.assertCopom(copom);

    const call = this.calls.get(callId);

    if (!call) {
      throw new Error('Chamada não encontrada.');
    }

    if (call.status !== 'WAITING') {
      throw new Error('Esta chamada já foi atendida ou encerrada.');
    }

    call.status = 'ANSWERED';
    call.answeredAt = new Date().toISOString();
    call.answeredBy = copom.id;

    return call;
  }

  closeCall(callId: string, copom: RadioUser): RadioCall {
    this.assertCopom(copom);

    const call = this.calls.get(callId);

    if (!call) {
      throw new Error('Chamada não encontrada.');
    }

    call.status = 'CLOSED';
    call.closedAt = new Date().toISOString();

    return call;
  }

  getCall(callId: string): RadioCall | undefined {
    return this.calls.get(callId);
  }

  getCallQueue(): RadioCall[] {
    return [...this.calls.values()]
      .filter(call => call.status !== 'CLOSED')
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  selectTargetChannel(copom: RadioUser, channel: RadioChannel): RadioChannel {
    this.assertCopom(copom);
    return channel;
  }

  selectTargetUser(copom: RadioUser, userId: string): RadioUser {
    this.assertCopom(copom);

    const target = this.users.get(userId);

    if (!target || target.role !== 'PLAYER') {
      throw new Error('Destinatário operacional não encontrado.');
    }

    return target;
  }

  private assertCopom(user: RadioUser): void {
    if (user.role !== 'COPOM') {
      throw new Error('Acesso permitido somente ao COPOM.');
    }
  }
}
