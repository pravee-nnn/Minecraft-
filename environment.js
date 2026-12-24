// environment.js — Photorealistic sky dome, volumetric cumulonimbus clouds, dendritic lightning, rain streaks & storm state

export const ENVIRONMENT_WGSL_CODE = /* wgsl */ `
fn evalFogColor(rd: vec3<f32>) -> vec3<f32> {
    let sunDir = normalize(SUN_DIR);
    let elev = clamp(max(rd.y, 0.0), 0.0, 1.0);
    let storm = u.boltData.z;
    let rain = u.weather.x;
    let flash = u.weather.z;

    // Clear-day Rayleigh sky: pale horizon -> rich azure -> deep zenith
    let clearHor = vec3<f32>(0.77, 0.88, 0.99);
    let clearMid = vec3<f32>(0.25, 0.54, 0.91);
    let clearZen = vec3<f32>(0.06, 0.22, 0.64);
    var clearCol = mix(clearHor, clearMid, pow(max(elev, 0.0001), 0.38));
    clearCol = mix(clearCol, clearZen, pow(max(elev, 0.0001), 1.25));

    // Storm overcast: moody slate-blue zenith with luminous silver-grey horizon
    let overcastMix = max(storm, rain * 0.85);
    let stormHor = vec3<f32>(0.48, 0.54, 0.62);
    let stormMid = vec3<f32>(0.28, 0.34, 0.43);
    let stormZen = vec3<f32>(0.15, 0.19, 0.27);
    var stormCol = mix(stormHor, stormMid, pow(max(elev, 0.0001), 0.44));
    stormCol = mix(stormCol, stormZen, pow(max(elev, 0.0001), 1.28));

    var c = mix(clearCol, stormCol, overcastMix);

    let sv = 1.0 - overcastMix * 0.88;
    let sd = max(dot(rd, sunDir), 0.0);
    if (sv > 0.02) {
        let sd4 = sd * sd * sd * sd;
        c = c + vec3<f32>(0.40, 0.27, 0.14) * sd4 * (1.0 - elev * 0.45) * sv
              + vec3<f32>(0.98, 0.92, 0.82) * pow(max(sd, 0.0001), 44.0) * 0.62 * sv;
    } else if (overcastMix > 0.2) {
        c = c + vec3<f32>(0.11, 0.12, 0.15) * pow(max(sd, 0.0001), 5.0) * overcastMix;
    }

    return c + vec3<f32>(0.26, 0.29, 0.42) * flash * 0.85;
}

fn evalReflectSky(rd: vec3<f32>) -> vec3<f32> {
    var c = evalFogColor(rd);
    if (rd.y <= 0.012) { return c; }

    let envTime = u.wetData.z;
    let storm = max(u.boltData.z, u.weather.x * 0.85);
    let flash = u.weather.z;
    let drift = vec2<f32>(envTime * 0.011, envTime * 0.004);
    let cp = rd.xz / (rd.y + 0.095) * 0.54 + drift;

    let n1 = noise2(cp);
    let n2 = noise2(cp * 2.22 + vec2<f32>(4.7, -2.3));
    let n3 = noise2(rot2(cp * 4.25, 0.55) + vec2<f32>(-2.1, 6.4));
    let billow = 1.0 - abs(n2 * 2.0 - 1.0);
    let shape = n1 * 0.54 + billow * 0.30 + n3 * 0.16;

    let cov = smoothstep(mix(0.54, 0.26, storm), mix(0.84, 0.60, storm), shape)
            * smoothstep(0.012, 0.16, rd.y);

    let clearCl = mix(vec3<f32>(0.64, 0.74, 0.88), vec3<f32>(1.28, 1.25, 1.20), smoothstep(0.28, 0.85, billow * 0.7 + n3 * 0.3));
    let silverRim = smoothstep(0.24, 0.66, 1.0 - n1 * 0.62 + billow * 0.38);
    let stormCl = mix(vec3<f32>(0.18, 0.22, 0.29), vec3<f32>(0.68, 0.74, 0.84), silverRim)
                + vec3<f32>(0.56, 0.58, 0.82) * flash * smoothstep(0.22, 0.84, billow);

    var refl = mix(c, mix(clearCl, stormCl, storm), cov * mix(0.88, 0.92, storm));

    if (u.weather.w > 0.02) {
        let bAz = u.boltData.x;
        let bDir = vec3<f32>(-sin(bAz), 0.25, -cos(bAz));
        let bDot = max(dot(normalize(rd), normalize(bDir)), 0.0);
        refl = refl + vec3<f32>(0.80, 0.84, 1.18) * pow(max(bDot, 0.0001), 24.0) * u.weather.w * 0.62;
    }
    return refl;
}

fn jag1D(y: f32, seed: f32) -> f32 {
    let i = floor(y);
    let f = fract(y);
    let uF = f * f * (3.0 - 2.0 * f);
    return mix(hash11(i + seed), hash11(i + 1.0 + seed), uF) * 2.0 - 1.0;
}

fn mainBoltX(y: f32, seed: f32) -> f32 {
    return jag1D(y * 2.6, seed * 13.7) * 0.15
         + jag1D(y * 7.2, seed * 29.3 + 4.1) * 0.058
         + jag1D(y * 18.5, seed * 51.1 + 9.7) * 0.023
         + jag1D(y * 43.0, seed * 83.9 + 2.3) * 0.0082
         + jag1D(y * 96.0, seed * 117.3 + 6.4) * 0.0028;
}

fn evalBoltCore(rd: vec3<f32>) -> vec4<f32> {
    let bb = u.weather.w;
    let fg = u.weather.z;
    if (bb < 0.002 && fg < 0.002) { return vec4<f32>(0.0); }

    let az = u.boltData.x;
    let seed = u.boltData.y;
    let age = u.boltData.w;
    let bFwd = vec3<f32>(-sin(az), 0.0, -cos(az));
    let pF = dot(rd, bFwd);
    if (pF < 0.16 || rd.y < -0.04) { return vec4<f32>(0.0); }

    let bRight = vec3<f32>(cos(az), 0.0, -sin(az));
    let bx = dot(rd, bRight) / pF;
    let by = rd.y / pF;
    if (abs(bx) > 1.85 || by > 1.55) { return vec4<f32>(0.0); }

    let yTop = 0.88;
    let leaderProgress = clamp(age * 22.0, 0.0, 1.0);
    let yBot = max(-0.04, yTop - leaderProgress * 0.94);

    // Broad cumulonimbus sheet-illumination glow behind the bolt trunk
    let topX = mainBoltX(0.64, seed);
    let ncMain = exp(-length(vec2<f32>((bx - topX) * 0.62, (by - 0.56) * 0.98)) * 1.85);
    let ncSide = exp(-length(vec2<f32>((bx - topX - 0.28 * sin(seed * 1.7)) * 0.88, (by - 0.45) * 1.25)) * 2.35) * 0.55;
    let nc = clamp(ncMain + ncSide, 0.0, 1.35);

    var e = 0.0;
    if (bb >= 0.004 && by >= yBot && by <= yTop) {
        let d = abs(bx - mainBoltX(by, seed));
        let core = exp(-d * 560.0) * 16.0;
        let corona = exp(-d * 94.0) * 2.35;
        let aura = exp(-d * 18.0) * 0.48;
        let cloudExitFade = 1.0 - smoothstep(yTop - 0.16, yTop, by);
        let bead = 0.84 + 0.30 * sin(by * 64.0 + seed * 11.0);
        e = e + (core + corona + aura) * cloudExitFade * bead;

        // Ground contact flash at horizon
        if (leaderProgress > 0.92 && by < 0.09) {
            let gD = length(vec2<f32>(bx - mainBoltX(0.0, seed), by * 2.0));
            e = e + exp(-gD * 12.0) * 3.2 * smoothstep(0.92, 1.0, leaderProgress);
        }
    }

    // Forked dendritic branches + fine tertiary twigs
    if (bb >= 0.004) {
        for (var b = 0; b < 7; b++) {
            let fb = f32(b);
            let yS = 0.78 - fb * 0.105 + (hash11(seed * 5.1 + fb * 7.3) - 0.5) * 0.045;
            let sgn = select(-1.0, 1.0, hash11(seed * 9.7 + fb * 13.1) > 0.48);
            let bL = 0.16 + hash11(seed * 3.3 + fb * 17.9) * 0.28;
            if (by < yS && by > max(yBot, yS - bL)) {
                let dy = yS - by;
                let fr = dy / bL;
                let k = (jag1D(dy * 20.0, seed * 23.0 + fb * 37.0) * 0.044
                      + jag1D(dy * 50.0, seed * 61.0 + fb * 19.0) * 0.016)
                      * smoothstep(0.0, 0.025, dy);
                let brX = mainBoltX(yS, seed) + sgn * dy * (0.50 + fb * 0.11) + k;
                let d = abs(bx - brX);
                let tp = (1.0 - fr) * (1.0 - fr);
                e = e + (exp(-d * (560.0 + fr * 320.0)) * 5.6 + exp(-d * 98.0) * 0.85) * tp;

                if (b < 3 && fr > 0.24 && fr < 0.82) {
                    let subDy = dy - bL * 0.24;
                    let subFr = subDy / (bL * 0.58);
                    let subX = brX - sgn * subDy * 0.44 + jag1D(subDy * 36.0, seed * 41.0 + fb * 71.0) * 0.019;
                    let sd = abs(bx - subX);
                    e = e + exp(-sd * (720.0 + subFr * 260.0)) * 2.4 * (1.0 - subFr) * (1.0 - subFr);
                }
            }
        }
    }

    let boltCol = mix(vec3<f32>(0.62, 0.70, 1.0), vec3<f32>(1.0, 0.99, 1.0), clamp(e * 0.22, 0.0, 1.0));
    return vec4<f32>(boltCol * e * bb, nc);
}

fn billowOctave(p: vec2<f32>) -> f32 {
    return 1.0 - abs(noise2(p) * 2.0 - 1.0);
}

fn cloudDensity3D(p: vec3<f32>, storm: f32) -> f32 {
    let h = p.y;
    if (h <= 0.0 || h >= 1.0) { return 0.0; }

    // Flat condensation base, puffy cauliflower mid-deck, and storm anvil spread
    let baseCut = smoothstep(0.0, 0.11, h);
    let topTaper = 1.0 - smoothstep(0.28, 1.0, h);
    let anvilSpread = smoothstep(0.58, 0.86, h) * (1.0 - smoothstep(0.86, 1.0, h)) * 0.20 * storm;
    let hs = baseCut * topTaper + anvilSpread;

    let envTime = u.wetData.z;
    let dr = vec2<f32>(envTime * 0.011, envTime * 0.004);
    let q0 = p.xz * 0.39 + dr;
    let bm = noise2(q0) * 0.64 + noise2(q0 * 2.10 + vec2<f32>(4.2, -3.1)) * 0.36;

    if (bm + hs * 0.28 < mix(0.32, 0.13, storm)) { return 0.0; }

    let q1 = p.xz * 1.22 + dr * 1.35 + vec2<f32>(h * 0.32, -h * 0.22);
    let q2 = rot2(q1 * 2.24, 0.56) + vec2<f32>(7.1, 2.9);
    let q3 = rot2(q2 * 2.18, -0.49) + vec2<f32>(1.7, 9.3);
    let det = billowOctave(q1) * 0.52 + billowOctave(q2) * 0.32 + billowOctave(q3) * 0.16;

    let raw = bm * 0.62 + det * 0.52 - 0.15 * h + hs * 0.22;
    return smoothstep(mix(0.58, 0.34, storm), mix(0.86, 0.64, storm), raw) * mix(1.25, 2.15, storm);
}

fn hgPhase(ct: f32, g: f32) -> f32 {
    let g2 = g * g;
    return (1.0 - g2) / (4.0 * 3.14159265 * pow(max(1.0 + g2 - 2.0 * g * ct, 0.001), 1.5));
}

fn renderSkyVolumetric(rd: vec3<f32>) -> vec3<f32> {
    let sunDir = normalize(SUN_DIR);
    let elev = clamp(rd.y, 0.0, 1.0);
    let storm = max(u.boltData.z, u.weather.x * 0.85);
    let flash = u.weather.z;

    var sky = evalFogColor(rd);
    let sv = 1.0 - storm * 0.90;
    let sd = max(dot(rd, sunDir), 0.0);
    if (sv > 0.02) {
        sky = sky + vec3<f32>(1.0, 0.98, 0.92) * smoothstep(0.9960, 0.9982, sd) * 6.5 * sv;
    }

    let be = evalBoltCore(rd);
    let bRGB = be.rgb;
    let bCh = be.a;

    if (rd.y <= 0.012) { return sky + bRGB; }

    let invY = 1.0 / (rd.y + 0.072);
    let tS = 0.80 * invY;
    let tE = 2.20 * invY;
    let qL = u.camAngles.z;
    let steps = select(8, select(10, 13, qL > 1.5), qL > 0.5);
    let invSteps = 1.0 / f32(steps);
    let dt = (tE - tS) * invSteps;

    let sp = mix(hgPhase(sd, 0.72), hgPhase(sd, -0.25), 0.28) * 5.0 + 0.65;
    let sunLight = mix(vec3<f32>(1.48, 1.36, 1.20), vec3<f32>(0.78, 0.82, 0.92), storm);
    let ambTop = mix(vec3<f32>(0.56, 0.72, 0.96), vec3<f32>(0.70, 0.76, 0.88), storm);
    let ambBot = mix(vec3<f32>(0.34, 0.43, 0.58), vec3<f32>(0.18, 0.22, 0.30), storm);
    let hzTint = evalFogColor(vec3<f32>(rd.x, 0.02, rd.z));

    let segLen = 1.95 * invSteps;
    var tr = 1.0;
    var acc = vec3<f32>(0.0);
    var ins = false;

    for (var i = 0; i < 13; i++) {
        if (i >= steps || tr < 0.03) { break; }
        let fr = (f32(i) + 0.5) * invSteps;

        if (!ins && fr >= 0.46) {
            acc = acc + bRGB * tr;
            ins = true;
        }

        let pXZ = rd.xz * (tS + dt * (f32(i) + 0.5));
        let p = vec3<f32>(pXZ.x, fr, pXZ.y);
        let dens = cloudDensity3D(p, storm);

        if (dens > 0.004) {
            let dS1 = cloudDensity3D(p + vec3<f32>(sunDir.x * 0.16, 0.16, sunDir.z * 0.16), storm);
            let dS2 = cloudDensity3D(p + vec3<f32>(sunDir.x * 0.36, 0.32, sunDir.z * 0.36), storm);
            let od = (dS1 * 1.40 + dS2 * 0.90 + dens * 0.34) * 1.48;
            let beer = exp(-od) + 0.45 * exp(-od * 0.25);
            let powd = 1.0 - exp(-dens * 3.0);

            var sL = sunLight * beer * (0.44 + 0.86 * powd) * sp * mix(1.0, 0.40, storm)
                   + mix(ambBot, ambTop, smoothstep(0.05, 0.90, fr)) * (0.56 + 0.44 * beer);

            if (flash > 0.002 && bCh > 0.01) {
                let innerGlow = exp(-dens * 0.90) * (0.42 + 0.65 * exp(-pow((fr - 0.50) * 2.4, 2.0)));
                let sheetCol = mix(vec3<f32>(0.68, 0.74, 1.0), vec3<f32>(1.0, 0.98, 1.0), clamp(bCh, 0.0, 1.0));
                sL = sL + sheetCol * bCh * flash * (0.48 + 1.75 * innerGlow) * 3.0;
            }

            let sa = 1.0 - exp(-dens * segLen * 2.75);
            acc = acc + tr * sL * sa;
            tr = tr * (1.0 - sa);
        }
    }

    if (!ins) { acc = acc + bRGB * tr; }

    let cloudOut = mix(hzTint, acc + sky * tr, smoothstep(0.012, 0.19, rd.y));
    let sheetSkyLift = vec3<f32>(0.18, 0.20, 0.29) * flash * (0.30 + 0.55 * elev);
    return cloudOut + sheetSkyLift;
}

fn renderFallingRain(ro: vec3<f32>, rd: vec3<f32>, maxDist: f32) -> f32 {
    let rA = u.weather.x;
    if (rA < 0.01) { return 0.0; }
    let hL = length(rd.xz);
    if (hL < 0.08) { return 0.0; }

    let envTime = u.wetData.z;
    let qL = u.camAngles.z;
    let mL = select(2, select(3, 4, qL > 1.5), qL > 0.5);
    let windSlant = (0.14 + 0.05 * sin(envTime * 0.65)) * rA;
    let baseAng = atan2(rd.x, rd.z);
    var a = 0.0;

    for (var i = 0; i < 4; i++) {
        if (i >= mL) { break; }
        let R = select(select(2.2, 4.8, i == 1), select(8.4, 13.6, i == 3), i >= 2);
        let t = R / hL;
        if (t >= maxDist) { continue; }

        let p = ro + rd * t;
        if (p.y < WATER_Y) { continue; }
        if (p.y <= f32(getTopY(i32(floor(p.x)), i32(floor(p.z)))) + 1.0) { continue; }

        let w = select(select(0.42, 0.34, i == 1), select(0.24, 0.16, i == 3), i >= 2);
        let ang = baseAng + (p.y - ro.y) * windSlant * 0.08;
        let uC = (ang / 6.2831853 + 0.5) * floor(R * 72.0);
        let cId = floor(uC);
        let cS = hash21(vec2<f32>(cId, f32(i) * 19.3));
        let vC = (p.y + envTime * (17.5 + cS * 4.8)) * 0.72 + cS * 37.0;
        let rF = fract(vC);
        let cH = hash21(vec2<f32>(cId * 1.7 + f32(i) * 13.0, floor(vC) * 2.3));
        if (cH < 1.0 - 0.32 * rA) { continue; }

        let dx = abs(fract(uC) - (0.2 + 0.6 * fract(cH * 17.3)));
        let wd = mix(0.028, 0.050, f32(i) * 0.33);
        if (dx > wd) { continue; }

        let streak = (1.0 - smoothstep(0.0, wd, dx)) * smoothstep(0.0, 0.05, rF) * (1.0 - smoothstep(0.04, 0.36, rF));
        a = a + streak * w;
    }

    return clamp(a * rA, 0.0, 0.76);
}
`;

