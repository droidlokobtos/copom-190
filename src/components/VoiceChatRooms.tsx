import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Headphones,
  Mic,
  MicOff,
  PhoneCall,
  PhoneOff,
  Radio,
  Shield,
  UserCheck,
  Volume2,
  X,
} from 'lucide-react';
import { User, signInWithPopup } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { auth, db, googleProvider } from '../firebase';
import { setPushToTalk, startMicrophone, stopMicrophone } from '../services/audio';
import { ICE, loadTurnServers } from '../services/webrtcIce';
import {
  RADIO_CHANNELS,
  RadioCall,
  RadioChannel,
  RadioIdentity,
  answerCopomCall,
  callCopom,
  closeCopomCall,
  formatRadioTimestamp,
  getChannelMeta,
  joinRadio,
  leaveRadio,
  selectCopomChannel,
  selectCopomRecipient,
  shouldHearRadioPeer,
  startTransmission,
  stopTransmission,
} from '../services/radio';

type Peer = {
  pc: RTCPeerConnection;
  sid: string;
  audio: HTMLAudioElement;
};

function playCopomAlertTone() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [880, 1175].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.08, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.12);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.13);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 500);
  } catch {
    // Ignore audio context restriction before gesture
  }
}

interface VoiceChatRoomsProps {
  currentUser: User | null;
  onExit: () => void;
}

