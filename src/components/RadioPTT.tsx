import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Power, Radio as RadioIcon } from 'lucide-react';
import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { auth, db, sanitizeOnlineRoomCode } from '../firebase';

// STUN é gratuito. Se algum aparelho não conectar, acrescente aqui um servidor TURN.
const ICE: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};

type Peer = { pc: RTCPeerConnection; sid: string; audio: HTMLAudioElement };

interface RadioPTTProps {
  code: string;
  name: string;
}

export const RadioPTT: React.FC<RadioPTTProps> = ({ code }) => {
  const [mic, setMic] = useState<MediaStream | null>(null);
  const [talking, setTalking] = useState(false);
  const [online, setOnline] = useState(0);
  const [error, setError] = useState('');
  const peers = useRef(new Map<string, Peer>());

  async function turnOn() {
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === 'undefined') {
        setError('Rádio WebRTC não suportado neste navegador.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      stream.getAudioTracks().forEach(t => (t.enabled = false));
      setError('');
      setMic(stream);
    } catch {
      setError('Microfone bloqueado. Abra o app em uma aba própria e permita o microfone.');
    }
  }

  function turnOff() {
    setTalking(false);
    setOnline(0);
    setMic(prev => {
      prev?.getTracks().forEach(t => t.stop());
      return null;
    });
  }

  useEffect(() => {
    if (!mic) return;
    const me = auth.currentUser?.uid;
    const roomCode = sanitizeOnlineRoomCode(code);
    if (!me || roomCode.length < 4) return;

    let active = true;
    let first = true;

    const count = () =>
      setOnline(
        [...peers.current.values()].filter(p => p.pc.connectionState === 'connected').length
      );

    const create = (other: string, sid: string) => {
      peers.current.get(other)?.pc.close();
      const pc = new RTCPeerConnection(ICE);
      const audio = new Audio();
      mic.getTracks().forEach(t => pc.addTrack(t, mic));
      pc.ontrack = e => {
        audio.srcObject = e.streams[0];
        audio.play().catch(() => setError('Toque na tela para liberar o som.'));
      };
      pc.onconnectionstatechange = () => {
        count();
        if (pc.connectionState === 'failed') {
          setError('Um aparelho não conectou. A rede dele pode exigir TURN.');
        }
      };
      peers.current.set(other, { pc, sid, audio });
      return pc;
    };

    // Espera reunir os endereços de rede para enviar tudo de uma vez
    const gathered = (pc: RTCPeerConnection) =>
      new Promise<void>(done => {
        if (pc.iceGatheringState === 'complete') return done();
        const onState = () => {
          if (pc.iceGatheringState === 'complete') {
            pc.removeEventListener('icegatheringstatechange', onState);
            done();
          }
        };
        pc.addEventListener('icegatheringstatechange', onState);
        window.setTimeout(() => {
          pc.removeEventListener('icegatheringstatechange', onState);
          done();
        }, 3000);
      });

    const send = (to: string, type: 'offer' | 'answer', sid: string, sdp: string) =>
      setDoc(doc(db, 'rooms', roomCode, 'signals', `${me}_${to}`), {
        from: me,
        to,
        roomCode,
        type,
        sid,
        sdp,
        updatedAt: serverTimestamp(),
      });

    const fail = () => setError('Falha no rádio. Confira as regras do Firestore.');

    const stop = onSnapshot(
      query(collection(db, 'rooms', roomCode, 'signals'), where('to', '==', me)),
      snap => {
        if (first) {
          first = false;
          return; // sinais antigos são ignorados
        }
        snap.docChanges().forEach(async change => {
          if (change.type === 'removed') return;
          const m = change.doc.data() as {
            from?: string;
            type?: string;
            sid?: string;
            sdp?: string;
          };
          if (!m.from || !m.sid || !m.sdp) return;
          const current = peers.current.get(m.from);
          try {
            if (m.type === 'offer') {
              if (current?.pc.signalingState === 'have-local-offer' && me < m.from) return;
              const pc = create(m.from, m.sid);
              await pc.setRemoteDescription({ type: 'offer', sdp: m.sdp });
              await pc.setLocalDescription(await pc.createAnswer());
              await gathered(pc);
              if (active && pc.localDescription?.sdp) {
                await send(m.from, 'answer', m.sid, pc.localDescription.sdp);
              }
            } else if (
              m.type === 'answer' &&
              current?.sid === m.sid &&
              current.pc.signalingState === 'have-local-offer'
            ) {
              await current.pc.setRemoteDescription({ type: 'answer', sdp: m.sdp });
            }
          } catch {
            fail();
          }
        });
      },
      fail
    );

    // Quem liga o rádio chama os demais participantes da sala
    getDocs(
      query(collection(db, 'rooms', roomCode, 'players'), where('roomCode', '==', roomCode))
    )
      .then(s => {
        s.docs.forEach(async d => {
          if (d.id === me || !active) return;
          try {
            const sid = Math.random().toString(36).slice(2);
            const pc = create(d.id, sid);
            await pc.setLocalDescription(await pc.createOffer());
            await gathered(pc);
            if (active && pc.signalingState === 'have-local-offer' && pc.localDescription?.sdp) {
              await send(d.id, 'offer', sid, pc.localDescription.sdp);
            }
          } catch {
            fail();
          }
        });
      })
      .catch(fail);

    return () => {
      active = false;
      stop();
      peers.current.forEach(p => {
        p.pc.close();
        p.audio.srcObject = null;
      });
      peers.current.clear();
      mic.getTracks().forEach(t => t.stop());
    };
  }, [mic, code]);

  const talk = (on: boolean) => {
    mic?.getAudioTracks().forEach(t => (t.enabled = on));
    setTalking(on);
    if (on) {
      peers.current.forEach(p => p.audio.play().catch(() => {}));
    }
  };

  return (
    <section className="pb-3 mb-1 border-b border-white/10 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
          <RadioIcon
            className={`w-3.5 h-3.5 ${
              talking
                ? 'text-red-400 animate-pulse'
                : mic
                  ? 'text-emerald-400'
                  : 'text-blue-400'
            }`}
          />
          <span>Rádio</span>
        </div>
        {mic && (
          <button
            type="button"
            onClick={turnOff}
            title="Desligar rádio"
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-700/70 hover:bg-slate-600 text-[10px] font-medium text-slate-200 cursor-pointer"
          >
            <Power className="w-3 h-3" />
            Desligar
          </button>
        )}
      </div>

      {!mic ? (
        <button
          type="button"
          onClick={() => void turnOn()}
          className="w-full py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <MicOff className="w-4 h-4" />
          Ligar rádio
        </button>
      ) : (
        <>
          <button
            type="button"
            onPointerDown={e => {
              e.currentTarget.setPointerCapture(e.pointerId);
              talk(true);
            }}
            onPointerUp={() => talk(false)}
            onPointerCancel={() => talk(false)}
            onContextMenu={e => e.preventDefault()}
            className={`w-full py-4 px-3 rounded-xl border font-bold text-xs flex flex-col items-center justify-center gap-1.5 touch-none select-none transition-colors cursor-pointer ${
              talking
                ? 'bg-red-600 border-red-400 text-white shadow-lg shadow-red-900/40'
                : 'bg-[#0f223d] hover:bg-[#19355e] border-emerald-500/40 text-emerald-100'
            }`}
          >
            <Mic className={`w-5 h-5 ${talking ? 'animate-pulse' : ''}`} />
            <span>{talking ? 'No ar' : 'Segure para falar'}</span>
          </button>
          <p role="status" className="text-[11px] text-slate-300 font-mono">
            Conectados: {online}
          </p>
        </>
      )}

      {error && (
        <p
          role="alert"
          onClick={() => setError('')}
          className="text-[11px] text-amber-300 leading-snug cursor-pointer"
        >
          {error}
        </p>
      )}
    </section>
  );
};
