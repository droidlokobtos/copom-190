import React, { useEffect, useRef, useState } from 'react';
import { Mic, Radio as RadioIcon, Volume2 } from 'lucide-react';
import { sendOnlineRadioMessage, subscribeOnlineRadio } from '../firebase';

interface RadioPTTProps {
  code: string;
  name: string;
}

export const RadioPTT: React.FC<RadioPTTProps> = ({ code, name }) => {
  const [status, setStatus] = useState('Canal livre');
  const [transmitting, setTransmitting] = useState(false);
  const [lastAudio, setLastAudio] = useState('');
  const [lastSender, setLastSender] = useState('');
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const holdingRef = useRef(false);

  const playAudio = (audio: string) => {
    const el = new Audio(audio);
    el.play().catch(() => setStatus('Toque em "Ouvir última"'));
  };

  useEffect(() => {
    if (!code) return;
    return subscribeOnlineRadio(
      code,
      msg => {
        setStatus(`Rádio: ${msg.name}`);
        setLastSender(msg.name);
        setLastAudio(msg.audio);
        playAudio(msg.audio);
      },
      () => setStatus('Rádio sem permissão. Confira as regras.')
    );
  }, [code]);

  // Clean up any active mic stream/timer if component unmounts mid-transmission
  useEffect(() => {
    return () => {
      holdingRef.current = false;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (recorderRef.current?.state === 'recording') {
        recorderRef.current.stop();
      }
      streamRef.current?.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    };
  }, []);

  const stopTracks = () => {
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
  };

  async function press() {
    if (holdingRef.current) return;
    holdingRef.current = true;
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        holdingRef.current = false;
        setStatus('Gravação de áudio não suportada neste navegador.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      if (!holdingRef.current) {
        stopTracks();
        return;
      }

      const supportedMime = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(t =>
        MediaRecorder.isTypeSupported(t)
      );
      const options: MediaRecorderOptions = supportedMime
        ? { mimeType: supportedMime, audioBitsPerSecond: 24000 }
        : { audioBitsPerSecond: 24000 };

      const recorder = new MediaRecorder(stream, options);
      const parts: Blob[] = [];
      recorder.ondataavailable = e => {
        if (e.data && e.data.size > 0) parts.push(e.data);
      };
      recorder.onstop = () => {
        if (timerRef.current !== null) {
          window.clearTimeout(timerRef.current);
          timerRef.current = null;
        }
        stopTracks();
        setTransmitting(false);

        if (parts.length === 0) {
          setStatus('Canal livre');
          return;
        }

        const blobType =
          recorder.mimeType && recorder.mimeType.startsWith('audio/')
            ? recorder.mimeType
            : 'audio/webm';
        const blob = new Blob(parts, { type: blobType });
        const reader = new FileReader();
        reader.onload = () => {
          const audio = String(reader.result || '');
          if (!audio.startsWith('data:audio/')) {
            setStatus('Formato de áudio inválido.');
            return;
          }
          if (audio.length > 900000) {
            setStatus('Mensagem longa demais.');
            return;
          }
          setStatus('Enviando...');
          void sendOnlineRadioMessage(code, name, audio)
            .then(() => setStatus('Mensagem enviada'))
            .catch(() => setStatus('Falha ao enviar.'));
        };
        reader.readAsDataURL(blob);
      };

      recorder.start();
      recorderRef.current = recorder;
      setTransmitting(true);
      setStatus('Transmitindo...');
      timerRef.current = window.setTimeout(() => {
        if (recorder.state === 'recording') {
          holdingRef.current = false;
          recorder.stop();
        }
      }, 10000);
    } catch {
      holdingRef.current = false;
      setTransmitting(false);
      stopTracks();
      setStatus('Libere o microfone no navegador.');
    }
  }

  function releaseButton() {
    holdingRef.current = false;
    if (recorderRef.current?.state === 'recording') {
      recorderRef.current.stop();
    }
  }

  return (
    <section className="pb-3 mb-1 border-b border-white/10 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
          <RadioIcon className={`w-3.5 h-3.5 ${transmitting ? 'text-red-400 animate-pulse' : 'text-blue-400'}`} />
          <span>Rádio PTT</span>
        </div>
        {transmitting && (
          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-600 text-white uppercase">
            NO AR
          </span>
        )}
      </div>

      <button
        type="button"
        onPointerDown={e => {
          e.currentTarget.setPointerCapture(e.pointerId);
          void press();
        }}
        onPointerUp={releaseButton}
        onPointerCancel={releaseButton}
        onContextMenu={e => e.preventDefault()}
        className={`w-full py-4 px-3 rounded-xl border font-bold text-xs flex flex-col items-center justify-center gap-1.5 touch-none select-none transition-colors cursor-pointer ${
          transmitting
            ? 'bg-red-600 border-red-400 text-white shadow-lg shadow-red-900/40'
            : 'bg-[#0f223d] hover:bg-[#19355e] border-blue-500/40 text-blue-100'
        }`}
      >
        <Mic className={`w-5 h-5 ${transmitting ? 'animate-pulse' : ''}`} />
        <span>{transmitting ? 'Solte para enviar' : 'Segure para falar'}</span>
      </button>

      <p role="status" className="text-[11px] text-slate-300 font-mono truncate">
        {status}
      </p>

      {lastAudio && (
        <button
          type="button"
          onClick={() => playAudio(lastAudio)}
          className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg bg-[#0e1b2f] hover:bg-[#172a47] border border-white/15 text-[11px] font-medium text-slate-200 cursor-pointer"
        >
          <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
          Ouvir última{lastSender ? ` (${lastSender})` : ''}
        </button>
      )}
    </section>
  );
};
