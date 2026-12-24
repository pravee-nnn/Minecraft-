// environment.js — Sky dome, volumetric 3D clouds, lightning bolts, falling rain streaks & storm state

export const ENVIRONMENT_WGSL_CODE = /* wgsl */ `
fn evalFogColor(rd: vec3<f32>) -> vec3<f32> {
    let sunDir = normalize(SUN_DIR);
    let elev = clamp(max(rd.y, 0.0), 0.0, 1.0);
    let storm = u.boltData.z;
    let flash = u.weather.z;
    var c = mix(
        mix(vec3<f32>(0.78, 0.88, 0.97), vec3<f32>(0.24, 0.29, 0.36), storm),
        mix(vec3<f32>(0.26, 0.55, 0.90), vec3<f32>(0.11, 0.15, 0.22), storm),
        pow(elev, 0.42)
    );
    c = mix(c, mix(vec3<f32>(0.07, 0.24, 0.66), vec3<f32>(0.04, 0.06, 0.10), storm), pow(elev, 1.15));
    let sv = 1.0 - storm * 0.9;
    if (sv > 0.03) {
        let sd = max(dot(rd, sunDir), 0.0);
        c = c + vec3<f32>(0.36, 0.24, 0.13) * pow(sd, 4.0) * (1.0 - elev * 0.45) * sv
              + vec3<f32>(0.95, 0.88, 0.78) * pow(sd, 42.0) * 0.55 * sv;
    }
    return c + vec3<f32>(0.22, 0.25, 0.36) * flash * 0.85;
}

fn evalReflectSky(rd: vec3<f32>) -> vec3<f32> {
    var c = evalFogColor(rd);
    if (rd.y > 0.02) {
        let storm = u.boltData.z;
        let flash = u.weather.z;
        let cp = rd.xz / (rd.y + 0.09) * 0.55 + vec2<f32>(u.time * 0.008, u.time * 0.003);
        let n1 = noise2(cp);
        let n2 = noise2(cp * 2.15 + vec2<f32>(4.7, -2.3));
        let d = smoothstep(mix(0.58, 0.36, storm), mix(0.86, 0.64, storm), n1 * 0.65 + n2 * 0.35)
              * smoothstep(0.02, 0.18, rd.y);
        let cl = mix(
            mix(vec3<f32>(0.68, 0.78, 0.90), vec3<f32>(1.18, 1.15, 1.10), smoothstep(0.35, 0.82, n2)),
            mix(vec3<f32>(0.12, 0.15, 0.21), vec3<f32>(0.42, 0.47, 0.56), smoothstep(0.3, 0.85, n2))
                + vec3<f32>(0.45, 0.46, 0.68) * flash,
            storm
        );
        c = mix(c, cl, d * 0.88);
    }
    return c;
}

fn jag1D(y: f32, seed: f32) -> f32 {
    let i = floor(y);
    return mix(hash11(i + seed), hash11(i + 1.0 + seed), fract(y)) * 2.0 - 1.0;
}

fn mainBoltX(y: f32, seed: f32) -> f32 {
    return jag1D(y * 3.2, seed * 13.7) * 0.16
         + jag1D(y * 8.2, seed * 29.3 + 4.1) * 0.064
         + jag1D(y * 20.5, seed * 51.1 + 9.7) * 0.024
         + jag1D(y * 48.0, seed * 83.9 + 2.3) * 0.0085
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
    let bRight = vec3<f32>(cos(az), 0.0, -sin(az));
    let pF = dot(rd, bFwd);
    if (pF < 0.18 || rd.y < -0.02) { return vec4<f32>(0.0); }

    let bx = dot(rd, bRight) / pF;
    let by = rd.y / pF;
    if (abs(bx) > 1.7 || by > 1.45) { return vec4<f32>(0.0); }

    let yTop = 0.88;
    let yBot = max(-0.02, yTop - age * 26.0);
    let nc = exp(-length(vec2<f32>((bx - mainBoltX(0.56, seed)) * 0.85, (by - 0.5) * 1.15)) * 2.1);

    var e = 0.0;
    if (bb >= 0.004 && by >= yBot && by <= yTop) {
        let d = abs(bx - mainBoltX(by, seed));
        e = e + (exp(-d * 380.0) * 11.5 + exp(-d * 62.0) * 1.85 + exp(-d * 15.0) * 0.36)
              * smoothstep(yTop, yTop - 0.16, by);
    }
    if (bb >= 0.004) {
        for (var b = 0; b < 5; b++) {
            let fb = f32(b);
            let yS = 0.72 - fb * 0.125 + (hash11(seed * 5.1 + fb * 7.3) - 0.5) * 0.05;
            let sgn = select(-1.0, 1.0, hash11(seed * 9.7 + fb * 13.1) > 0.48);
            let bL = 0.18 + hash11(seed * 3.3 + fb * 17.9) * 0.22;
            if (by < yS && by > max(yBot, yS - bL)) {
                let dy = yS - by;
                let fr = dy / bL;
                let k = (jag1D(dy * 18.0, seed * 23.0 + fb * 37.0) * 0.04
                      + jag1D(dy * 46.0, seed * 61.0 + fb * 19.0) * 0.015) * smoothstep(0.0, 0.025, dy);
                let d = abs(bx - (mainBoltX(yS, seed) + sgn * dy * (0.5 + fb * 0.12) + k));
                let tp = (1.0 - fr) * (1.0 - fr);
                e = e + (exp(-d * (460.0 + fr * 260.0)) * 4.5 + exp(-d * 78.0) * 0.65) * tp;
            }
        }
    }
    return vec4<f32>(
        mix(vec3<f32>(0.68, 0.66, 1.0), vec3<f32>(1.0, 0.99, 1.0), clamp(e * 0.22, 0.0, 1.0)) * e * bb,
        nc
    );
}

fn billowOctave(p: vec2<f32>) -> f32 {
    return 1.0 - abs(noise2(p) * 2.0 - 1.0);
}

fn cloudDensity3D(p: vec3<f32>, storm: f32) -> f32 {
    let h = p.y;
    if (h <= 0.0 || h >= 1.0) { return 0.0; }
    let hs = smoothstep(0.0, 0.14, h) * smoothstep(1.0, 0.24, h);
    let dr = vec2<f32>(u.time * 0.008, u.time * 0.003);
    let q0 = p.xz * 0.42 + dr;
    let bm = noise2(q0) * 0.68 + noise2(q0 * 2.05 + vec2<f32>(4.2, -3.1)) * 0.32;
    let q1 = p.xz * 1.15 + dr * 1.3 + vec2<f32>(h * 0.32, -h * 0.24);
    let q2 = rot2(q1 * 2.25, 0.55) + vec2<f32>(7.1, 2.9);
    let q3 = rot2(q2 * 2.15, -0.48) + vec2<f32>(1.7, 9.3);
    let det = billowOctave(q1) * 0.52 + billowOctave(q2) * 0.31 + billowOctave(q3) * 0.17;
    return smoothstep(
        mix(0.62, 0.41, storm),
        mix(0.88, 0.67, storm),
        bm * 0.68 + det * 0.46 - 0.18 * h + hs * 0.16
    ) * mix(1.15, 1.85, storm);
}

fn hgPhase(ct: f32, g: f32) -> f32 {
    let g2 = g * g;
    return (1.0 - g2) / (4.0 * 3.14159 * pow(max(1.0 + g2 - 2.0 * g * ct, 0.001), 1.5));
}

fn renderSkyVolumetric(rd: vec3<f32>) -> vec3<f32> {
    let sunDir = normalize(SUN_DIR);
    let elev = clamp(rd.y, 0.0, 1.0);
    let storm = u.boltData.z;
    let flash = u.weather.z;

    var sky = mix(
        mix(
            mix(vec3<f32>(0.76, 0.87, 0.98), vec3<f32>(0.24, 0.29, 0.36), storm),
            mix(vec3<f32>(0.24, 0.54, 0.9), vec3<f32>(0.1, 0.14, 0.21), storm),
            pow(elev, 0.42)
        ),
        mix(vec3<f32>(0.07, 0.24, 0.66), vec3<f32>(0.04, 0.06, 0.1), storm),
        pow(elev, 1.15)
    );

    let sv = 1.0 - storm * 0.92;
    let sd = max(dot(rd, sunDir), 0.0);
    if (sv > 0.03) {
        sky = sky + vec3<f32>(0.42, 0.29, 0.16) * pow(sd, 4.0) * (1.0 - elev * 0.45) * sv
                  + vec3<f32>(1.0, 0.94, 0.84) * pow(sd, 46.0) * 0.72 * sv
                  + vec3<f32>(1.0, 0.99, 0.95) * smoothstep(0.9958, 0.998, sd) * 6.0 * sv;
    }

    let be = evalBoltCore(rd);
    let bRGB = be.rgb;
    let bCh = be.a;

    if (rd.y > 0.015) {
        let invY = 1.0 / (rd.y + 0.06);
        let tS = 0.85 * invY;
        let tE = 2.05 * invY;
        let steps = select(7, select(9, 11, u.camAngles.z > 1.5), u.camAngles.z > 0.5);
        let dt = (tE - tS) / f32(steps);
        let sp = mix(hgPhase(sd, 0.62), hgPhase(sd, -0.22), 0.35) * 4.5 + 0.55;
        let sl = mix(vec3<f32>(1.35, 1.24, 1.1), vec3<f32>(0.34, 0.39, 0.48), storm);
        let at = mix(vec3<f32>(0.52, 0.68, 0.92), vec3<f32>(0.24, 0.29, 0.37), storm);
        let ab = mix(vec3<f32>(0.34, 0.42, 0.56), vec3<f32>(0.06, 0.08, 0.11), storm);

        var tr = 1.0;
        var acc = vec3<f32>(0.0);
        var ins = false;

        for (var i = 0; i < 11; i++) {
            if (i >= steps || tr < 0.04) { break; }
            if (!ins && f32(i) >= f32(steps) * 0.55) {
                acc = acc + bRGB * tr;
                ins = true;
            }
            let fr = (f32(i) + 0.5) / f32(steps);
            let pXZ = rd.xz * (tS + dt * (f32(i) + 0.5));
            let p = vec3<f32>(pXZ.x, fr, pXZ.y);
            let dens = cloudDensity3D(p, storm);
            if (dens > 0.004) {
                let dS = cloudDensity3D(p + vec3<f32>(sunDir.x * 0.22, 0.22, sunDir.z * 0.22), storm);
                let beer = exp(-(dS * 1.85 + dens * 0.35) * 1.55);
                let powd = 1.0 - exp(-dens * 2.8);
                var sL = sl * beer * (0.45 + 0.85 * powd) * sp * (1.0 - storm * 0.5)
                       + mix(ab, at, smoothstep(0.05, 0.88, fr)) * (0.55 + 0.45 * beer);
                if (flash > 0.002 && bCh > 0.01) {
                    sL = sL + mix(vec3<f32>(0.72, 0.7, 1.0), vec3<f32>(1.0, 0.97, 1.0), bCh)
                           * bCh * flash * (0.35 + 1.45 * exp(-dens * 1.1))
                           * (0.45 + 0.55 * exp(-pow((fr - 0.52) * 2.6, 2.0))) * 2.45;
                }
                let sa = 1.0 - exp(-dens * (1.8 / f32(steps)) * 2.6);
                acc = acc + tr * sL * sa;
                tr = tr * (1.0 - sa);
            }
        }
        if (!ins) { acc = acc + bRGB * tr; }
        return mix(sky, acc + sky * tr, smoothstep(0.015, 0.16, rd.y))
             + vec3<f32>(0.12, 0.13, 0.2) * flash * (0.3 + 0.5 * elev);
    }
    return sky + bRGB;
}

fn renderFallingRain(ro: vec3<f32>, rd: vec3<f32>, maxDist: f32) -> f32 {
    let rA = u.weather.x;
    if (rA < 0.01) { return 0.0; }
    let hL = length(rd.xz);
    if (hL < 0.08) { return 0.0; }
    let ang = atan2(rd.x, rd.z);
    let mL = select(2, select(3, 4, u.camAngles.z > 1.5), u.camAngles.z > 0.5);
    var a = 0.0;
    for (var i = 0; i < 4; i++) {
        if (i >= mL) { break; }
        let R = select(select(2.3, 4.9, i == 1), select(8.6, 13.8, i == 3), i >= 2);
        let w = select(select(0.4, 0.32, i == 1), select(0.22, 0.14, i == 3), i >= 2);
        let t = R / hL;
        if (t >= maxDist) { continue; }
        let p = ro + rd * t;
        if (p.y < WATER_Y || p.y <= f32(getTopY(i32(floor(p.x)), i32(floor(p.z)))) + 1.0) { continue; }
        let uC = (ang / 6.2831853 + 0.5) * floor(R * 72.0);
        let cId = floor(uC);
        let cS = hash21(vec2<f32>(cId, f32(i) * 19.3));
        let vC = (p.y + u.time * (16.5 + cS * 4.5)) * 0.72 + cS * 37.0;
        let rF = fract(vC);
        let cH = hash21(vec2<f32>(cId * 1.7 + f32(i) * 13.0, floor(vC) * 2.3));
        if (cH < 1.0 - 0.3 * rA) { continue; }
        let dx = abs(fract(uC) - (0.2 + 0.6 * fract(cH * 17.3)));
        let wd = mix(0.03, 0.052, f32(i) * 0.33);
        if (dx > wd) { continue; }
        a = a + smoothstep(wd, 0.0, dx) * smoothstep(0.0, 0.05, rF) * smoothstep(0.35, 0.04, rF) * w;
    }
    return clamp(a * rA, 0.0, 0.72);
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
    let nextStrikeAt = -1;
    let firstStormBolt = true;

    function evalLightningEnvelope(age) {
        if (age < 0 || age > 0.72) return { bolt: 0, flash: 0 };
        let b = age < 0.09 ? Math.exp(-age * 21) * 1.4 : 0;
        const d1 = age - 0.1;
        if (d1 >= 0 && d1 < 0.1) b = Math.max(b, Math.exp(-d1 * 27) * 1.08);
        const d2 = age - 0.21;
        if (d2 >= 0 && d2 < 0.16) b = Math.max(b, Math.exp(-d2 * 19) * 0.75);
        return { bolt: b, flash: Math.min(1.45, b * 0.92 + Math.exp(-age * 5) * 0.48) };
    }

    function spawnStormLightning(front, currentTime, cam, py) {
        const off = (Math.random() - 0.5) * (front ? 0.52 : 2.1);
        boltAzimuth = cam.lookYaw + off;
        boltSeed = Math.random() * 999 + 1;
        boltStartTime = currentTime;
        stormAudio?.playThunderPhysics(55 + Math.random() * 270, Math.sin(off) * 0.85, (py + 1.55) < WATER_Y || cam.y < WATER_Y);
        if (thunderBtn) {
            thunderBtn.classList.add("strike");
            setTimeout(() => thunderBtn.classList.remove("strike"), 260);
        }
    }

    function toggleRain() {
        rainEnabled = !rainEnabled;
        return rainEnabled;
    }

    function toggleThunder(currentTime) {
        thunderStormEnabled = !thunderStormEnabled;
        nextStrikeAt = thunderStormEnabled ? currentTime + 0.2 : -1;
        return thunderStormEnabled;
    }

    function update(dt, currentTime, cam, py) {
        rainAmount += ((rainEnabled ? 1 : 0) - rainAmount) * (1 - Math.exp(-2.4 * dt));
        if (rainEnabled) {
            surfaceWetness = Math.min(1, surfaceWetness + dt / 4);
            if (surfaceWetness > 0.35) unifiedFill = Math.min(1, unifiedFill + dt / 15);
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
            nextStrikeAt = currentTime + 4.2 + Math.random() * 5.3;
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
