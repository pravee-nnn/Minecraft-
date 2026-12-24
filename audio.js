// audio.js — Spatial Web Audio engine for rain, physics-delayed thunder, water ambience, wading & underwater swim SFX

import { withTimeout } from "./world.js";

export class StormWaterAudioEngine {
    constructor() {
        this.ctx = null;
        this.enabled = true;
        this.unlocked = false;

        this.masterGain = null;
        this.worldBus = null;
        this.worldFilter = null;
        this.rainGain = null;
        this.rainFilter = null;
        this.rainSource = null;
        this.rainBufIdx = 0;

        this.waterBedGain = null;
        this.waterBedPan = null;
        this.waterBedFilter = null;
        this.waterBedSource = null;

        this.rainBufs = [];
        this.thunderBufs = [];
        this.wanderBufs = [];
        this.throughBufs = [];
        this.waterBedBuf = null;
    }

    async preloadAll() {
        if (!this.ctx) {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return;
            this.ctx = new AudioCtx();
            this._buildGraph();
        }

        window.__logLoad?.("Loading audio assets in parallel...");

        const loadAny = async (paths) => {
            for (const p of paths) {
                try {
                    const res = await withTimeout(fetch(p), 2000, null);
                    if (!res || !res.ok) continue;
                    const arr = await withTimeout(res.arrayBuffer(), 2000, null);
                    if (!arr) continue;
                    const buf = await withTimeout(this.ctx.decodeAudioData(arr), 2000, null);
                    if (buf) return buf;
                } catch {}
            }
            return null;
        };

        const ambPaths = (f) => [`./assets/sounds/ambient/${f}`, `./${f}`];
        const wthPaths = (f) => [`./assets/sounds/weather/${f}`, `./${f}`];

        const [waterBed, rainList, thunderList, wanderList, throughList] = await Promise.all([
            loadAny([...ambPaths("water_stereofix.ogg"), ...ambPaths("water.ogg")]),
            Promise.all([1, 2, 3].map((i) => loadAny(wthPaths(`rain${i}.ogg`)))),
            Promise.all([1, 2, 3, 4].map((i) => loadAny(wthPaths(`thunder${i}.ogg`)))),
            Promise.all([1, 2, 3, 4, 5].map((i) => loadAny(ambPaths(`water_wander${i}.ogg`)))),
            Promise.all(Array.from({ length: 11 }, (_, i) => loadAny(ambPaths(`water_through${i + 1}.ogg`))))
        ]);

        this.waterBedBuf = waterBed;
        this.rainBufs = rainList.filter(Boolean);
        this.thunderBufs = thunderList.filter(Boolean);
        this.wanderBufs = wanderList.filter(Boolean);
        this.throughBufs = throughList.filter(Boolean);

        const totalLoaded =
            (waterBed ? 1 : 0) +
            this.rainBufs.length +
            this.thunderBufs.length +
            this.wanderBufs.length +
            this.throughBufs.length;

        window.__logLoad?.(
            `Audio loaded: bed=${waterBed ? 1 : 0}, rain=${this.rainBufs.length}/3, thunder=${this.thunderBufs.length}/4, wander=${this.wanderBufs.length}/5, through=${this.throughBufs.length}/11`,
            totalLoaded > 0 ? "ok" : "warn"
        );

        this._startLoops();
    }

    _buildGraph() {
        const ctx = this.ctx;
        this.masterGain = ctx.createGain();
        this.masterGain.gain.value = this.enabled ? 0.9 : 0.0;
        this.masterGain.connect(ctx.destination);

        this.worldFilter = ctx.createBiquadFilter();
        this.worldFilter.type = "lowpass";
        this.worldFilter.frequency.value = 18000;
        this.worldFilter.Q.value = 0.7;

        this.worldBus = ctx.createGain();
        this.worldBus.gain.value = 1.0;
        this.worldBus.connect(this.worldFilter);
        this.worldFilter.connect(this.masterGain);

        this.rainFilter = ctx.createBiquadFilter();
        this.rainFilter.type = "lowpass";
        this.rainFilter.frequency.value = 12000;
        this.rainGain = ctx.createGain();
        this.rainGain.gain.value = 0.0;
        this.rainFilter.connect(this.rainGain);
        this.rainGain.connect(this.masterGain);

        this.waterBedFilter = ctx.createBiquadFilter();
        this.waterBedFilter.type = "lowpass";
        this.waterBedFilter.frequency.value = 4800;
        this.waterBedGain = ctx.createGain();
        this.waterBedGain.gain.value = 0.0;

        if (ctx.createStereoPanner) {
            this.waterBedPan = ctx.createStereoPanner();
            this.waterBedFilter.connect(this.waterBedPan);
            this.waterBedPan.connect(this.waterBedGain);
        } else {
            this.waterBedFilter.connect(this.waterBedGain);
        }
        this.waterBedGain.connect(this.masterGain);
    }

