import { Agency, Call } from './engine';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 0.25);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private tone(
    freq: number,
    startOffset: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainPeak = 0.08,
    endFreq?: number,
    filterHz?: number
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + Math.min(0.014, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    if (filterHz) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(filterHz, now);
      osc.connect(filter);
      filter.connect(gain);
    } else {
      osc.connect(gain);
    }

    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.025);
  }

  /** Synthesizes a brief VHF/UHF police radio PTT squelch burst */
  private radioSquelch(startOffset = 0, duration = 0.045, gainPeak = 0.045, centerHz = 1950): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + startOffset;
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);

    const bandpass = ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.setValueAtTime(centerHz, now);
    bandpass.Q.setValueAtTime(2.4, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(bandpass);
    bandpass.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.015);
  }

  /** Urgent Priority-1 COPOM alert for Critical calls (radio key-up + dual siren sweep + triple chime) */
  public playCriticalCall(): void {
    this.radioSquelch(0, 0.05, 0.05, 2100);

    // Filtered Brazilian hi-lo emergency yelp sweep
    this.tone(760, 0.04, 0.16, 'sawtooth', 0.052, 1260, 2200);
    this.tone(1260, 0.2, 0.16, 'sawtooth', 0.048, 740, 2200);
    this.tone(760, 0.37, 0.16, 'sawtooth', 0.052, 1320, 2300);

    // Crisp Priority-1 dispatch triple chime overlay
    this.tone(1318.5, 0.05, 0.11, 'triangle', 0.085);
    this.tone(1046.5, 0.18, 0.11, 'triangle', 0.08);
    this.tone(1318.5, 0.32, 0.16, 'triangle', 0.085);
    this.radioSquelch(0.54, 0.04, 0.032, 1750);
  }

  public playCall(priority: Call['priority']): void {
    if (priority === 'Crítica') {
      this.playCriticalCall();
    } else if (priority === 'Alta') {
      this.radioSquelch(0, 0.032, 0.03, 1850);
      this.tone(740, 0.03, 0.11, 'sine', 0.075);
      this.tone(987, 0.15, 0.15, 'triangle', 0.075);
    } else {
      this.tone(587, 0, 0.1, 'sine', 0.06);
      this.tone(740, 0.11, 0.12, 'sine', 0.055);
    }
  }

  /** Civil-defense low klaxon alert for severe rain and urban flooding */
  public playFloodAlert(): void {
    this.radioSquelch(0, 0.06, 0.04, 1400);
    this.tone(310, 0.04, 0.28, 'sawtooth', 0.055, 510, 1200);
    this.tone(510, 0.33, 0.26, 'sawtooth', 0.05, 300, 1100);
    this.tone(620, 0.05, 0.22, 'triangle', 0.055);
    this.tone(466, 0.34, 0.26, 'triangle', 0.055);
  }

  /** Urgent field-unit radio break-in when a team on-scene requests reinforcement */
  public playSupportRequest(): void {
    this.radioSquelch(0, 0.055, 0.055, 2200);
    this.tone(1480, 0.05, 0.075, 'triangle', 0.085);
    this.tone(1175, 0.135, 0.075, 'triangle', 0.08);
    this.tone(1480, 0.22, 0.09, 'triangle', 0.085);
    this.tone(1760, 0.32, 0.11, 'sine', 0.07);
    this.radioSquelch(0.44, 0.045, 0.04, 1800);
  }

  /** Distinct confirmation + agency tactical siren/horn cue when reinforcement is authorized */
  public playSupportAuthorized(agency: Agency = 'PM'): void {
    // Radio PTT confirmation beep
    this.radioSquelch(0, 0.04, 0.048, 2000);
    this.tone(880, 0.03, 0.065, 'sine', 0.075);
    this.tone(1318.5, 0.1, 0.08, 'sine', 0.08);

    if (agency === 'PM' || agency === 'GM' || agency === 'PC') {
      // Police / tactical reinforcement twin yelp chirp + roger tone
      this.tone(920, 0.19, 0.13, 'sawtooth', 0.055, 1520, 2500);
      this.tone(940, 0.34, 0.15, 'sawtooth', 0.055, 1620, 2600);
      this.tone(1568, 0.5, 0.09, 'triangle', 0.075);
      this.radioSquelch(0.6, 0.04, 0.035, 1900);
    } else if (agency === 'AGUIA') {
      this.playEagleTakeoff();
    } else if (agency === 'BOMBEIROS') {
      // Fire brigade twin air-horn / siren swell
      this.tone(420, 0.19, 0.26, 'sawtooth', 0.055, 680, 1450);
      this.tone(528, 0.19, 0.26, 'triangle', 0.05, 840, 1600);
      this.radioSquelch(0.48, 0.04, 0.035, 1750);
    } else if (agency === 'SAMU') {
      // Classic Brazilian SAMU two-tone ambulance chime
      this.tone(660, 0.19, 0.14, 'triangle', 0.075);
      this.tone(880, 0.34, 0.14, 'triangle', 0.075);
      this.tone(660, 0.49, 0.14, 'triangle', 0.07);
      this.radioSquelch(0.64, 0.035, 0.03, 1850);
    } else {
      // Defesa Civil steady beacon pulse
      this.tone(587, 0.19, 0.12, 'triangle', 0.075);
      this.tone(784, 0.33, 0.16, 'triangle', 0.075);
      this.radioSquelch(0.51, 0.035, 0.03, 1850);
    }
  }

  /** Synthesized Helicopter Águia rotor blade pulse + aviation radio confirmation */
  public playEagleTakeoff(): void {
    this.radioSquelch(0, 0.045, 0.045, 2100);
    this.tone(1174.6, 0.03, 0.07, 'sine', 0.07);
    this.tone(1568, 0.11, 0.08, 'sine', 0.075);
    // Low rhythmic helicopter rotor chop pulses
    for (let i = 0; i < 6; i++) {
      this.tone(92 + i * 8, 0.16 + i * 0.075, 0.055, 'sawtooth', 0.045, 68, 340);
    }
    this.radioSquelch(0.64, 0.035, 0.03, 1900);
  }

  /** Subdued radio acknowledgement when a reinforcement request is denied */
  public playSupportDenied(): void {
    this.radioSquelch(0, 0.04, 0.04, 1700);
    this.tone(620, 0.04, 0.09, 'triangle', 0.06);
    this.tone(440, 0.14, 0.13, 'triangle', 0.055);
    this.radioSquelch(0.28, 0.035, 0.03, 1600);
  }

  /** Warning descending triad when an overdue call is transferred to regional dispatch */
  public playCallLost(): void {
    this.radioSquelch(0, 0.045, 0.04, 1600);
    this.tone(440, 0.04, 0.12, 'sawtooth', 0.045, 415, 1500);
    this.tone(349.2, 0.17, 0.13, 'sawtooth', 0.045, 330, 1400);
    this.tone(261.6, 0.31, 0.2, 'triangle', 0.06, 220);
  }

  public playDispatch(urgent = false): void {
    // Crisp tactical radio Roger-beep (with brief urgent chirp for Critical dispatches)
    this.radioSquelch(0, 0.028, 0.028, 2050);
    this.tone(1240, 0.02, 0.045, 'sine', 0.065);
    this.tone(920, 0.075, 0.065, 'sine', 0.055);
    if (urgent) {
      this.tone(980, 0.15, 0.1, 'triangle', 0.055, 1380);
    }
  }

  public playBuild(): void {
    this.tone(180, 0, 0.11, 'triangle', 0.09, 110);
    this.tone(523.25, 0.05, 0.14, 'sine', 0.07);
    this.tone(659.25, 0.14, 0.18, 'sine', 0.065);
  }

  public playBuyVehicle(): void {
    this.tone(440, 0, 0.07, 'triangle', 0.06);
    this.tone(660, 0.08, 0.11, 'sine', 0.065);
  }

  public playArrive(): void {
    this.tone(680, 0, 0.06, 'sine', 0.04);
  }

  public playResolved(fast: boolean): void {
    this.tone(523.25, 0, 0.12, 'sine', 0.075);
    this.tone(659.25, 0.09, 0.13, 'sine', 0.075);
    this.tone(783.99, 0.18, 0.18, 'sine', 0.08);
    if (fast) {
      this.tone(1046.5, 0.27, 0.24, 'sine', 0.07);
    }
  }

  public playUnlock(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => this.tone(n, i * 0.09, 0.22, 'triangle', 0.085));
  }

  public playError(): void {
    this.tone(220, 0, 0.08, 'sawtooth', 0.045);
    this.tone(175, 0.09, 0.11, 'sawtooth', 0.045);
  }
}

export const soundFX = new SoundEngine();
