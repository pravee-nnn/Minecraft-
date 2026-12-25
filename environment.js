// @ts-nocheck
// environment.js - Hyper-realistic towering cumulonimbus clouds, internal lightning scatter & forked bolts

export const ENVIRONMENT_WGSL_CODE = /* wgsl */ `
fn evalFogColor(rd: vec3<f32>) -> vec3<f32> {
    let sunDir = normalize(SUN_DIR);
    let elev = clamp(max(rd.y, 0.0), 0.0, 1.0);
    let storm = max(u.boltData.z, u.weather.x * 0.85);
    let flash = u.weather.z;

    let clearHor = vec3<f32>(0.76, 0.88, 0.99);
    let clearMid = vec3<f32>(0.22, 0.52, 0.90);
    let clearZen = vec3<f32>(0.05, 0.19, 0.58);
    var clearCol = mix(clearHor, clearMid, pow(max(elev, 0.0001), 0.38));
    clearCol = mix(clearCol, clearZen, pow(max(elev, 0.0001), 1.25));

    // Deep, moody real-life storm sky (dark slate zenith, brooding horizon)
    let stormHor = vec3<f32>(0.24, 0.27, 0.33);
    let stormMid = vec3<f32>(0.10, 0.13, 0.19);
    let stormZen = vec3<f32>(0.03, 0.05, 0.09);
    var stormCol = mix(stormHor, stormMid, pow(max(elev, 0.0001), 0.42));
    stormCol = mix(stormCol, stormZen, pow(max(elev, 0.0001), 1.15));

    var c = mix(clearCol, stormCol, storm);

    let sv = 1.0 - storm * 0.92;
    let sd = max(dot(rd, sunDir), 0.0);
    if (sv > 0.02) {
        let sd4 = sd * sd * sd * sd;
        c = c + vec3<f32>(0.42, 0.28, 0.14) * sd4 * (1.0 - elev * 0.45) * sv
              + vec3<f32>(1.0, 0.94, 0.84) * pow(max(sd, 0.0001), 48.0) * 0.65 * sv;
    }

    // Subtle atmospheric flash lift without washing out the dark storm sky
    return c + vec3<f32>(0.18, 0.19, 0.28) * flash * 0.24;
}

fn evalReflectSky(rd: vec3<f32>) -> vec3<f32> {
    var c = evalFogColor(rd);
    if (rd.y <= 0.008) { return c; }

    let storm = max(u.boltData.z, u.weather.x * 0.85);
    let flash = u.weather.z;
    let drift = vec2<f32>(u.time * 0.009, u.time * 0.003);
    let cp = rd.xz / (rd.y + 0.085) * 0.52 + drift;

    let n1 = noise2(cp);
    let n2 = noise2(cp * 2.15 + vec2<f32>(4.7, -2.3));
    let n3 = noise2(rot2(cp * 4.4, 0.55) + vec2<f32>(-2.1, 6.4));
    let billow = 1.0 - abs(n2 * 2.0 - 1.0);
    let shape = n1 * 0.52 + billow * 0.32 + n3 * 0.16;

    let cov = smoothstep(mix(0.54, 0.22, storm), mix(0.84, 0.56, storm), shape)
            * smoothstep(0.008, 0.15, rd.y);

    let clearCl = mix(vec3<f32>(0.62, 0.72, 0.86), vec3<f32>(1.30, 1.26, 1.20), smoothstep(0.28, 0.85, billow * 0.7 + n3 * 0.3));
    let stormCl = mix(vec3<f32>(0.09, 0.11, 0.15), vec3<f32>(0.42, 0.46, 0.54), smoothstep(0.30, 0.80, billow))
                + vec3<f32>(0.65, 0.62, 0.85) * flash * 0.95 * smoothstep(0.20, 0.82, billow);

    var refl = mix(c, mix(clearCl, stormCl, storm), cov * mix(0.88, 0.95, storm));

    if (u.weather.w > 0.02) {
        let bAz = u.boltData.x;
        let bDir = vec3<f32>(-sin(bAz), 0.22, -cos(bAz));
        let bDot = max(dot(normalize(rd), normalize(bDir)), 0.0);
        refl = refl + vec3<f32>(0.85, 0.82, 1.15) * pow(max(bDot, 0.0001), 28.0) * u.weather.w * 0.85;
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
    return jag1D(y * 2.8, seed * 13.7) * 0.16
         + jag1D(y * 7.6, seed * 29.3 + 4.1) * 0.062
         + jag1D(y * 19.5, seed * 51.1 + 9.7) * 0.025
         + jag1D(y * 46.0, seed * 83.9 + 2.3) * 0.009
         + jag1D(y * 105.0, seed * 117.3 + 6.4) * 0.003;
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
    if (pF < 0.14 || rd.y < -0.04) { return vec4<f32>(0.0); }

    let bRight = vec3<f32>(cos(az), 0.0, -sin(az));
    let bx = dot(rd, bRight) / pF;
    let by = rd.y / pF;
    if (abs(bx) > 1.95 || by > 1.65) { return vec4<f32>(0.0); }

    let yTop = 0.92;
    let leaderProgress = clamp(age * 24.0, 0.0, 1.0);
    let yBot = max(-0.04, yTop - leaderProgress * 0.98);

    // Wide internal cloud-illumination core (glows behind/inside the cumulonimbus)
    let topX = mainBoltX(0.58, seed);
    let ncMain = exp(-length(vec2<f32>((bx - topX) * 0.48, (by - 0.52) * 0.85)) * 1.55);
    let ncSide = exp(-length(vec2<f32>((bx - topX - 0.34 * sin(seed * 1.7)) * 0.72, (by - 0.42) * 1.10)) * 2.0) * 0.65;
    let nc = clamp(ncMain + ncSide, 0.0, 1.45);

    var e = 0.0;
    if (bb >= 0.004 && by >= yBot && by <= yTop) {
        let d = abs(bx - mainBoltX(by, seed));
        let core = exp(-d * 640.0) * 20.0;
        let corona = exp(-d * 110.0) * 2.8;
        let aura = exp(-d * 22.0) * 0.55;
        let cloudExitFade = 1.0 - smoothstep(yTop - 0.14, yTop, by);
        let bead = 0.82 + 0.34 * sin(by * 72.0 + seed * 11.0);
        e = e + (core + corona + aura) * cloudExitFade * bead;

        if (leaderProgress > 0.90 && by < 0.08) {
            let gD = length(vec2<f32>(bx - mainBoltX(0.0, seed), by * 2.2));
            e = e + exp(-gD * 14.0) * 3.8 * smoothstep(0.90, 1.0, leaderProgress);
        }
    }

    // 10 jagged dendritic branches + secondary forks
    if (bb >= 0.004) {
        for (var b = 0; b < 10; b++) {
            let fb = f32(b);
            let yS = 0.84 - fb * 0.082 + (hash11(seed * 5.1 + fb * 7.3) - 0.5) * 0.04;
            let sgn = select(-1.0, 1.0, hash11(seed * 9.7 + fb * 13.1) > 0.48);
            let bL = 0.16 + hash11(seed * 3.3 + fb * 17.9) * 0.32;
            if (by < yS && by > max(yBot, yS - bL)) {
                let dy = yS - by;
                let fr = dy / bL;
                let k = (jag1D(dy * 22.0, seed * 23.0 + fb * 37.0) * 0.050
                      + jag1D(dy * 54.0, seed * 61.0 + fb * 19.0) * 0.019)
                      * smoothstep(0.0, 0.022, dy);
                let brX = mainBoltX(yS, seed) + sgn * dy * (0.50 + fb * 0.09) + k;
                let d = abs(bx - brX);
                let tp = (1.0 - fr) * (1.0 - fr);
                e = e + (exp(-d * (580.0 + fr * 320.0)) * 7.5 + exp(-d * 100.0) * 1.2) * tp;

                if (b < 5 && fr > 0.20 && fr < 0.85) {
                    let subDy = dy - bL * 0.20;
                    let subFr = subDy / (bL * 0.64);
                    let subX = brX - sgn * subDy * 0.46 + jag1D(subDy * 38.0, seed * 41.0 + fb * 71.0) * 0.022;
                    let sd = abs(bx - subX);
                    e = e + exp(-sd * (740.0 + subFr * 260.0)) * 3.5 * (1.0 - subFr) * (1.0 - subFr);
                }
            }
        }
    }

    // Hot white-pink core with electric violet-blue corona
    let boltCol = mix(vec3<f32>(0.55, 0.52, 1.0), vec3<f32>(1.0, 0.96, 0.98), clamp(e * 0.14, 0.0, 1.0));
    return vec4<f32>(boltCol * e * bb * 1.45, nc);
}

fn billowOctave(p: vec2<f32>) -> f32 {
    return 1.0 - abs(noise2(p) * 2.0 - 1.0);
}

fn cloudDensity3D(p: vec3<f32>, storm: f32) -> f32 {
    let h = p.y;
    if (h <= 0.0 || h >= 1.0) { return 0.0; }

    // Towering cumulonimbus vertical profile: flat dark base, tall billowing column, wide anvil top
    let baseCut = smoothstep(0.0, 0.08, h);
    let topTaper = 1.0 - smoothstep(0.24, 1.0, h);
    let anvilSpread = smoothstep(0.55, 0.88, h) * (1.0 - smoothstep(0.88, 1.0, h)) * 0.34 * storm;
    let hs = baseCut * topTaper + anvilSpread;

    let dr = vec2<f32>(u.time * 0.009, u.time * 0.003);
    let q0 = p.xz * 0.34 + dr;
    let bm = noise2(q0) * 0.62 + noise2(q0 * 2.05 + vec2<f32>(4.2, -3.1)) * 0.38;

    if (bm + hs * 0.30 < mix(0.32, 0.10, storm)) { return 0.0; }

    let q1 = p.xz * 1.08 + dr * 1.3 + vec2<f32>(h * 0.32, -h * 0.22);
    let q2 = rot2(q1 * 2.15, 0.58) + vec2<f32>(7.1, 2.9);
    let q3 = rot2(q2 * 2.25, -0.51) + vec2<f32>(1.7, 9.3);
    let q4 = rot2(q3 * 2.15, 0.44) + vec2<f32>(-4.3, 5.2);
    let det = billowOctave(q1) * 0.45 + billowOctave(q2) * 0.29 + billowOctave(q3) * 0.17 + billowOctave(q4) * 0.09;

    let raw = bm * 0.56 + det * 0.58 - 0.16 * h + hs * 0.28;
    return smoothstep(mix(0.56, 0.26, storm), mix(0.84, 0.56, storm), raw) * mix(1.45, 2.85, storm);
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
    let sv = 1.0 - storm * 0.92;
    let sd = max(dot(rd, sunDir), 0.0);
    if (sv > 0.02) {
        sky = sky + vec3<f32>(1.0, 0.98, 0.92) * smoothstep(0.9960, 0.9982, sd) * 6.5 * sv;
    }

    let be = evalBoltCore(rd);
    let bRGB = be.rgb;
    let bCh = be.a;

    if (rd.y <= 0.008) { return sky + bRGB; }

    let invY = 1.0 / (rd.y + 0.068);
    let tS = 0.72 * invY;
    let tE = 2.35 * invY;
    let qL = u.camAngles.z;
    let steps = select(7, select(9, 12, qL > 1.5), qL > 0.5);
    let invSteps = 1.0 / f32(steps);
    let dt = (tE - tS) * invSteps;

    let sp = mix(hgPhase(sd, 0.72), hgPhase(sd, -0.25), 0.28) * 5.0 + 0.65;
    let sunLight = mix(vec3<f32>(1.48, 1.36, 1.20), vec3<f32>(0.52, 0.56, 0.66), storm);
    // Dramatic dark storm underbelly vs lit anvil top
    let ambTop = mix(vec3<f32>(0.56, 0.72, 0.96), vec3<f32>(0.52, 0.56, 0.66), storm);
    let ambBot = mix(vec3<f32>(0.34, 0.43, 0.58), vec3<f32>(0.06, 0.08, 0.12), storm);
    let hzTint = evalFogColor(vec3<f32>(rd.x, 0.015, rd.z));

    let segLen = 2.05 * invSteps;
    var tr = 1.0;
    var acc = vec3<f32>(0.0);
    var ins = false;

    for (var i = 0; i < 12; i++) {
        if (i >= steps || tr < 0.025) { break; }
        let fr = (f32(i) + 0.5) * invSteps;

        // Weave lightning bolt inside the mid-cloud layer so foreground cloud puffs partially occlude it
        if (!ins && fr >= 0.38) {
            acc = acc + bRGB * max(tr, 0.22);
            ins = true;
        }

        let pXZ = rd.xz * (tS + dt * (f32(i) + 0.5));
        let p = vec3<f32>(pXZ.x, fr, pXZ.y);
        let dens = cloudDensity3D(p, storm);

        if (dens > 0.004) {
            let dS1 = cloudDensity3D(p + vec3<f32>(sunDir.x * 0.16, 0.16, sunDir.z * 0.16), storm);
            let dS2 = cloudDensity3D(p + vec3<f32>(sunDir.x * 0.36, 0.32, sunDir.z * 0.36), storm);
            let od = (dS1 * 1.45 + dS2 * 0.95 + dens * 0.36) * 1.55;
            let beer = exp(-od) + 0.42 * exp(-od * 0.24);
            let powd = 1.0 - exp(-dens * 3.2);

            var sL = sunLight * beer * (0.42 + 0.88 * powd) * sp * mix(1.0, 0.32, storm)
                   + mix(ambBot, ambTop, smoothstep(0.06, 0.88, fr)) * (0.48 + 0.52 * beer);

            // Dramatic internal storm-cloud lightning scatter (silver-violet/warm-white glow from within)
            if (flash > 0.002 && bCh > 0.01) {
                let innerGlow = exp(-dens * 0.72) * (0.45 + 0.85 * exp(-pow((fr - 0.48) * 2.2, 2.0)));
                let sheetCol = mix(vec3<f32>(0.62, 0.58, 0.96), vec3<f32>(1.0, 0.94, 0.96), clamp(bCh * 0.85, 0.0, 1.0));
                sL = sL + sheetCol * bCh * flash * (0.55 + 1.85 * innerGlow) * 2.6;
            }

            let sa = 1.0 - exp(-dens * segLen * 2.95);
            acc = acc + tr * sL * sa;
            tr = tr * (1.0 - sa);
        }
    }

    if (!ins) { acc = acc + bRGB * max(tr, 0.22); }

    let cloudOut = mix(hzTint, acc + sky * tr, smoothstep(0.008, 0.17, rd.y));
    return cloudOut + vec3<f32>(0.10, 0.11, 0.18) * flash * (0.14 + 0.24 * elev);
}

fn renderFallingRain(ro: vec3<f32>, rd: vec3<f32>, maxDist: f32) -> f32 {
    let rA = u.weather.x;
    if (rA < 0.01) { return 0.0; }
    let hL = length(rd.xz);
    if (hL < 0.08) { return 0.0; }

    let qL = u.camAngles.z;
    let mL = select(2, select(3, 4, qL > 1.5), qL > 0.5);
    let windSlant = (0.14 + 0.05 * sin(u.time * 0.65)) * rA;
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
        let vC = (p.y + u.time * (17.5 + cS * 4.8)) * 0.72 + cS * 37.0;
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
    let boltDistNorm = 0.5;
    let nextStrikeAt = -1;
    let firstStormBolt = true;

    function evalLightningEnvelope(age) {
        if (age < 0 || age > 0.95) return { bolt: 0, flash: 0 };

        let b = 0;
        if (age < 0.045) {
            b = (age / 0.045) * 0.38;
        } else if (age < 0.14) {
            b = Math.exp(-(age - 0.045) * 22) * 1.85;
        }
        const r1 = age - 0.155;
        if (r1 >= 0 && r1 < 0.12) b = Math.max(b, Math.exp(-r1 * 25) * 1.40);
        const r2 = age - 0.29;
        if (r2 >= 0 && r2 < 0.15) b = Math.max(b, Math.exp(-r2 * 20) * 1.00);
        const r3 = age - 0.45;
        if (r3 >= 0 && r3 < 0.14) b = Math.max(b, Math.exp(-r3 * 24) * 0.55);

        const distAtten = 1.0 - boltDistNorm * 0.45;
        const afterGlow = Math.exp(-Math.max(0, age - 0.045) * 4.2) * 0.48;
        return {
            bolt: b * distAtten,
            flash: Math.min(1.25, (b * 0.55 + afterGlow) * distAtten)
        };
    }

    function spawnStormLightning(front, currentTime, cam, py) {
        const off = (Math.random() - 0.5) * (front ? 0.55 : 2.1);
        boltAzimuth = cam.lookYaw + off;
        boltSeed = Math.random() * 999 + 1;
        boltStartTime = currentTime;

        const isNear = front || Math.random() < 0.45;
        const distM = isNear ? (35 + Math.random() * 55) : (145 + Math.random() * 195);
        boltDistNorm = Math.max(0, Math.min(1, (distM - 35) / 305));

        const under = (py + 1.55) < WATER_Y || cam.y < WATER_Y;
        stormAudio?.playThunderPhysics(distM, Math.sin(off) * 0.85, under);

        if (thunderBtn) {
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
            nextStrikeAt = currentTime + 3.6 + Math.random() * 5.0;
        }
        if (!thunderStormEnabled) firstStormBolt = true;

        const boltAge = currentTime - boltStartTime;
        const lEnv = evalLightningEnvelope(boltAge);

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
            return "Rowing Boat | Speed: " + (Math.abs(boatInfo.speed) * 1.4).toFixed(1) + " m/s";
        }
        if (rainEnabled || thunderStormEnabled) {
            const label = rainEnabled && thunderStormEnabled ? "Thunderstorm" : rainEnabled ? "Rain" : "Thunder";
            return label + " | Water: " + Math.round(unifiedFill * 100) + "%";
        }
        if (unifiedFill > 0.02) {
            return "Draining: " + Math.round(unifiedFill * 100) + "%";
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
