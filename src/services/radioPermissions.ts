import type {
  RadioChannel,
  RadioRole,
  RadioTransmission,
  RadioUser,
} from '../types/radio';

export type { RadioChannel, RadioRole, RadioTransmission, RadioUser };
export type Transmission = RadioTransmission;

export function canTransmit(
  user: RadioUser,
  transmission: RadioTransmission
): boolean {
  if (user.id !== transmission.speakerId) {
    return false;
  }

  if (user.role === 'COPOM') {
    return Boolean(transmission.targetChannel || transmission.targetUserId);
  }

  return (
    user.channel !== null &&
    user.channel === transmission.sourceChannel &&
    !transmission.targetUserId &&
    !transmission.targetChannel
  );
}

export function canHear(
  listener: RadioUser,
  transmission: RadioTransmission,
  speaker: RadioUser
): boolean {
  if (listener.id === speaker.id) {
    return false;
  }

  // COPOM monitora todos os canais.
  if (listener.role === 'COPOM') {
    return true;
  }

  // Jogador só recebe transmissões do próprio canal.
  if (speaker.role === 'PLAYER') {
    return listener.channel === transmission.sourceChannel;
  }

  // Transmissão do COPOM direcionada a um jogador.
  if (transmission.targetUserId) {
    return listener.id === transmission.targetUserId;
  }

  // Resposta do COPOM direcionada a um canal.
  if (transmission.targetChannel) {
    return listener.channel === transmission.targetChannel;
  }

  return false;
}
