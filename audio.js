// audio.js — Web Audio synthesizer & .ogg asset loader for water, rain, thunder & swimming SFX

export function createAudioSystem() {
    let ctx = null;
    let masterGain = null;
    let rainGain = null;
    let waterGain = null;
    let statusText = "Audio: ready on tap";
    const buffers = Object.create(null);

    function candidateAudioPaths(name) {
        return [
            `./assets/sounds/weather/${name}`,
            `./assets/sounds/ambient/${name}`,
            `assets/sounds/weather/${name}`,
            `assets/sounds/ambient/${name}`,
            `./${name}`,
            name
        ];
    }

    async function loadBuffer(name) {
        if (!ctx) return null;
        if (buffers[name]) return buffers[name];
        for (const p of candidateAudioPaths(name)) {
            try {
                const res = await fetch(p);
                if (!res.ok) continue;
                const arr = await res.arrayBuffer();
                const buf = await ctx.decodeAudioData(arr);
                buffers[name] = buf;
                return buf;
            } catch {}
        }
        return null;
    }

    async function unlockAndPreload() {
        try {
            if (!ctx) {
                const AudioCtx = window.AudioContext || window.webkitAudioContext;
                if (!AudioCtx) return;
                ctx = new AudioCtx();
                masterGain = ctx.createGain();
                masterGain.gain.value = 0.72;
                masterGain.connect(ctx.destination);

                rainGain = ctx.createGain();
                rainGain.gain.value = 0.0;
                rainGain.connect(masterGain);

                waterGain = ctx.createGain();
                waterGain.gain.value = 0.08;
                waterGain.connect(masterGain);
            }
            if (ctx.state === "suspended") {
                await ctx.resume();
            }

            const names = [
                "water.ogg", "water_stereofix.ogg",
                "rain1.ogg", "rain2.ogg", "rain3.ogg",
                "thunder1.ogg", "thunder2.ogg", "thunder3.ogg", "thunder4.ogg",
                ...Array.from({ length: 5 }, (_, i) => `water_wander${i + 1}.ogg`),
                ...Array.from({ length: 11 }, (_, i) => `water_through${i + 1}.ogg`)
            ];

            let loaded = 0;
            await Promise.all(names.map(async (n) => {
                const b = await loadBuffer(n);
                if (b) loaded++;
            }));

            startLoop("water_stereofix.ogg", waterGain, 0.25) || startLoop("water.ogg", waterGain, 0.25);
            for (const r of ["rain1.ogg", "rain2.ogg", "rain3.ogg"]) {
                startLoop(r, rainGain, 0.35);
            }

            statusText = loaded > 0 ? `Audio: ${loaded} clips loaded` : "Audio: synth active";
        } catch {
            statusText = "Audio: synth active";
        }
    }

    function startLoop(name, targetGain, vol) {
        const buf = buffers[name];
        if (!ctx || !buf || !targetGain) return false;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const g = ctx.createGain();
        g.gain.value = vol;
        src.connect(g);
        g.connect(targetGain);
        src.start();
        return true;
    }

    function playBuffer(names, vol = 0.7, pan = 0) {
        if (!ctx || !masterGain || ctx.state !== "running") return;
        const list = Array.isArray(names) ? names : [names];
        const buf = list.map((n) => buffers[n]).find(Boolean);
        if (!buf) return;

        const src = ctx.createBufferSource();
        src.buffer = buf;
        const g = ctx.createGain();
        g.gain.value = vol;
        if (ctx.createStereoPanner) {
            const p = ctx.createStereoPanner();
            p.pan.value = Math.max(-1, Math.min(1, pan));
            src.connect(g);
            g.connect(p);
            p.connect(masterGain);
        } else {
            src.connect(g);
            g.connect(masterGain);
        }
        src.start();
    }

    function updateWeatherAudio(rainAmount, headUnderwater) {
        if (!ctx || !rainGain || !waterGain) return;
        const now = ctx.currentTime;
        const rTarget = headUnderwater ? rainAmount * 0.08 : rainAmount * 0.65;
        const wTarget = headUnderwater ? 0.55 : 0.14;
        rainGain.gain.setTargetAtTime(rTarget, now, 0.25);
        waterGain.gain.setTargetAtTime(wTarget, now, 0.25);
    }

    function playThunderPhysics(distM = 120, pan = 0, under = false) {
        const delaySec = Math.min(2.2, Math.max(0.05, distM / 343));
        const atten = Math.max(0.12, Math.min(1.0, 140 / Math.max(40, distM))) * (under ? 0.32 : 0.95);
        setTimeout(() => {
            playBuffer(["thunder1.ogg", "thunder2.ogg", "thunder3.ogg", "thunder4.ogg"], atten, pan);
        }, delaySec * 1000);
    }

    function playWadingStep(under = false) {
        playBuffer(
            Array.from({ length: 5 }, (_, i) => `water_wander${i + 1}.ogg`),
            under ? 0.22 : 0.48,
            (Math.random() - 0.5) * 0.35
        );
    }

    function playSwimThrough(under = false, vol = 0.85) {
        playBuffer(
            Array.from({ length: 11 }, (_, i) => `water_through${i + 1}.ogg`),
            under ? vol * 0.42 : vol * 0.65,
            (Math.random() - 0.5) * 0.45
        );
    }

    function playUnderwaterWander() {
        playBuffer(
            Array.from({ length: 5 }, (_, i) => `water_wander${i + 1}.ogg`),
            0.35,
            (Math.random() - 0.5) * 0.5
        );
    }

    function playHandSplash(under = false) {
        playSwimThrough(under, under ? 0.5 : 0.72);
    }

    return {
        unlockAndPreload,
        updateWeatherAudio,
        playThunderPhysics,
        playWadingStep,
        playSwimThrough,
        playUnderwaterWander,
        playHandSplash,
        getStatusText: () => statusText
    };
}
