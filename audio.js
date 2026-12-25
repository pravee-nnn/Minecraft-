// @ts-nocheck
// audio.js — Zero-lag spatial Web Audio: water.ogg ambience bed, situational water_wander & water_through, rain & physics thunder

const logLoad = (msg, type = "info") => window.__logLoad?.(msg, type);

async function fetchArrayBuffer(url, timeoutMs = 3500) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
        const res = await fetch(url, { signal: ctrl.signal, cache: "no-store" });
        if (!res.ok) return null;
        return await res.arrayBuffer();
    } catch {
        return null;
    } finally {
        clearTimeout(timer);
    }
}

async function runPool(items, concurrency, worker) {
    const results = new Array(items.length);
    let idx = 0;
    const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
        while (idx < items.length) {
            const cur = idx++;
            results[cur] = await worker(items[cur], cur);
        }
    });
    await Promise.all(runners);
    return results;
}

// Finds first audible sample so footsteps/splashes fire with zero leading-silence lag
function computeLeadingTrim(audioBuffer, threshold = 0.008) {
    if (!audioBuffer || audioBuffer.numberOfChannels === 0) return 0;
    const data = audioBuffer.getChannelData(0);
    const maxScan = Math.min(data.length, Math.floor(audioBuffer.sampleRate * 0.25));
    for (let i = 0; i < maxScan; i++) {
        if (Math.abs(data[i]) >= threshold) {
            return Math.max(0, (i - 64) / audioBuffer.sampleRate);
        }
    }
    return 0;
}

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

        this.trimOffsets = new WeakMap();
        this._lastIdx = { wander: -1, through: -1, thunder: -1 };
    }

    async _decodeUrl(url, timeoutMs = 3500, trim = false) {
        const arr = await fetchArrayBuffer(url, timeoutMs);
        if (!arr || !this.ctx) return null;
        try {
            const buf = await this.ctx.decodeAudioData(arr);
            if (buf && trim) {
                this.trimOffsets.set(buf, computeLeadingTrim(buf));
            }
            return buf;
        } catch {
            return null;
        }
    }

    async _detectDir(primaryDir, testFile, trim = false) {
        const first = await this._decodeUrl(`${primaryDir}${testFile}`, 3000, trim);
        if (first) return { dir: primaryDir, firstBuf: first };
        const fallback = await this._decodeUrl(`./${testFile}`, 2500, trim);
        if (fallback) return { dir: "./", firstBuf: fallback };
        return { dir: primaryDir, firstBuf: null };
    }

    _pickNonRepeating(list, key) {
        if (!list || list.length === 0) return null;
        if (list.length === 1) return list[0];
        let idx = Math.floor(Math.random() * list.length);
        if (idx === this._lastIdx[key]) {
            idx = (idx + 1 + Math.floor(Math.random() * (list.length - 1))) % list.length;
        }
        this._lastIdx[key] = idx;
        return list[idx];
    }

    async preloadAll() {
        if (!this.ctx) {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) {
                logLoad("Web Audio API unavailable", "warn");
                return;
            }
            this.ctx = new AudioCtx({ latencyHint: "interactive" });
            this._buildGraph();
        }

        // Probe water.ogg directly first (matches assets/sounds/ambient/water.ogg)
        const [ambProbe, wthProbe] = await Promise.all([
            this._detectDir("./assets/sounds/ambient/", "water.ogg", false),
            this._detectDir("./assets/sounds/weather/", "rain1.ogg", false)
        ]);

        const ambDir = ambProbe.dir;
        const wthDir = wthProbe.dir;

        this.waterBedBuf = ambProbe.firstBuf || await this._decodeUrl(`${ambDir}water_stereofix.ogg`, 2500, false);

        const weatherJobs = [
            { group: "rain", url: null, preloaded: wthProbe.firstBuf, trim: false },
            { group: "rain", url: `${wthDir}rain2.ogg`, trim: false },
            { group: "rain", url: `${wthDir}rain3.ogg`, trim: false },
            { group: "thunder", url: `${wthDir}thunder1.ogg`, trim: false },
            { group: "thunder", url: `${wthDir}thunder2.ogg`, trim: false },
            { group: "thunder", url: `${wthDir}thunder3.ogg`, trim: false },
            { group: "thunder", url: `${wthDir}thunder4.ogg`, trim: false }
        ];

        const ambientJobs = [
            ...[1, 2, 3, 4, 5].map((i) => ({ group: "wander", url: `${ambDir}water_wander${i}.ogg`, trim: true })),
            ...Array.from({ length: 11 }, (_, i) => ({ group: "through", url: `${ambDir}water_through${i + 1}.ogg`, trim: true }))
        ];

        const decoded = await runPool([...weatherJobs, ...ambientJobs], 4, async (job) => {
            if (job.preloaded) return { group: job.group, buf: job.preloaded };
            if (!job.url) return { group: job.group, buf: null };
            const buf = await this._decodeUrl(job.url, 3000, job.trim);
            return { group: job.group, buf };
        });

        this.rainBufs = decoded.filter((d) => d.group === "rain" && d.buf).map((d) => d.buf);
        this.thunderBufs = decoded.filter((d) => d.group === "thunder" && d.buf).map((d) => d.buf);
        this.wanderBufs = decoded.filter((d) => d.group === "wander" && d.buf).map((d) => d.buf);
        this.throughBufs = decoded.filter((d) => d.group === "through" && d.buf).map((d) => d.buf);

        const totalLoaded =
            (this.waterBedBuf ? 1 : 0) +
            this.rainBufs.length +
            this.thunderBufs.length +
            this.wanderBufs.length +
            this.throughBufs.length;

        logLoad(
            `Audio ready (${totalLoaded} clips: water.ogg=${this.waterBedBuf ? 1 : 0}, r=${this.rainBufs.length}, th=${this.thunderBufs.length}, wander=${this.wanderBufs.length}, through=${this.throughBufs.length})`,
            totalLoaded > 0 ? "ok" : "warn"
        );

        this._startLoops();
    }

    _buildGraph() {
        const ctx = this.ctx;
        this.masterGain = ctx.createGain();
        this.masterGain.gain.value = this.enabled ? 0.92 : 0.0;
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
        this.waterBedFilter.frequency.value = 5200;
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
            this.masterGain.gain.setTargetAtTime(this.enabled ? 0.92 : 0.0, this.ctx.currentTime, 0.05);
        }
    }

    updateAmbience(underwater, nearWater, panX, rainAmount, unifiedFill) {
        if (!this.ctx || !this.unlocked || !this.enabled) return;
        const t = this.ctx.currentTime;

        const targetWorldCutoff = underwater ? 620 : 18000;
        this.worldFilter.frequency.setTargetAtTime(targetWorldCutoff, t, 0.12);

        const targetRainGain = Math.min(0.62, rainAmount * (underwater ? 0.16 : 0.56) + unifiedFill * 0.06);
        this.rainGain.gain.setTargetAtTime(targetRainGain, t, 0.16);
        this.rainFilter.frequency.setTargetAtTime(underwater ? 460 : 9500 + rainAmount * 4500, t, 0.16);

        // Continuous water.ogg ambience bed (stronger & warm underwater, stereo-panned near shore)
        const targetBedGain = underwater ? 0.52 : Math.min(0.36, nearWater * 0.32 + unifiedFill * 0.08);
        this.waterBedGain.gain.setTargetAtTime(targetBedGain, t, 0.18);
        this.waterBedFilter.frequency.setTargetAtTime(underwater ? 780 : 4800, t, 0.18);

        if (this.waterBedPan) {
            this.waterBedPan.pan.setTargetAtTime(underwater ? 0 : Math.max(-0.85, Math.min(0.85, panX)), t, 0.16);
        }
    }

    _playOneShot(buf, { gain = 0.5, rate = 1.0, pan = 0.0, cutoff = 18000, delay = 0 } = {}) {
        if (!this.ctx || !this.unlocked || !this.enabled || !buf) return;
        if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});

        const now = this.ctx.currentTime + Math.max(0, delay);
        const offset = Math.min(this.trimOffsets.get(buf) || 0, buf.duration * 0.45);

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

        try { src.start(now, offset); } catch {}
    }

    playThunderPhysics(distMeters = 120, panX = 0, underwater = false) {
        const buf = this._pickNonRepeating(this.thunderBufs, "thunder");
        if (!buf) return;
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

    // Tap water / splash surface -> water_through
    playHandSplash(underwater = false) {
        const buf = this._pickNonRepeating(this.throughBufs.length ? this.throughBufs : this.wanderBufs, "through");
        if (!buf) return;
        this._playOneShot(buf, {
            gain: underwater ? 0.38 : 0.52,
            rate: 0.94 + Math.random() * 0.20,
            cutoff: underwater ? 620 : 9500
        });
    }

    // Walking / wading in shallow water -> water_wander (zero lag)
    playWadingStep(underwater = false, strength = 1.0) {
        const buf = this._pickNonRepeating(this.wanderBufs.length ? this.wanderBufs : this.throughBufs, "wander");
        if (!buf) return;
        this._playOneShot(buf, {
            gain: Math.min(0.65, (underwater ? 0.30 : 0.44) * strength),
            rate: 0.94 + Math.random() * 0.18,
            cutoff: underwater ? 680 : 8200
        });
    }

    // Plunging, fast swimming strokes, oar strokes -> water_through
    playSwimThrough(underwater = false, strength = 1.0) {
        const buf = this._pickNonRepeating(this.throughBufs.length ? this.throughBufs : this.wanderBufs, "through");
        if (!buf) return;
        this._playOneShot(buf, {
            gain: Math.min(0.72, (underwater ? 0.40 : 0.52) * strength),
            rate: 0.88 + Math.random() * 0.22,
            cutoff: underwater ? 720 : 8800
        });
    }

    // Gentle underwater movement / drifting -> water_wander
    playUnderwaterWander(strength = 1.0) {
        const buf = this._pickNonRepeating(this.wanderBufs.length ? this.wanderBufs : this.throughBufs, "wander");
        if (!buf) return;
        this._playOneShot(buf, {
            gain: Math.min(0.55, 0.38 * strength),
            rate: 0.90 + Math.random() * 0.16,
            cutoff: 1050
        });
    }
}
