// @ts-nocheck
// audio.js - Spatial WebAudio engine: depth-muffled underwater rain, distance-scaled thunder & water SFX

import { withTimeout } from "./world.js";

export class StormWaterAudioEngine {
    constructor() {
        this.ctx = null;
        this.masterGain = null;
        this.muted = false;
        this.unlocked = false;

        this.rainBufs = [];
        this.thunderBufs = [];
        this.wanderBufs = [];
        this.throughBufs = [];

        this.rainSource = null;
        this.rainFilter = null;
        this.rainGain = null;

        this.lakeSource = null;
        this.lakeFilter = null;
        this.lakeGain = null;
        this.lakePanner = null;

        this.underwaterSource = null;
        this.underwaterGain = null;
        this.noiseBuf = null;
    }

    ensureContext() {
        if (this.ctx) return this.ctx;
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0.0 : 0.85;
        this.masterGain.connect(this.ctx.destination);
        this.noiseBuf = this.createNoiseBuffer(3.0);
        return this.ctx;
    }

    createNoiseBuffer(seconds = 3.0) {
        if (!this.ctx) return null;
        const len = Math.floor(this.ctx.sampleRate * seconds);
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = buf.getChannelData(0);
        let b0 = 0, b1 = 0, b2 = 0;
        for (let i = 0; i < len; i++) {
            const w = Math.random() * 2 - 1;
            b0 = 0.997 * b0 + w * 0.029;
            b1 = 0.985 * b1 + w * 0.032;
            b2 = 0.950 * b2 + w * 0.048;
            data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + w * 0.18) * 1.4));
        }
        return buf;
    }

    async unlock() {
        const ctx = this.ensureContext();
        if (!ctx) return;
        if (ctx.state === "suspended") {
            try { await ctx.resume(); } catch {}
        }
        if (!this.unlocked) {
            this.unlocked = true;
            this.startAmbientLoops();
        }
    }

    toggleMute() {
        this.muted = !this.muted;
        if (this.masterGain && this.ctx) {
            this.masterGain.gain.setTargetAtTime(this.muted ? 0.0 : 0.85, this.ctx.currentTime, 0.05);
        }
        return this.muted;
    }

    setMuted(flag) {
        this.muted = Boolean(flag);
        if (this.masterGain && this.ctx) {
            this.masterGain.gain.setTargetAtTime(this.muted ? 0.0 : 0.85, this.ctx.currentTime, 0.05);
        }
    }

    async fetchAudioBuffer(urls) {
        const ctx = this.ensureContext();
        if (!ctx) return null;
        for (const url of urls) {
            try {
                const res = await withTimeout(fetch(url), 1800, null);
                if (!res || !res.ok) continue;
                const ab = await withTimeout(res.arrayBuffer(), 1800, null);
                if (!ab) continue;
                const decoded = await withTimeout(ctx.decodeAudioData(ab.slice(0)), 2000, null);
                if (decoded) return decoded;
            } catch {}
        }
        return null;
    }

    async preloadAll() {
        const loadGroup = async (folder, prefix, count) => {
            const out = [];
            for (let i = 1; i <= count; i++) {
                const b = await this.fetchAudioBuffer([
                    `./assets/sounds/${folder}/${prefix}${i}.ogg`,
                    `./assets/sounds/${folder}/${prefix}${i}.mp3`,
                    `./assets/sounds/${folder}/${prefix}${i}.wav`
                ]);
                if (b) out.push(b);
            }
            return out;
        };

        const [rain, thunder, wander, through] = await Promise.all([
            loadGroup("weather", "rain", 4),
            loadGroup("weather", "thunder", 4),
            loadGroup("water", "wander", 5),
            loadGroup("water", "through", 4)
        ]);
        this.rainBufs = rain;
        this.thunderBufs = thunder;
        this.wanderBufs = wander;
        this.throughBufs = through;
    }

    startAmbientLoops() {
        if (!this.ctx || this.rainSource) return;

        // 1. Rain loop with depth-driven low-pass filter
        this.rainSource = this.ctx.createBufferSource();
        this.rainSource.buffer = this.rainBufs.length > 0 ? this.rainBufs[0] : this.noiseBuf;
        this.rainSource.loop = true;

        this.rainFilter = this.ctx.createBiquadFilter();
        this.rainFilter.type = "lowpass";
        this.rainFilter.frequency.value = 14000;
        this.rainFilter.Q.value = 0.7;

        this.rainGain = this.ctx.createGain();
        this.rainGain.gain.value = 0.0;

        this.rainSource.connect(this.rainFilter);
        this.rainFilter.connect(this.rainGain);
        this.rainGain.connect(this.masterGain);
        this.rainSource.start();

        // 2. Near-lake gentle water ambience
        this.lakeSource = this.ctx.createBufferSource();
        this.lakeSource.buffer = this.noiseBuf;
        this.lakeSource.loop = true;

        this.lakeFilter = this.ctx.createBiquadFilter();
        this.lakeFilter.type = "bandpass";
        this.lakeFilter.frequency.value = 520;
        this.lakeFilter.Q.value = 0.8;

        this.lakeGain = this.ctx.createGain();
        this.lakeGain.gain.value = 0.0;

        this.lakePanner = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
        this.lakeSource.connect(this.lakeFilter);
        this.lakeFilter.connect(this.lakeGain);
        if (this.lakePanner) {
            this.lakeGain.connect(this.lakePanner);
            this.lakePanner.connect(this.masterGain);
        } else {
            this.lakeGain.connect(this.masterGain);
        }
        this.lakeSource.start();

        // 3. Underwater deep pressure hum
        this.underwaterSource = this.ctx.createBufferSource();
        this.underwaterSource.buffer = this.noiseBuf;
        this.underwaterSource.loop = true;

        const uwFilter = this.ctx.createBiquadFilter();
        uwFilter.type = "lowpass";
        uwFilter.frequency.value = 190;

        this.underwaterGain = this.ctx.createGain();
        this.underwaterGain.gain.value = 0.0;

        this.underwaterSource.connect(uwFilter);
        uwFilter.connect(this.underwaterGain);
        this.underwaterGain.connect(this.masterGain);
        this.underwaterSource.start();
    }

    updateAmbience(underwater, nearWater, panLake, rainAmount, fill, submergeDepth = 0) {
        if (!this.ctx || !this.unlocked) return;
        const now = this.ctx.currentTime;

        // Smooth depth-driven rain filtering: muffled underwater, crisp at surface
        if (this.rainFilter && this.rainGain) {
            const depthMix = Math.max(0, Math.min(1, submergeDepth / 2.2));
            const targetFreq = underwater
                ? (14000 * Math.pow(0.018, Math.max(0.35, depthMix)))
                : 14000;
            const targetGain = rainAmount * (underwater ? (0.34 - depthMix * 0.14) : 0.55);

            this.rainFilter.frequency.setTargetAtTime(Math.max(180, targetFreq), now, 0.12);
            this.rainGain.gain.setTargetAtTime(Math.max(0.0, targetGain), now, 0.12);
        }

        if (this.lakeGain && this.lakeFilter) {
            const lGain = underwater ? 0.0 : nearWater * (0.06 + rainAmount * 0.04);
            this.lakeGain.gain.setTargetAtTime(lGain, now, 0.15);
            if (this.lakePanner) {
                this.lakePanner.pan.setTargetAtTime(Math.max(-1, Math.min(1, panLake || 0)), now, 0.12);
            }
        }

        if (this.underwaterGain) {
            const uwGain = underwater ? (0.22 + Math.min(0.12, submergeDepth * 0.04)) : 0.0;
            this.underwaterGain.gain.setTargetAtTime(uwGain, now, 0.12);
        }
    }

    playThunderPhysics(distM = 120, pan = 0, underwater = false) {
        if (!this.ctx || !this.unlocked) return;
        const delaySec = Math.max(0.04, Math.min(2.2, distM / 343.0));
        const distNorm = Math.max(0, Math.min(1, (distM - 35) / 305));
        const vol = (1.0 - distNorm * 0.68) * (underwater ? 0.45 : 0.95);
        const startAt = this.ctx.currentTime + delaySec;

        const src = this.ctx.createBufferSource();
        const hasBuf = this.thunderBufs.length > 0;
        src.buffer = hasBuf
            ? this.thunderBufs[Math.floor(Math.random() * this.thunderBufs.length)]
            : this.noiseBuf;
        src.playbackRate.value = hasBuf ? (0.88 + Math.random() * 0.22) : (0.35 + (1 - distNorm) * 0.25);

        const filt = this.ctx.createBiquadFilter();
        filt.type = "lowpass";
        const baseCutoff = 2600 * Math.pow(0.14, distNorm);
        filt.frequency.setValueAtTime(underwater ? Math.min(320, baseCutoff) : baseCutoff, startAt);

        const gain = this.ctx.createGain();
        if (hasBuf) {
            gain.gain.setValueAtTime(vol, startAt);
        } else {
            gain.gain.setValueAtTime(0.001, startAt);
            gain.gain.exponentialRampToValueAtTime(Math.max(0.02, vol), startAt + 0.08);
            gain.gain.exponentialRampToValueAtTime(0.001, startAt + 2.4 + distNorm * 1.4);
        }

        src.connect(filt);
        filt.connect(gain);
        if (this.ctx.createStereoPanner) {
            const panner = this.ctx.createStereoPanner();
            panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), startAt);
            gain.connect(panner);
            panner.connect(this.masterGain);
        } else {
            gain.connect(this.masterGain);
        }

        src.start(startAt);
        if (!hasBuf) src.stop(startAt + 3.9);
    }

    playWaterBurst(bufList, vol = 0.45, underwater = false, dur = 0.35) {
        if (!this.ctx || !this.unlocked) return;
        const now = this.ctx.currentTime;
        const hasBuf = bufList && bufList.length > 0;

        const src = this.ctx.createBufferSource();
        src.buffer = hasBuf ? bufList[Math.floor(Math.random() * bufList.length)] : this.noiseBuf;
        src.playbackRate.value = 0.90 + Math.random() * 0.24;

        const filt = this.ctx.createBiquadFilter();
        filt.type = "lowpass";
        filt.frequency.value = underwater ? 360 : 3400;

        const gain = this.ctx.createGain();
        if (hasBuf) {
            gain.gain.setValueAtTime(vol, now);
        } else {
            gain.gain.setValueAtTime(0.001, now);
            gain.gain.exponentialRampToValueAtTime(Math.max(0.01, vol * 0.55), now + 0.03);
            gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
        }

        src.connect(filt);
        filt.connect(gain);
        gain.connect(this.masterGain);
        src.start(now);
        if (!hasBuf) src.stop(now + dur + 0.05);
    }

    playSwimThrough(underwater = false, intensity = 1.0) {
        this.playWaterBurst(this.throughBufs, 0.42 * intensity, underwater, 0.38);
    }

    playWadingStep(underwater = false) {
        this.playWaterBurst(this.wanderBufs, 0.32, underwater, 0.24);
    }

    playUnderwaterWander() {
        this.playWaterBurst(this.wanderBufs, 0.28, true, 0.32);
    }
}