export function createEnvironmentSystem({ stormAudio, WATER_Y, thunderBtn }) {
    let rainEnabled = false;
    let thunderStormEnabled = false;
    let rainAmount = 0;
    let surfaceWetness = 0;
    let unifiedFill = 0;
    let runoffFlow = 0;
    let stormDark = 0;
    let boltStartTime = -100;
    let boltAzimuth = 1.55;
    let boltSeed = 1;
    let boltIsSheet = false;
    let nextStrikeAt = -1;
    let firstStormBolt = true;

    function evalLightningEnvelope(age, isSheet) {
        if (age < 0 || age > 0.95) return { bolt: 0, flash: 0 };

        if (isSheet) {
            const pulse1 = Math.exp(-Math.pow((age - 0.09) / 0.12, 2.0)) * 0.90;
            const pulse2 = Math.exp(-Math.pow((age - 0.34) / 0.16, 2.0)) * 0.62;
            return { bolt: 0, flash: Math.min(1.2, pulse1 + pulse2) };
        }

        let b = 0;
        if (age < 0.045) {
            b = (age / 0.045) * 0.35;
        } else if (age < 0.14) {
            b = Math.exp(-(age - 0.045) * 23) * 1.65;
        }
        const r1 = age - 0.155;
        if (r1 >= 0 && r1 < 0.12) b = Math.max(b, Math.exp(-r1 * 26) * 1.25);
        const r2 = age - 0.29;
        if (r2 >= 0 && r2 < 0.15) b = Math.max(b, Math.exp(-r2 * 21) * 0.88);
        const r3 = age - 0.45;
        if (r3 >= 0 && r3 < 0.14) b = Math.max(b, Math.exp(-r3 * 24) * 0.52);

        const afterGlow = Math.exp(-Math.max(0, age - 0.045) * 4.1) * 0.62;
        return { bolt: b, flash: Math.min(1.6, b * 0.86 + afterGlow) };
    }

    function spawnStormLightning(front, currentTime, cam, py) {
        const off = (Math.random() - 0.5) * (front ? 0.55 : 2.2);
        boltAzimuth = cam.lookYaw + off;
        boltSeed = Math.random() * 999 + 1;
        boltStartTime = currentTime;
        boltIsSheet = !front && Math.random() < 0.26;
        const distM = boltIsSheet ? (140 + Math.random() * 210) : (48 + Math.random() * 240);
        const under = (py + 1.55) < WATER_Y || cam.y < WATER_Y;
        stormAudio?.playThunderPhysics(distM, Math.sin(off) * 0.85, under);

        if (thunderBtn && !boltIsSheet) {
            thunderBtn.classList.add("strike");
            setTimeout(() => thunderBtn.classList.remove("strike"), 280);
        }
    }

    function toggleRain() {
        rainEnabled = !rainEnabled;
        return rainEnabled;
    }

    function toggleThunder(currentTime) {
        thunderStormEnabled = !thunderStormEnabled;
        nextStrikeAt = thunderStormEnabled ? currentTime + 0.18 : -1;
        return thunderStormEnabled;
    }

    function update(dt, currentTime, cam, py) {
        rainAmount += ((rainEnabled ? 1 : 0) - rainAmount) * (1 - Math.exp(-2.4 * dt));
        if (rainEnabled) {
            surfaceWetness = Math.min(1, surfaceWetness + dt / 3.8);
            if (surfaceWetness > 0.30) unifiedFill = Math.min(1, unifiedFill + dt / 14);
        } else {
            unifiedFill = Math.max(0, unifiedFill - dt / 24);
            surfaceWetness = Math.max(0, surfaceWetness - dt / 28);
        }

        runoffFlow += (Math.min(1, rainAmount * 0.65 + unifiedFill * 0.75) - runoffFlow) * (1 - Math.exp(-2 * dt));
        const tStorm = (rainEnabled || thunderStormEnabled) ? 1 : 0;
        stormDark += (tStorm - stormDark) * (1 - Math.exp(-(tStorm > stormDark ? 2.2 : 0.9) * dt));

        if (thunderStormEnabled && nextStrikeAt > 0 && currentTime >= nextStrikeAt) {
            spawnStormLightning(firstStormBolt, currentTime, cam, py);
            firstStormBolt = false;
            nextStrikeAt = currentTime + 3.8 + Math.random() * 5.2;
        }
        if (!thunderStormEnabled) firstStormBolt = true;

        const boltAge = currentTime - boltStartTime;
        const lEnv = evalLightningEnvelope(boltAge, boltIsSheet);

        return {
            rainEnabled,
            thunderStormEnabled,
            rainAmount,
            surfaceWetness,
            unifiedFill,
            runoffFlow,
            stormDark,
            boltAzimuth,
            boltSeed,
            boltAge,
            flash: lEnv.flash,
            bolt: lEnv.bolt
        };
    }

    function getStatusText(boatInfo) {
        if (boatInfo.inBoat) {
            return `Rowing Boat | Speed: ${(Math.abs(boatInfo.speed) * 1.4).toFixed(1)} m/s`;
        }
        if (rainEnabled || thunderStormEnabled) {
            const label = rainEnabled && thunderStormEnabled ? "Thunderstorm" : rainEnabled ? "Rain" : "Thunder";
            return `${label} | Water: ${Math.round(unifiedFill * 100)}%`;
        }
        if (unifiedFill > 0.02) {
            return `Draining: ${Math.round(unifiedFill * 100)}%`;
        }
        return "Weather: Clear Cumulus";
    }

    return {
        toggleRain,
        toggleThunder,
        update,
        getStatusText
    };
}