export const VoiceChatRooms: React.FC<VoiceChatRoomsProps> = ({ currentUser, onExit }) => {
  const [username, setUsername] = useState(() =>
    currentUser?.displayName ? currentUser.displayName.split(' ')[0].slice(0, 40) : ''
  );
  const [callsign, setCallsign] = useState('VTR-190');
  const [selectedRole, setSelectedRole] = useState<'PLAYER' | 'COPOM'>('PLAYER');
  const [selectedLoginChannel, setSelectedLoginChannel] = useState<RadioChannel>('BOMBEIROS');
  const [entered, setEntered] = useState(false);

  const [myIdentity, setMyIdentity] = useState<RadioIdentity | null>(null);
  const [activeStream, setActiveStream] = useState<MediaStream | null>(null);
  const [units, setUnits] = useState<RadioIdentity[]>([]);
  const [calls, setCalls] = useState<RadioCall[]>([]);
  const [copomMessage, setCopomMessage] = useState('');
  const [microphoneActive, setMicrophoneActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [callingCopom, setCallingCopom] = useState(false);
  const [error, setError] = useState('');

  const peersRef = useRef(new Map<string, Peer>());
  const talkingRef = useRef(false);
  const knownWaitingCallsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!username && currentUser?.displayName) {
      setUsername(currentUser.displayName.split(' ')[0].slice(0, 40));
    }
  }, [currentUser, username]);

  // Keep my live identity synchronized with Firestore units list
  const liveMe = useMemo<RadioIdentity | null>(() => {
    if (!myIdentity) return null;
    const synced = units.find(u => u.userId === myIdentity.userId);
    return synced ?? myIdentity;
  }, [myIdentity, units]);

  // 1. Subscribe to all active radio units once authenticated & inside platform
  useEffect(() => {
    if (!entered || !auth.currentUser) return;
    const unsub = onSnapshot(
      query(collection(db, 'radioUnits'), where('active', '==', true), limit(100)),
      snap => {
        const list: RadioIdentity[] = snap.docs.map(d => {
          const data = d.data() as Partial<RadioIdentity>;
          return {
            userId: data.userId || d.id,
            name: data.name || 'Agente',
            callsign: data.callsign || 'OPS',
            channel: (data.channel as RadioChannel | 'COPOM') || 'GERAL',
            role: data.role === 'COPOM' ? 'COPOM' : 'PLAYER',
            transmitting: Boolean(data.transmitting),
            copomTargetChannel: (data.copomTargetChannel as RadioChannel) || 'POLICIA_MILITAR',
            copomTargetUserId: data.copomTargetUserId || '',
          };
        });
        setUnits(list);
      },
      () => {
        setError('Não foi possível sincronizar as unidades conectadas ao rádio.');
      }
    );
    return unsub;
  }, [entered, currentUser?.uid, myIdentity?.userId]);

  // 2. Subscribe to COPOM call queue (COPOM sees active queue; PLAYER sees own calls)
  useEffect(() => {
    const meUid = auth.currentUser?.uid;
    if (!myIdentity || !meUid) {
      setCalls([]);
      knownWaitingCallsRef.current.clear();
      return;
    }

    const q =
      myIdentity.role === 'COPOM'
        ? query(
            collection(db, 'radioCalls'),
            where('status', 'in', ['WAITING', 'ANSWERED']),
            limit(50)
          )
        : query(collection(db, 'radioCalls'), where('callerId', '==', meUid), limit(25));

    const unsub = onSnapshot(
      q,
      snap => {
        const list: RadioCall[] = snap.docs
          .map(d => {
            const data = d.data() as Record<string, unknown>;
            const status = ((data.status as RadioCall['status']) ||
              'WAITING') as RadioCall['status'];
            const updatedIso = formatRadioTimestamp(data.updatedAt);
            const answeredByName = (data.answeredByName as string) || '';
            return {
              id: (data.id as string) || d.id,
              callerId: (data.callerId as string) || '',
              callerName: (data.callerName as string) || 'Agente',
              callsign: (data.callsign as string) || 'VTR',
              channel: ((data.channel as RadioChannel) || 'GERAL') as RadioChannel,
              message: (data.message as string) || '',
              createdAt: formatRadioTimestamp(data.createdAt),
              status,
              answeredByUid: (data.answeredByUid as string) || '',
              answeredByName,
              answeredBy: answeredByName || undefined,
              answeredAt: status === 'ANSWERED' ? updatedIso : undefined,
              closedAt: status === 'CLOSED' ? updatedIso : undefined,
            };
          })
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

        if (myIdentity.role === 'COPOM') {
          let hasNewWaiting = false;
          for (const c of list) {
            if (c.status === 'WAITING' && !knownWaitingCallsRef.current.has(c.id)) {
              hasNewWaiting = true;
            }
          }
          if (knownWaitingCallsRef.current.size > 0 && hasNewWaiting) {
            playCopomAlertTone();
          }
          knownWaitingCallsRef.current = new Set(
            list.filter(c => c.status === 'WAITING').map(c => c.id)
          );
        }

        setCalls(list);
      },
      () => {
        // Ignore transient permission check during role switch
      }
    );

    return unsub;
  }, [myIdentity?.role, myIdentity?.userId]);

  // 3. WebRTC Signaling listener for /radioSignals
  useEffect(() => {
    if (!myIdentity || !activeStream) return;
    const meUid = auth.currentUser?.uid;
    if (!meUid) return;

    let mounted = true;
    let firstSignalSnap = true;

    const createPeer = (otherUid: string, sid: string) => {
      const existing = peersRef.current.get(otherUid);
      if (existing) {
        existing.pc.close();
        existing.audio.srcObject = null;
      }
      const pc = new RTCPeerConnection(ICE);
      const audio = new Audio();
      audio.muted = true;
      activeStream.getTracks().forEach(track => pc.addTrack(track, activeStream));
      pc.ontrack = e => {
        audio.srcObject = e.streams[0];
        audio.play().catch(() => {
          setError('Clique ou segure o botão de rádio para liberar o áudio das unidades.');
        });
      };
      peersRef.current.set(otherUid, { pc, sid, audio });
      return pc;
    };

    const waitIceGathered = (pc: RTCPeerConnection) =>
      new Promise<void>(done => {
        if (pc.iceGatheringState === 'complete') return done();
        const handler = () => {
          if (pc.iceGatheringState === 'complete') {
            pc.removeEventListener('icegatheringstatechange', handler);
            done();
          }
        };
        pc.addEventListener('icegatheringstatechange', handler);
        window.setTimeout(() => {
          pc.removeEventListener('icegatheringstatechange', handler);
          done();
        }, 3000);
      });

    const sendSignal = (to: string, type: 'offer' | 'answer', sid: string, sdp: string) =>
      setDoc(doc(db, 'radioSignals', `${meUid}_${to}`), {
        from: meUid,
        to,
        type,
        sid,
        sdp,
        updatedAt: serverTimestamp(),
      });

    const unsubSignals = onSnapshot(
      query(collection(db, 'radioSignals'), where('to', '==', meUid), limit(100)),
      snap => {
        if (firstSignalSnap) {
          firstSignalSnap = false;
          return;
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
          const current = peersRef.current.get(m.from);
          try {
            if (m.type === 'offer') {
              if (current?.pc.signalingState === 'have-local-offer' && meUid < m.from) return;
              const pc = createPeer(m.from, m.sid);
              await pc.setRemoteDescription({ type: 'offer', sdp: m.sdp });
              await pc.setLocalDescription(await pc.createAnswer());
              await waitIceGathered(pc);
              if (mounted && pc.localDescription?.sdp) {
                await sendSignal(m.from, 'answer', m.sid, pc.localDescription.sdp);
              }
            } else if (
              m.type === 'answer' &&
              current?.sid === m.sid &&
              current.pc.signalingState === 'have-local-offer'
            ) {
              await current.pc.setRemoteDescription({ type: 'answer', sdp: m.sdp });
            }
          } catch {
            // Ignore transient handshake race
          }
        });
      },
      () => {
        setError('Falha na sinalização de voz do rádio.');
      }
    );

    return () => {
      mounted = false;
      unsubSignals();
      peersRef.current.forEach(p => {
        p.pc.close();
        p.audio.srcObject = null;
      });
      peersRef.current.clear();
    };
  }, [myIdentity?.userId, activeStream]);

  // 4. Maintain glare-free peer mesh & live channel/COPOM audio routing
  useEffect(() => {
    if (!liveMe || !activeStream) return;
    const meUid = liveMe.userId;
    const activeIds = new Set(units.map(u => u.userId));

    // Close peers who left the radio
    peersRef.current.forEach((peer, uid) => {
      if (!activeIds.has(uid)) {
        peer.pc.close();
        peer.audio.srcObject = null;
        peersRef.current.delete(uid);
      }
    });

    const waitIceGathered = (pc: RTCPeerConnection) =>
      new Promise<void>(done => {
        if (pc.iceGatheringState === 'complete') return done();
        const handler = () => {
          if (pc.iceGatheringState === 'complete') {
            pc.removeEventListener('icegatheringstatechange', handler);
            done();
          }
        };
        pc.addEventListener('icegatheringstatechange', handler);
        window.setTimeout(() => {
          pc.removeEventListener('icegatheringstatechange', handler);
          done();
        }, 3000);
      });

    // Establish offers deterministically (higher UID offers to lower UID) & route audio mute
    units.forEach(other => {
      if (other.userId === meUid) return;

      const existing = peersRef.current.get(other.userId);
      if (existing) {
        existing.audio.muted = !shouldHearRadioPeer(liveMe, other);
        return;
      }

      if (meUid > other.userId) {
        const sid = Math.random().toString(36).slice(2);
        const pc = new RTCPeerConnection(ICE);
        const audio = new Audio();
        audio.muted = !shouldHearRadioPeer(liveMe, other);
        activeStream.getTracks().forEach(track => pc.addTrack(track, activeStream));
        pc.ontrack = e => {
          audio.srcObject = e.streams[0];
          audio.play().catch(() => {});
        };
        peersRef.current.set(other.userId, { pc, sid, audio });

        void (async () => {
          try {
            await pc.setLocalDescription(await pc.createOffer());
            await waitIceGathered(pc);
            if (pc.signalingState === 'have-local-offer' && pc.localDescription?.sdp) {
              await setDoc(doc(db, 'radioSignals', `${meUid}_${other.userId}`), {
                from: meUid,
                to: other.userId,
                type: 'offer',
                sid,
                sdp: pc.localDescription.sdp,
                updatedAt: serverTimestamp(),
              });
            }
          } catch {
            // Ignore transient peer failure
          }
        })();
      }
    });
  }, [liveMe, units, activeStream]);

  // Clean up on unmount or browser tab close
  useEffect(() => {
    const onUnload = () => {
      void leaveRadio();
    };
    window.addEventListener('pagehide', onUnload);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.removeEventListener('pagehide', onUnload);
      window.removeEventListener('beforeunload', onUnload);
      void leaveRadio();
    };
  }, []);

  const handlePushToTalk = useCallback(async (active: boolean) => {
    if (!myIdentity) return;
    if (talkingRef.current === active) return;
    talkingRef.current = active;
    setMicrophoneActive(active);
    if (active) {
      peersRef.current.forEach(p => p.audio.play().catch(() => {}));
      await startTransmission().catch(() => {});
    } else {
      await stopTransmission().catch(() => {});
    }
  }, [myIdentity]);

  // Spacebar Push-to-Talk & window blur safety
  useEffect(() => {
    if (!myIdentity) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      e.preventDefault();
      void handlePushToTalk(true);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      e.preventDefault();
      void handlePushToTalk(false);
    };

    const onBlur = () => {
      void handlePushToTalk(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [myIdentity, handlePushToTalk]);

  async function handleConnectChannel(target: RadioChannel | 'COPOM') {
    const cleanName = username.trim().slice(0, 40);
    const cleanQraInput = callsign.trim().toUpperCase().slice(0, 24);
    if (!cleanName || !cleanQraInput) {
      setError('Informe seu nome e identificação funcional.');
      return false;
    }

    setLoading(true);
    setError('');

    try {
      if (!auth.currentUser) {
        await signInWithPopup(auth, googleProvider);
      }

      const stream = activeStream ?? (await startMicrophone());
      setPushToTalk(false);
      const turnWarning = await loadTurnServers();
      if (turnWarning) {
        setError(turnWarning);
      }

      const isCopom = target === 'COPOM';
      const nextIdentity = await joinRadio(target, {
        name: cleanName,
        callsign: cleanQraInput,
        role: isCopom ? 'COPOM' : 'PLAYER',
        copomTargetChannel: isCopom
          ? liveMe?.copomTargetChannel || selectedLoginChannel
          : target,
      });

      talkingRef.current = false;
      setActiveStream(stream);
      setMicrophoneActive(false);
      setMyIdentity(nextIdentity);
      setEntered(true);
      return true;
    } catch (err) {
      if (!activeStream) {
        stopMicrophone();
      }
      setError(
        err instanceof Error && err.message.toLowerCase().includes('microfone')
          ? err.message
          : 'Não foi possível acessar o microfone ou conectar ao rádio. Verifique as permissões.'
      );
      return false;
    } finally {
      setLoading(false);
    }
  }

  async function handleSelectCopomChannel(channel: RadioChannel) {
    setError('');
    try {
      await selectCopomChannel(channel);
      setMyIdentity(prev =>
        prev ? { ...prev, copomTargetChannel: channel, copomTargetUserId: '' } : prev
      );
    } catch {
      setError('Falha ao trocar o canal monitorado pelo COPOM.');
    }
  }

  async function handleSelectCopomRecipient(userId: string) {
    setError('');
    const nextId = liveMe?.copomTargetUserId === userId ? '' : userId;
    try {
      await selectCopomRecipient(nextId);
      setMyIdentity(prev => (prev ? { ...prev, copomTargetUserId: nextId } : prev));
    } catch {
      setError('Falha ao selecionar unidade destinatária.');
    }
  }

  async function handleCallCopom(e?: React.FormEvent) {
    e?.preventDefault();
    if (callingCopom) return;
    setCallingCopom(true);
    setError('');
    try {
      await callCopom(copomMessage.trim() || 'Solicito contato com o COPOM.');
      setCopomMessage('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao chamar o COPOM.');
    } finally {
      setCallingCopom(false);
    }
  }

  async function handleAnswerCall(callId: string) {
    setError('');
    try {
      await answerCopomCall(callId);
    } catch {
      setError('Não foi possível atender a chamada.');
    }
  }

  async function handleCloseCall(callId: string) {
    setError('');
    try {
      await closeCopomCall(callId);
    } catch {
      setError('Não foi possível encerrar a chamada.');
    }
  }

  async function handleLeaveRadio() {
    talkingRef.current = false;
    setMicrophoneActive(false);
    setMyIdentity(null);
    setActiveStream(null);
    setEntered(false);
    await leaveRadio();
  }

  async function handleExitAll() {
    await handleLeaveRadio();
    onExit();
  }

  // Channel stats
  const channelCounts = useMemo(() => {
    const counts: Record<RadioChannel | 'COPOM', number> = {
      BOMBEIROS: 0,
      POLICIA_CIVIL: 0,
      POLICIA_MILITAR: 0,
      SAMU: 0,
      DEFESA_CIVIL: 0,
      GERAL: 0,
      COPOM: 0,
    };
    units.forEach(u => {
      if (u.channel in counts) {
        counts[u.channel] += 1;
      }
    });
    return counts;
  }, [units]);

  const channelTalking = useMemo(() => {
    const talking = new Set<RadioChannel | 'COPOM'>();
    units.forEach(u => {
      if (u.transmitting) talking.add(u.channel);
    });
    return talking;
  }, [units]);

  /* ==========================================
     LOGIN / IDENTIFICATION CARD
     ========================================== */
  if (!entered || !liveMe) {
    return (
      <main
        className="min-h-full w-full flex flex-col justify-center items-center p-6 text-[#f5f7ff] overflow-y-auto"
        style={{
          background: 'radial-gradient(circle at top, #17294b 0%, #090d18 55%)',
        }}
      >
        <section className="w-full max-w-[430px] p-8 bg-[#121a2b] border border-[#26334d] rounded-[22px] text-center shadow-2xl">
          <div className="w-[66px] h-[66px] mx-auto mb-4 grid place-items-center rounded-[20px] bg-gradient-to-br from-[#3578ff] to-[#7654f6] text-[24px] font-extrabold tracking-tight text-white">
            190
          </div>
          <h1 className="m-0 text-[28px] font-extrabold tracking-tight">Rádio Central 190</h1>
          <p className="text-[#94a3bd] mt-2 mb-6 text-sm">
            Identificação da unidade operacional
          </p>

          <div className="space-y-3 text-left">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#8d9bb5] mb-1">
                Nome do operador
              </label>
              <input
                type="text"
                placeholder="Nome do operador"
                value={username}
                onChange={e => {
                  setUsername(e.target.value);
                  if (error) setError('');
                }}
                maxLength={40}
                className="w-full px-4 py-3 text-white bg-[#0b1220] border border-[#34415c] focus:border-[#5488ff] rounded-[10px] outline-none text-sm"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#8d9bb5] mb-1">
                Prefixo / identificação
              </label>
              <input
                type="text"
                placeholder={selectedRole === 'COPOM' ? 'COPOM-01' : 'VTR-190'}
                value={callsign}
                onChange={e => {
                  setCallsign(e.target.value.toUpperCase());
                  if (error) setError('');
                }}
                maxLength={24}
                className="w-full px-4 py-3 text-white bg-[#0b1220] border border-[#34415c] focus:border-[#5488ff] rounded-[10px] outline-none text-sm font-mono uppercase"
              />
            </div>

            <div>
              <label
                htmlFor="radio-role-select"
                className="block text-[11px] font-semibold uppercase tracking-wider text-[#8d9bb5] mb-1"
              >
                Perfil de acesso
              </label>
              <select
                id="radio-role-select"
                value={selectedRole}
                onChange={e => {
                  const nextRole = e.target.value as 'PLAYER' | 'COPOM';
                  setSelectedRole(nextRole);
                  if (nextRole === 'COPOM' && (!callsign.trim() || callsign === 'VTR-190')) {
                    setCallsign('COPOM-01');
                  } else if (nextRole === 'PLAYER' && (!callsign.trim() || callsign === 'COPOM-01')) {
                    setCallsign(getChannelMeta(selectedLoginChannel).defaultCallsign);
                  }
                }}
                className="w-full px-4 py-3 text-white bg-[#0b1220] border border-[#34415c] focus:border-[#5488ff] rounded-[10px] outline-none text-sm cursor-pointer"
              >
                <option value="PLAYER">Equipe operacional</option>
                <option value="COPOM">Operador COPOM</option>
              </select>
            </div>

            {selectedRole === 'PLAYER' && (
              <div>
                <label
                  htmlFor="radio-channel-select"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-[#8d9bb5] mb-1"
                >
                  Canal de comunicação
                </label>
                <select
                  id="radio-channel-select"
                  value={selectedLoginChannel}
                  onChange={e => {
                    const nextCh = e.target.value as RadioChannel;
                    setSelectedLoginChannel(nextCh);
                    const isDefault = RADIO_CHANNELS.some(c => c.defaultCallsign === callsign);
                    if (!callsign.trim() || isDefault) {
                      setCallsign(getChannelMeta(nextCh).defaultCallsign);
                    }
                  }}
                  className="w-full px-4 py-3 text-white bg-[#0b1220] border border-[#34415c] focus:border-[#5488ff] rounded-[10px] outline-none text-sm cursor-pointer"
                >
                  {RADIO_CHANNELS.map(ch => (
                    <option key={ch.id} value={ch.id}>
                      {ch.name} ({ch.id})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {error && <p className="text-[#ff7185] text-[13px] mt-3">{error}</p>}

          <button
            type="button"
            disabled={loading}
            onClick={() =>
              void handleConnectChannel(selectedRole === 'COPOM' ? 'COPOM' : selectedLoginChannel)
            }
            className="w-full py-3.5 mt-5 text-white border-0 rounded-[10px] bg-[#3978f6] hover:bg-[#4c86fa] disabled:opacity-60 font-bold text-sm transition-colors cursor-pointer"
          >
            {loading ? 'Conectando...' : 'Ligar rádio'}
          </button>

          <button
            type="button"
            onClick={onExit}
            className="w-full mt-3 py-2.5 inline-flex items-center justify-center gap-1.5 rounded-[10px] bg-transparent hover:bg-white/5 border border-white/10 text-xs font-medium text-[#94a3bd] hover:text-white transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Voltar ao Central 190
          </button>
        </section>
      </main>
    );
  }

  /* ==========================================
     MAIN OPERATIONAL RADIO & COPOM DESK
     ========================================== */
  const isCopom = liveMe?.role === 'COPOM';
  const activeChannelMeta = liveMe ? getChannelMeta(liveMe.channel) : null;
  const copomChannel = liveMe?.copomTargetChannel || 'POLICIA_MILITAR';
  const copomChannelMeta = getChannelMeta(copomChannel);
  const selectedRecipientUnit = liveMe?.copomTargetUserId
    ? units.find(u => u.userId === liveMe.copomTargetUserId) ?? null
    : null;

  // Visible units in main area
  const visibleUnits = (() => {
    if (!liveMe) return [];
    if (isCopom) {
      return units.filter(u => {
        if (u.userId === liveMe.userId) return true;
        if (u.role === 'COPOM') return true;
        if (copomChannel === 'GERAL') return true;
        return u.channel === copomChannel;
      });
    }
    return units.filter(
      u => u.channel === liveMe.channel || (u.role === 'COPOM' && shouldHearRadioPeer(liveMe, u))
    );
  })();

  const myActiveCall = !isCopom
    ? calls.find(c => c.status === 'WAITING' || c.status === 'ANSWERED') ?? null
    : null;
  const waitingCallsCount = calls.filter(c => c.status === 'WAITING').length;

  return (
    <main className="h-full w-full flex flex-col md:flex-row bg-[#090d18] text-[#f5f7ff] overflow-hidden">
      {/* Sidebar */}
      <aside className="w-full md:w-[290px] shrink-0 flex flex-col p-5 bg-[#101727] border-b md:border-b-0 md:border-r border-[#202d43] overflow-y-auto">
        <div className="flex items-center justify-between gap-3 mb-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-[42px] h-[42px] shrink-0 grid place-items-center rounded-[13px] bg-gradient-to-br from-[#3578ff] to-[#7654f6] text-white">
              <Radio className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-[17px] font-bold m-0 truncate">Rádio 190</h2>
              <span className="text-[11px] text-[#8493ad] block">Push-to-Talk</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleExitAll()}
            title="Voltar ao Central 190"
            className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-[#94a3bd] hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
        </div>

        {/* COPOM Operator Mode Switch */}
        <p className="m-0 mb-2.5 ml-2 text-[#71819d] text-[11px] font-extrabold tracking-[1.4px]">
          CENTRAL DE DESPACHO
        </p>
        <button
          type="button"
          disabled={loading}
          onClick={() => void handleConnectChannel('COPOM')}
          className={`flex items-center justify-between gap-2 w-full px-3.5 py-3 mb-5 text-left rounded-[10px] border transition-colors cursor-pointer disabled:opacity-60 ${
            isCopom
              ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-100'
              : 'bg-[#121c2e] border-[#26334d] text-[#aab7cf] hover:text-white hover:bg-[#192842]'
          }`}
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <Shield className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="text-sm font-bold truncate">Mesa COPOM</span>
          </span>
          <span className="flex items-center gap-1.5 shrink-0">
            {channelTalking.has('COPOM') && (
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            )}
            <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-200">
              {channelCounts.COPOM}
            </span>
          </span>
        </button>

        {/* Agency Radio Channels */}
        <p className="m-0 mb-2.5 ml-2 text-[#71819d] text-[11px] font-extrabold tracking-[1.4px]">
          {isCopom ? 'MONITORAR CANAL (COPOM)' : 'CANAIS DAS CORPORAÇÕES'}
        </p>

        <div className="grid gap-1.5">
          {RADIO_CHANNELS.map(ch => {
            const isSelected = isCopom
              ? copomChannel === ch.id
              : liveMe?.channel === ch.id;
            const count = channelCounts[ch.id] ?? 0;
            const someoneTalking = channelTalking.has(ch.id);

            return (
              <button
                key={ch.id}
                type="button"
                disabled={loading}
                onClick={() => {
                  if (isCopom) {
                    void handleSelectCopomChannel(ch.id);
                  } else {
                    void handleConnectChannel(ch.id);
                  }
                }}
                className={`flex items-center justify-between gap-2 w-full px-3.5 py-2.5 text-left rounded-[9px] transition-colors cursor-pointer disabled:opacity-60 ${
                  isSelected
                    ? 'text-white bg-[#1e2c46] border border-blue-400/40'
                    : 'text-[#aab7cf] hover:text-white hover:bg-[#1a263d] border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: ch.color }}
                  />
                  <span className="truncate text-sm font-medium">{ch.name}</span>
                </span>
                <span className="flex items-center gap-1.5 shrink-0">
                  {someoneTalking && (
                    <Volume2 className="w-3.5 h-3.5 text-emerald-400 animate-pulse" />
                  )}
                  {count > 0 && (
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-200">
                      {count}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>

        {/* User Profile Footer */}
        <div className="flex items-center gap-3 mt-5 md:mt-auto pt-4 border-t border-[#26334a]">
          <div className="w-[42px] h-[42px] shrink-0 grid place-items-center rounded-full bg-gradient-to-br from-[#3978f6] to-[#7754e8] font-extrabold text-white">
            {username.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <strong className="block text-sm truncate">
              {liveMe?.callsign || callsign} · {username}
            </strong>
            <span className="block text-xs text-[#8493ad] truncate">
              {liveMe
                ? isCopom
                  ? `COPOM · ${copomChannelMeta.short}`
                  : activeChannelMeta?.name
                : 'Desconectado'}
            </span>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <section className="flex-1 min-w-0 overflow-y-auto p-6 md:p-8">
        <header className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pb-5 border-b border-[#202d43]">
          <div>
            <h1 className="m-0 mb-1 text-[24px] font-bold flex items-center gap-2.5">
              {liveMe ? (
                isCopom ? (
                  <>
                    <Shield className="w-6 h-6 text-emerald-400" />
                    Central COPOM · {copomChannelMeta.name}
                  </>
                ) : (
                  <>
                    <span
                      className="w-3 h-3 rounded-full inline-block"
                      style={{ backgroundColor: activeChannelMeta?.color }}
                    />
                    {activeChannelMeta?.name}
                  </>
                )
              ) : (
                'Frequência Operacional'
              )}
            </h1>
            <p className="m-0 text-sm text-[#8d9bb5]">
              {liveMe
                ? isCopom
                  ? selectedRecipientUnit
                    ? `Transmissão direta travada em ${selectedRecipientUnit.callsign} (${selectedRecipientUnit.name})`
                    : `Escuta e transmissão no canal ${copomChannelMeta.name} · ${visibleUnits.length} unidade(s)`
                  : `Microfone inicia fechado · segure o botão ou Espaço para falar · ${visibleUnits.length} na frequência`
                : 'Selecione um canal de corporação ou a Mesa COPOM na barra lateral.'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => void handleExitAll()}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#121a2b] hover:bg-[#1a2640] border border-[#26334d] text-xs font-medium text-[#cbd5e1] cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Voltar ao Menu
          </button>
        </header>

        {error && (
          <p
            role="alert"
            onClick={() => setError('')}
            className="text-[#ff7185] text-[13px] mt-4 px-3.5 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 cursor-pointer"
          >
            {error}
          </p>
        )}

        {liveMe ? (
          <div className="max-w-[960px] mx-auto my-6 space-y-6">
            {/* COPOM Incoming Call Queue & Direct Routing */}
            {isCopom && (
              <div className="bg-[#121d30] border border-[#2b3b58] rounded-2xl p-5">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                  <div className="flex items-center gap-2.5">
                    <PhoneCall className="w-5 h-5 text-amber-400" />
                    <h2 className="text-base font-bold m-0">
                      Chamadas ao COPOM
                      {waitingCallsCount > 0 && (
                        <span className="ml-2 px-2 py-0.5 text-xs rounded-full bg-amber-500/20 text-amber-300 font-mono">
                          {waitingCallsCount} aguardando
                        </span>
                      )}
                    </h2>
                  </div>

                  {selectedRecipientUnit && (
                    <button
                      type="button"
                      onClick={() => void handleSelectCopomRecipient('')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 text-xs font-semibold cursor-pointer hover:bg-emerald-500/30"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      Privado: {selectedRecipientUnit.callsign}
                      <X className="w-3.5 h-3.5 ml-1" />
                    </button>
                  )}
                </div>

                {calls.length === 0 ? (
                  <p className="text-xs text-[#8fa1bd] m-0">
                    Nenhuma chamada pendente na fila. Clique em qualquer unidade abaixo para falar
                    em privado ou transmita para o canal inteiro.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {calls.map(c => {
                      const chMeta = getChannelMeta(c.channel);
                      const isWaiting = c.status === 'WAITING';
                      return (
                        <div
                          key={c.id}
                          className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border ${
                            isWaiting
                              ? 'bg-amber-500/10 border-amber-400/40'
                              : 'bg-emerald-500/10 border-emerald-400/40'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono font-bold text-sm text-white">
                                {c.callsign}
                              </span>
                              <span className="text-xs text-[#cbd5e1]">{c.callerName}</span>
                              <span
                                className="text-[10px] font-bold px-2 py-0.5 rounded-full text-white"
                                style={{ backgroundColor: chMeta.color }}
                              >
                                {chMeta.short}
                              </span>
                              <span
                                className={`text-[10px] font-bold uppercase ${
                                  isWaiting ? 'text-amber-300' : 'text-emerald-300'
                                }`}
                              >
                                {isWaiting
                                  ? 'Aguardando'
                                  : `Em atendimento (${c.answeredByName || 'COPOM'})`}
                              </span>
                            </div>
                            {c.message && (
                              <p className="text-xs text-[#d6e0f0] mt-1 mb-0">{c.message}</p>
                            )}
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {isWaiting && (
                                <button
                                  type="button"
                                  onClick={() => void handleAnswerCall(c.id)}
                                  className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                                >
                                  Atender chamado
                                </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleCloseCall(c.id)}
                              className="px-3 py-2 rounded-lg bg-rose-600/80 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer"
                            >
                              Encerrar
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* PLAYER Call COPOM Bar */}
            {!isCopom && (
              <div className="bg-[#121d30] border border-[#2b3b58] rounded-2xl p-4">
                {myActiveCall ? (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <PhoneCall
                        className={`w-5 h-5 ${
                          myActiveCall.status === 'ANSWERED'
                            ? 'text-emerald-400'
                            : 'text-amber-400 animate-pulse'
                        }`}
                      />
                      <div>
                        <strong className="block text-sm">
                          {myActiveCall.status === 'ANSWERED'
                            ? `COPOM na escuta (${myActiveCall.answeredByName || 'Despachante'})`
                            : 'Chamando COPOM... aguardando atendimento'}
                        </strong>
                        {myActiveCall.message && (
                          <span className="block text-xs text-[#94a3bd]">
                            “{myActiveCall.message}”
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCloseCall(myActiveCall.id)}
                      className="px-3.5 py-2 rounded-lg bg-rose-600/80 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
                    >
                      Encerrar chamada
                    </button>
                  </div>
                ) : (
                  <form
                    onSubmit={e => void handleCallCopom(e)}
                    className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
                  >
                    <input
                      type="text"
                      value={copomMessage}
                      onChange={e => setCopomMessage(e.target.value)}
                      placeholder="Motivo rápido para o COPOM (opcional, ex: QAP apoio na ocorrência)"
                      maxLength={200}
                      className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#0b1220] border border-[#34415c] focus:border-[#5488ff] text-sm text-white outline-none"
                    />
                    <button
                      type="submit"
                      disabled={callingCopom}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#0b1220] font-bold text-xs transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                    >
                      <PhoneCall className="w-4 h-4" />
                      CHAMAR COPOM
                    </button>
                  </form>
                )}
              </div>
            )}

            {/* Units Grid */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#8fa1bd] m-0">
                  {isCopom
                    ? `Unidades em ${copomChannelMeta.name} (clique para áudio privado)`
                    : 'Unidades na frequência'}
                </h3>
                <span className="text-xs text-[#71819d] font-mono">
                  {visibleUnits.length} online
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
                {visibleUnits.map(unit => {
                  const isMe = unit.userId === liveMe.userId;
                  const isTargeted = isCopom && liveMe.copomTargetUserId === unit.userId;
                  const unitMeta = getChannelMeta(unit.channel);
                  const canSelectRecipient = isCopom && !isMe && unit.role === 'PLAYER';

                  return (
                    <div
                      key={unit.userId}
                      onClick={() => {
                        if (canSelectRecipient) {
                          void handleSelectCopomRecipient(unit.userId);
                        }
                      }}
                      className={`p-4 bg-[#121d30] border rounded-[16px] text-center transition-all ${
                        canSelectRecipient ? 'cursor-pointer hover:bg-[#17253d]' : ''
                      } ${
                        unit.transmitting
                          ? 'border-emerald-400 ring-2 ring-emerald-400/30'
                          : isTargeted
                            ? 'border-amber-400 ring-2 ring-amber-400/30'
                            : 'border-[#2b3b58]'
                      }`}
                    >
                      <div
                        className="w-[56px] h-[56px] mx-auto mb-2.5 grid place-items-center rounded-full font-extrabold text-white text-lg"
                        style={{
                          background:
                            unit.role === 'COPOM'
                              ? 'linear-gradient(135deg, #10b981, #059669)'
                              : `linear-gradient(135deg, ${unitMeta.color}, #4f46e5)`,
                        }}
                      >
                        {unit.name.charAt(0).toUpperCase()}
                      </div>
                      <span className="inline-block font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-white/10 text-white mb-1">
                        {unit.callsign}
                      </span>
                      <strong className="block text-sm truncate">
                        {unit.name}
                        {isMe ? ' (você)' : ''}
                      </strong>
                      <span className="block text-[11px] text-[#7f91ad] mt-0.5">
                        {unit.role === 'COPOM' ? 'COPOM' : unitMeta.short}
                      </span>
                      <span
                        className={`block mt-2 text-xs ${
                          unit.transmitting
                            ? 'text-emerald-400 font-semibold'
                            : isTargeted
                              ? 'text-amber-300 font-semibold'
                              : 'text-[#8fa1bd]'
                        }`}
                      >
                        {unit.transmitting
                          ? 'Falando...'
                          : isTargeted
                            ? 'Canal privado ativo'
                            : 'Na escuta'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Push-to-Talk & Disconnect Controls */}
            <div className="flex justify-center flex-wrap gap-3.5 pt-2">
              <button
                type="button"
                onPointerDown={e => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  void handlePushToTalk(true);
                }}
                onPointerUp={() => void handlePushToTalk(false)}
                onPointerCancel={() => void handlePushToTalk(false)}
                onContextMenu={e => e.preventDefault()}
                className={`radio-ptt-fab inline-flex items-center gap-2.5 px-7 py-4 text-white border-0 rounded-[14px] font-bold text-sm transition-colors cursor-pointer select-none touch-none ${
                  microphoneActive
                    ? 'bg-[#287a58] ring-2 ring-emerald-400/70'
                    : 'bg-[#3978f6] hover:bg-[#4c86fa]'
                }`}
              >
                {microphoneActive ? (
                  <>
                    <Mic className="w-4 h-4 animate-pulse" />
                    {isCopom
                      ? selectedRecipientUnit
                        ? `TRANSMITINDO (${selectedRecipientUnit.callsign})...`
                        : `TRANSMITINDO (${copomChannelMeta.short})...`
                      : 'TRANSMITINDO...'}
                  </>
                ) : (
                  <>
                    <MicOff className="w-4 h-4" />
                    PRESSIONE PARA FALAR (Espaço)
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => void handleLeaveRadio()}
                className="inline-flex items-center gap-2 px-6 py-4 text-white border-0 rounded-[14px] bg-[#b73549] hover:bg-[#cf3e54] font-bold text-sm transition-colors cursor-pointer"
              >
                <PhoneOff className="w-4 h-4" />
                Desligar rádio
              </button>
            </div>
          </div>
        ) : (
          <div className="min-h-[58vh] flex flex-col items-center justify-center text-center">
            <div className="w-16 h-16 rounded-2xl bg-[#121d30] border border-[#26334d] grid place-items-center mb-4">
              <Headphones className="w-8 h-8 text-blue-400" />
            </div>
            <h2 className="text-xl font-bold m-0 mb-2">Escolha sua frequência</h2>
            <p className="text-sm text-[#8998b2] max-w-md">
              Selecione um dos canais operacionais (PM, Polícia Civil, Bombeiros, SAMU, Defesa
              Civil ou Geral) ou entre na <strong>Mesa COPOM</strong> na barra lateral.
            </p>
          </div>
        )}
      </section>
    </main>
  );
};
