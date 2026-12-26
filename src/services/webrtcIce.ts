// STUN é gratuito. Se algum aparelho não conectar, configure VITE_TURN_URL ou cole o endpoint TURN abaixo.
const DEFAULT_STUN: RTCIceServer = { urls: 'stun:stun.l.google.com:19302' };

// Para redes móveis (4G/5G): configure VITE_TURN_URL ou cole o endereço de credenciais TURN (ex.: Metered)
const TURN_URL: string = (import.meta.env.VITE_TURN_URL as string | undefined) || '';

export const ICE: RTCConfiguration = {
  iceServers: [DEFAULT_STUN],
};

export async function loadTurnServers(): Promise<string | null> {
  if (!TURN_URL.trim()) {
    ICE.iceServers = [DEFAULT_STUN];
    return null;
  }

  try {
    const res = await fetch(TURN_URL.trim());
    if (!res.ok) throw new Error('TURN HTTP error');
    const servers = (await res.json()) as unknown;
    if (Array.isArray(servers) && servers.length > 0) {
      ICE.iceServers = [DEFAULT_STUN, ...(servers as RTCIceServer[])];
      return null;
    }
    ICE.iceServers = [DEFAULT_STUN];
    return 'TURN indisponível. Usando só a conexão direta.';
  } catch {
    ICE.iceServers = [DEFAULT_STUN];
    return 'TURN indisponível. Usando só a conexão direta.';
  }
}
