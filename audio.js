// @ts-nocheck
// audio.js — Abort-safe spatial Web Audio engine for rain, physics-delayed thunder, water ambience, wading & underwater swim SFX

const logLoad = (msg, type = "info") => window.__logLoad?.(msg, type);

async function fetchArrayBuffer(url, timeoutMs = 3000) {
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

    async _decodeUrl(url, timeoutMs = 3000) {
        const arr = await fetchArrayBuffer(url, timeoutMs);
        if (!arr || !this.ctx) return null;
        try {
            return await this.ctx.decodeAudioData(arr);
        } catch {
            return null;
        }
    }

    async _detectDir(primaryDir, testFile) {
        const first = await this._decodeUrl(`${primaryDir}${testFile}`, 2500);
        if (first) return { dir: primaryDir, firstBuf: first };
        const fallback = await this._decodeUrl(`./${testFile}`, 2000);
        if (fallback) return { dir: "./", firstBuf: fallback };
        return { dir: primaryDir, firstBuf: null };
    }

    async preloadAll() {
        if (!this.ctx) {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) {
                logLoad("Web Audio API unavailable", "warn");
                return;
            }
            this.ctx = new AudioCtx();
            this._buildGraph();
        }

        // Probe ambient & weather folders once so missing paths don't spam sockets
        const [ambProbe, wthProbe] = await Promise.all([
            this._detectDir("./assets/sounds/ambient/", "water_stereofix.ogg"),
            this._detectDir("./assets/sounds/weather/", "rain1.ogg")
        ]);

        const ambDir = ambProbe.dir;
        const wthDir = wthProbe.dir;

        this.waterBedBuf = ambProbe.firstBuf || await this._decodeUrl(`${ambDir}water.ogg`, 2500);

        const weatherJobs = [
            { group: "rain", url: null, preloaded: wthProbe.firstBuf },
            { group: "rain", url: `${wthDir}rain2.ogg` },
            { group: "rain", url: `${wthDir}rain3.ogg` },
            { group: "thunder", url: `${wthDir}thunder1.ogg` },
            { group: "thunder", url: `${wthDir}thunder2.ogg` },
            { group: "thunder", url: `${wthDir}thunder3.ogg` },
            { group: "thunder", url: `${wthDir}thunder4.ogg` }
        ];

        const ambientJobs = [
            ...[1, 2, 3, 4, 5].map((i) => ({ group: "wander", url: `${ambDir}water_wander${i}.ogg` })),
            ...Array.from({ length: 11 }, (_, i) => ({ group: "through", url: `${ambDir}water_through${i + 1}.ogg` }))
        ];

        const allJobs = [...weatherJobs, ...ambientJobs];

        // Limit concurrency to 3 so local dev servers (e.g. 127.0.0.1:8158) don't stall
        const decoded = await runPool(allJobs, 3, async (job) => {
            if (job.preloaded) return { group: job.group, buf: job.preloaded };
            if (!job.url) return { group: job.group, buf: null };
            const buf = await this._decodeUrl(job.url, 2500);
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
            `Audio loaded (${totalLoaded} clips: bed=${this.waterBedBuf ? 1 : 0}, r=${this.rainBufs.length}, th=${this.thunderBufs.length}, w=${this.wanderBufs.length}, t=${this.throughBufs.length})`,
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
