import { SoundProfile } from './dealership.ts';

/**
 * Clean external audio hook contract so custom SFX files (e.g. Higgsfield-style
 * cinematic engine/drift/impact stems) can be attached at runtime without changing
 * the driving physics engine.
 */
export interface ExternalAudioHooks {
  onEngineRpm?: (engineRpm: number, throttle: number, speedKmh: number) => void;
  onDriftAmount?: (driftAmount: number, speedKmh: number) => void;
  onImpactForce?: (impactForce: number) => void;
  onShift?: (gear: number, rpm: number) => void;
  onNitro?: (active: boolean) => void;
}

export interface AudioStateSnapshot {
  engineRpm: number;
  driftAmount: number;
  impactForce: number;
}

export class RacingAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineSub: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  private turboOsc: OscillatorNode | null = null;
  private turboGain: GainNode | null = null;

  private tireNoiseGain: GainNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;

  private rainGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private waterfallGain: GainNode | null = null;
  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  private nitroGain: GainNode | null = null;
  private nitroFilter: BiquadFilterNode | null = null;
  private sirenPhase = 0;

  private muted = false;
  private initialized = false;
  private externalHooks: ExternalAudioHooks = {};
  private lastImpactTime = 0;
  private soundProfile: SoundProfile = 'v12';

  // Exposed telemetry mirror for external audio listeners
  public engineRpm = 0.14;
  public driftAmount = 0;
  public impactForce = 0;

  public setSoundProfile(profile: SoundProfile) {
    this.soundProfile = profile;
  }

  public attachExternalHooks(hooks: ExternalAudioHooks) {
    this.externalHooks = { ...this.externalHooks, ...hooks };
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, this.ctx.currentTime, 0.04);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public unlock() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.42;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Engine harmonic synth (dual sawtooth + low triangle sub through waveshaper & resonant lowpass)
      const shaper = ctx.createWaveShaper();
      const curve = new Float32Array(256);
      for (let i = 0; i < 256; i++) {
        const x = (i / 128) - 1;
        curve[i] = Math.tanh(x * 2.1);
      }
      shaper.curve = curve;

      const engFilter = ctx.createBiquadFilter();
      engFilter.type = 'lowpass';
      engFilter.frequency.value = 340;
      engFilter.Q.value = 3.2;

      const engGain = ctx.createGain();
      engGain.gain.value = 0.0;

      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.value = 62;

      const osc2 = ctx.createOscillator();
      osc2.type = 'sawtooth';
      osc2.frequency.value = 124;

      const oscSub = ctx.createOscillator();
      oscSub.type = 'triangle';
      oscSub.frequency.value = 31;

      osc1.connect(shaper);
      osc2.connect(shaper);
      oscSub.connect(engFilter);
      shaper.connect(engFilter);
      engFilter.connect(engGain);
      engGain.connect(master);

      osc1.start();
      osc2.start();
      oscSub.start();

      this.engineOsc1 = osc1;
      this.engineOsc2 = osc2;
      this.engineSub = oscSub;
      this.engineFilter = engFilter;
      this.engineGain = engGain;

      // Turbo whine
      const turboOsc = ctx.createOscillator();
      turboOsc.type = 'sine';
      turboOsc.frequency.value = 1200;
      const turboGain = ctx.createGain();
      turboGain.gain.value = 0;
      turboOsc.connect(turboGain);
      turboGain.connect(master);
      turboOsc.start();
      this.turboOsc = turboOsc;
      this.turboGain = turboGain;

      // Shared white noise buffer for rain, wind, tire screech, and blow-off valve
      const bufSize = ctx.sampleRate * 2;
      const noiseBuffer = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      // Rain ambience bed
      const rainSrc = ctx.createBufferSource();
      rainSrc.buffer = noiseBuffer;
      rainSrc.loop = true;
      const rainFilter = ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 2200;
      rainFilter.Q.value = 0.7;
      const rainGain = ctx.createGain();
      rainGain.gain.value = 0.085;
      rainSrc.connect(rainFilter);
      rainFilter.connect(rainGain);
      rainGain.connect(master);
      rainSrc.start();
      this.rainGain = rainGain;

      // Speed wind rush
      const windSrc = ctx.createBufferSource();
      windSrc.buffer = noiseBuffer;
      windSrc.loop = true;
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'lowpass';
      windFilter.frequency.value = 620;
      const windGain = ctx.createGain();
      windGain.gain.value = 0.0;
      windSrc.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(master);
      windSrc.start();
      this.windGain = windGain;

      // Tire screech bed (wet asphalt higher-mid hiss/squeal)
      const tireSrc = ctx.createBufferSource();
      tireSrc.buffer = noiseBuffer;
      tireSrc.loop = true;
      const tireFilter = ctx.createBiquadFilter();
      tireFilter.type = 'bandpass';
      tireFilter.frequency.value = 1480;
      tireFilter.Q.value = 4.6;
      const tireGain = ctx.createGain();
      tireGain.gain.value = 0;
      tireSrc.connect(tireFilter);
      tireFilter.connect(tireGain);
      tireGain.connect(master);
      tireSrc.start();
      this.tireFilter = tireFilter;
      this.tireNoiseGain = tireGain;

      // Nitro boost whoosh layer (bandpass jet hiss)
      const nitroSrc = ctx.createBufferSource();
      nitroSrc.buffer = noiseBuffer;
      nitroSrc.loop = true;
      const nitroFilter = ctx.createBiquadFilter();
      nitroFilter.type = 'bandpass';
      nitroFilter.frequency.value = 680;
      nitroFilter.Q.value = 1.2;
      const nitroGain = ctx.createGain();
      nitroGain.gain.value = 0;
      nitroSrc.connect(nitroFilter);
      nitroFilter.connect(nitroGain);
      nitroGain.connect(master);
      nitroSrc.start();
      this.nitroFilter = nitroFilter;
      this.nitroGain = nitroGain;

      // Rushing waterfall ambient noise bed (warm low-mid cascade hiss)
      const wfSrc = ctx.createBufferSource();
      wfSrc.buffer = noiseBuffer;
      wfSrc.loop = true;
      const wfFilter = ctx.createBiquadFilter();
      wfFilter.type = 'bandpass';
      wfFilter.frequency.value = 640;
      wfFilter.Q.value = 0.55;
      const wfGain = ctx.createGain();
      wfGain.gain.value = 0;
      wfSrc.connect(wfFilter);
      wfFilter.connect(wfGain);
      wfGain.connect(master);
      wfSrc.start();
      this.waterfallGain = wfGain;

      // Subtle distant police siren pulse (active only during city pursuits)
      const sirenOsc = ctx.createOscillator();
      sirenOsc.type = 'triangle';
      sirenOsc.frequency.value = 680;
      const sirenFilter = ctx.createBiquadFilter();
      sirenFilter.type = 'lowpass';
      sirenFilter.frequency.value = 1400;
      const sirenGain = ctx.createGain();
      sirenGain.gain.value = 0;
      sirenOsc.connect(sirenFilter);
      sirenFilter.connect(sirenGain);
      sirenGain.connect(master);
      sirenOsc.start();
      this.sirenOsc = sirenOsc;
      this.sirenGain = sirenGain;

      this.initialized = true;
    } catch {
      // Ignore Web Audio errors on restricted autoplay contexts
    }
  }

  public update(
    engineRpm: number,
    throttle: number,
    driftAmount: number,
    speedKmh: number,
    nitroActive: boolean,
    rainLevel = 0.7,
    waterfallProximity = 0,
    policeProximity = 0,
  ) {
    this.engineRpm = engineRpm;
    this.driftAmount = driftAmount;
    this.impactForce *= 0.85;

    this.externalHooks.onEngineRpm?.(engineRpm, throttle, speedKmh);
    this.externalHooks.onDriftAmount?.(driftAmount, speedKmh);
    this.externalHooks.onNitro?.(nitroActive);

    if (!this.initialized || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    // Vehicle-specific engine sound profile tuning
    const p = this.soundProfile;
    if (p === 'ev') {
      // Sleek futuristic dual-inverter electric drive whine + soft road hum
      const speedNorm = Math.min(1, speedKmh / 290);
      this.engineOsc1?.frequency.setTargetAtTime(160 + speedNorm * 580, now, 0.05);
      this.engineOsc2?.frequency.setTargetAtTime(320 + speedNorm * 1140, now, 0.05);
      this.engineSub?.frequency.setTargetAtTime(42 + speedNorm * 95, now, 0.06);
      this.engineFilter?.frequency.setTargetAtTime(220 + speedNorm * 900 + (nitroActive ? 450 : 0), now, 0.06);
      this.engineGain?.gain.setTargetAtTime(0.015 + speedNorm * 0.048 + throttle * 0.025 + (nitroActive ? 0.03 : 0), now, 0.06);
      this.turboOsc?.frequency.setTargetAtTime(620 + speedNorm * 2200, now, 0.07);
      this.turboGain?.gain.setTargetAtTime(speedNorm * (0.028 + throttle * 0.03) + (nitroActive ? 0.028 : 0), now, 0.07);
    } else {
      const baseOff = p === 'v12' ? 62 : p === 'i6' ? 48 : p === 'i4' ? 56 : 36;
      const revSpan = p === 'v12' ? 245 : p === 'i6' ? 182 : p === 'i4' ? 195 : 122;
      const harmRatio = p === 'v12' ? 1.5 : p === 'i6' ? 1.335 : p === 'i4' ? 2.0 : 1.25;
      const cutoffScale = p === 'suv' ? 980 : p === 'i4' ? 1400 : p === 'i6' ? 1580 : 1920;

      const baseFreq = baseOff + engineRpm * revSpan + (nitroActive ? 26 : 0);
      this.engineOsc1?.frequency.setTargetAtTime(baseFreq, now, 0.045);
      this.engineOsc2?.frequency.setTargetAtTime(baseFreq * harmRatio, now, 0.045);
      this.engineSub?.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.045);

      const cutoff = 230 + engineRpm * cutoffScale + throttle * 620 + (nitroActive ? 520 : 0);
      this.engineFilter?.frequency.setTargetAtTime(cutoff, now, 0.05);

      const engVol = (p === 'suv' ? 0.11 : 0.09) + throttle * 0.14 + engineRpm * 0.09 + (nitroActive ? 0.06 : 0);
      this.engineGain?.gain.setTargetAtTime(engVol, now, 0.06);

      // Turbo spool whine above mid-RPM under throttle
      const spoolMult = p === 'i6' ? 0.042 : p === 'i4' ? 0.038 : 0.028;
      const spool = Math.max(0, (engineRpm - 0.35) * 1.4) * (throttle > 0.2 ? 1 : 0.25);
      this.turboOsc?.frequency.setTargetAtTime(1150 + engineRpm * 2400, now, 0.08);
      this.turboGain?.gain.setTargetAtTime(spool * spoolMult + (nitroActive ? 0.028 : 0), now, 0.08);
    }

    // Tire screech on wet road drift
    const screech = Math.min(1, driftAmount) * Math.min(1, speedKmh / 65);
    this.tireFilter?.frequency.setTargetAtTime(1180 + screech * 680, now, 0.06);
    this.tireNoiseGain?.gain.setTargetAtTime(screech * 0.16, now, 0.06);

    // Wind & spray rush scaling smoothly with speed + dynamic weather rain
    const windAmt = Math.min(1, speedKmh / 280);
    this.windGain?.gain.setTargetAtTime(windAmt * 0.11, now, 0.1);
    this.rainGain?.gain.setTargetAtTime((0.02 + rainLevel * 0.085) + windAmt * 0.04 * rainLevel, now, 0.18);

    // Rushing waterfall sound near mountain pass cascades
    const wfAmt = Math.max(0, Math.min(1, waterfallProximity));
    this.waterfallGain?.gain.setTargetAtTime(wfAmt * 0.28, now, 0.15);

    // Subtle police siren wail when chased
    const pAmt = Math.max(0, Math.min(1, policeProximity));
    if (pAmt > 0.02) {
      this.sirenPhase += 0.09;
      const freq = 760 + Math.sin(this.sirenPhase) * 165;
      this.sirenOsc?.frequency.setTargetAtTime(freq, now, 0.06);
      this.sirenGain?.gain.setTargetAtTime(pAmt * 0.055, now, 0.12);
    } else {
      this.sirenGain?.gain.setTargetAtTime(0, now, 0.18);
    }

    // Nitro boost whoosh
    this.nitroFilter?.frequency.setTargetAtTime(nitroActive ? 940 + engineRpm * 760 : 520, now, 0.06);
    this.nitroGain?.gain.setTargetAtTime(nitroActive ? 0.18 : 0.0, now, 0.07);
  }

  public triggerCountdownBeep(isGo: boolean) {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = isGo ? 'triangle' : 'sine';
    const base = isGo ? 880 : 440;
    osc.frequency.setValueAtTime(base, now);
    if (isGo) {
      osc.frequency.exponentialRampToValueAtTime(1174, now + 0.12);
    }

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(isGo ? 0.34 : 0.24, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, now + (isGo ? 0.44 : 0.22));

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + (isGo ? 0.46 : 0.24));
  }

  public triggerBlowOff(gear: number, rpm: number) {
    this.externalHooks.onShift?.(gear, rpm);
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const len = Math.floor(this.ctx.sampleRate * 0.24);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.28));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(3400, now);
    filter.frequency.exponentialRampToValueAtTime(980, now + 0.22);
    filter.Q.value = 2.4;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.23);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(now);
  }

  public triggerLaunchRev() {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    const now = this.ctx.currentTime;

    // Brief aggressive sports-car rev sweep
    const revOsc = this.ctx.createOscillator();
    revOsc.type = 'sawtooth';
    revOsc.frequency.setValueAtTime(78, now);
    revOsc.frequency.exponentialRampToValueAtTime(215, now + 0.24);
    revOsc.frequency.exponentialRampToValueAtTime(102, now + 0.52);

    const revFilter = this.ctx.createBiquadFilter();
    revFilter.type = 'lowpass';
    revFilter.frequency.setValueAtTime(340, now);
    revFilter.frequency.exponentialRampToValueAtTime(1850, now + 0.22);
    revFilter.frequency.exponentialRampToValueAtTime(480, now + 0.52);

    const revGain = this.ctx.createGain();
    revGain.gain.setValueAtTime(0.001, now);
    revGain.gain.linearRampToValueAtTime(0.24, now + 0.05);
    revGain.gain.exponentialRampToValueAtTime(0.001, now + 0.56);

    revOsc.connect(revFilter);
    revFilter.connect(revGain);
    revGain.connect(this.masterGain);
    revOsc.start(now);
    revOsc.stop(now + 0.58);

    // Subtle crisp exhaust crackle pop as RPM drops
    const popStart = now + 0.27;
    const len = Math.floor(this.ctx.sampleRate * 0.09);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.24));
    }
    const popSrc = this.ctx.createBufferSource();
    popSrc.buffer = buf;
    const popFilter = this.ctx.createBiquadFilter();
    popFilter.type = 'bandpass';
    popFilter.frequency.value = 620;
    popFilter.Q.value = 1.4;
    const popGain = this.ctx.createGain();
    popGain.gain.setValueAtTime(0.28, popStart);
    popGain.gain.exponentialRampToValueAtTime(0.001, popStart + 0.085);
    popSrc.connect(popFilter);
    popFilter.connect(popGain);
    popGain.connect(this.masterGain);
    popSrc.start(popStart);
  }

  public triggerImpact(impactForce: number) {
    this.impactForce = Math.min(1, impactForce);
    this.externalHooks.onImpactForce?.(this.impactForce);

    if (!this.initialized || !this.ctx || !this.masterGain || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (now - this.lastImpactTime < 0.14) return;
    this.lastImpactTime = now;

    const clamped = Math.max(0.15, Math.min(1, impactForce));

    // Muffled heavy low-end chassis thud
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(92 + clamped * 32, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.26);

    const thudFilter = this.ctx.createBiquadFilter();
    thudFilter.type = 'lowpass';
    thudFilter.frequency.value = 260;

    const thudGain = this.ctx.createGain();
    thudGain.gain.setValueAtTime(0.46 * clamped, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(thudFilter);
    thudFilter.connect(thudGain);
    thudGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.29);

    // Metallic guardrail scrape crunch
    const len = Math.floor(this.ctx.sampleRate * 0.22);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.34));
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;
    const band = this.ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1400;
    band.Q.value = 1.6;
    const scrapeGain = this.ctx.createGain();
    scrapeGain.gain.setValueAtTime(0.24 * clamped, now);
    scrapeGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    noise.connect(band);
    band.connect(scrapeGain);
    scrapeGain.connect(this.masterGain);
    noise.start(now);
  }

  public dispose() {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.initialized = false;
  }
}

export const defaultAudioHooks = new RacingAudioEngine();