    _startLoops() {
        if (!this.ctx) return;

        if (this.rainBufs.length > 0 && !this.rainSource) {
            const src = this.ctx.createBufferSource();
            src.buffer = this.rainBufs[this.rainBufIdx % this.rainBufs.length];
            src.loop = true;
            src.connect(this.rainFilter);
            try { src.start(); } catch {}
            this.rainSource = src;
        }

        if (this.waterBedBuf && !this.waterBedSource) {
            const src = this.ctx.createBufferSource();
            src.buffer = this.waterBedBuf;
            src.loop = true;
            src.connect(this.waterBedFilter);
            try { src.start(); } catch {}
            this.waterBedSource = src;
        }
    }

    unlock() {
        if (!this.ctx) return;
        if (this.ctx.state === "suspended") {
            this.ctx.resume().catch(() => {});
        }
        this.unlocked = true;
        this._startLoops();
    }

    setEnabled(val) {
        this.enabled = Boolean(val);
        if (this.masterGain && this.ctx) {
            this.masterGain.gain.setTargetAtTime(this.enabled ? 0.9 : 0.0, this.ctx.currentTime, 0.05);
        }
    }

    updateAmbience(underwater, nearWater, panX, rainAmount, unifiedFill) {
        if (!this.ctx || !this.unlocked || !this.enabled) return;
        const t = this.ctx.currentTime;

        const targetWorldCutoff = underwater ? 580 : 18000;
        this.worldFilter.frequency.setTargetAtTime(targetWorldCutoff, t, 0.14);

        const targetRainGain = Math.min(0.62, rainAmount * (underwater ? 0.16 : 0.56) + unifiedFill * 0.06);
        this.rainGain.gain.setTargetAtTime(targetRainGain, t, 0.18);
        this.rainFilter.frequency.setTargetAtTime(underwater ? 460 : 9500 + rainAmount * 4500, t, 0.18);

        const targetBedGain = underwater ? 0.42 : nearWater * 0.24;
        this.waterBedGain.gain.setTargetAtTime(targetBedGain, t, 0.22);
        this.waterBedFilter.frequency.setTargetAtTime(underwater ? 680 : 4200, t, 0.22);

        if (this.waterBedPan) {
            this.waterBedPan.pan.setTargetAtTime(Math.max(-0.85, Math.min(0.85, panX)), t, 0.18);
        }
    }

    _playOneShot(buf, { gain = 0.5, rate = 1.0, pan = 0.0, cutoff = 18000, delay = 0 } = {}) {
        if (!this.ctx || !this.unlocked || !this.enabled || !buf) return;
        const now = this.ctx.currentTime + Math.max(0, delay);

        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.playbackRate.value = rate;

        const flt = this.ctx.createBiquadFilter();
        flt.type = "lowpass";
        flt.frequency.value = cutoff;

        const gn = this.ctx.createGain();
        gn.gain.setValueAtTime(gain, now);

        src.connect(flt);
        if (this.ctx.createStereoPanner) {
            const p = this.ctx.createStereoPanner();
            p.pan.value = Math.max(-0.95, Math.min(0.95, pan));
            flt.connect(p);
            p.connect(gn);
        } else {
            flt.connect(gn);
        }
        gn.connect(this.worldBus);

        try { src.start(now); } catch {}
    }

    playThunderPhysics(distMeters = 120, panX = 0, underwater = false) {
        if (this.thunderBufs.length === 0) return;
        const buf = this.thunderBufs[Math.floor(Math.random() * this.thunderBufs.length)];
        const delay = Math.min(1.6, Math.max(0.08, distMeters / 343));
        const atten = Math.max(0.28, 1.0 - distMeters / 420);
        const cutoff = underwater ? 380 : Math.max(1200, 14000 - distMeters * 28);
        this._playOneShot(buf, {
            gain: atten * 0.92,
            rate: 0.9 + Math.random() * 0.16,
            pan: panX,
            cutoff,
            delay
        });
    }

    playHandSplash(underwater = false) {
        if (this.throughBufs.length === 0) return;
        const buf = this.throughBufs[Math.floor(Math.random() * this.throughBufs.length)];
        this._playOneShot(buf, {
            gain: underwater ? 0.36 : 0.48,
            rate: 0.92 + Math.random() * 0.22,
            cutoff: underwater ? 520 : 8500
        });
    }

    playWadingStep(underwater = false) {
        if (this.throughBufs.length === 0) return;
        const buf = this.throughBufs[Math.floor(Math.random() * this.throughBufs.length)];
        this._playOneShot(buf, {
            gain: underwater ? 0.24 : 0.32,
            rate: 0.96 + Math.random() * 0.18,
            cutoff: underwater ? 480 : 6400
        });
    }

    playSwimThrough(underwater = false, strength = 1.0) {
        if (this.throughBufs.length === 0) return;
        const buf = this.throughBufs[Math.floor(Math.random() * this.throughBufs.length)];
        this._playOneShot(buf, {
            gain: Math.min(0.62, 0.34 * strength),
            rate: 0.85 + Math.random() * 0.24,
            cutoff: underwater ? 560 : 7200
        });
    }

    playUnderwaterWander() {
        if (this.wanderBufs.length === 0) return;
        const buf = this.wanderBufs[Math.floor(Math.random() * this.wanderBufs.length)];
        this._playOneShot(buf, {
            gain: 0.28,
            rate: 0.92 + Math.random() * 0.16,
            cutoff: 900
        });
    }
}
