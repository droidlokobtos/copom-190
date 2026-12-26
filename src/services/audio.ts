let localStream: MediaStream | null = null;

export async function startMicrophone(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Microfone indisponível. Use HTTPS.');
  }

  if (localStream) return localStream;

  localStream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
    video: false,
  });

  // O microfone começa fechado.
  localStream.getAudioTracks().forEach(track => {
    track.enabled = false;
  });

  return localStream;
}

export function setPushToTalk(active: boolean): void {
  localStream?.getAudioTracks().forEach(track => {
    track.enabled = active;
  });
}

export function getLocalStream(): MediaStream | null {
  return localStream;
}

export function stopMicrophone(): void {
  localStream?.getTracks().forEach(track => track.stop());
  localStream = null;
}
