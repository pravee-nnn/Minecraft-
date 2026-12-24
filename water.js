// water.js — Wave fields, ripples, caustics, furrow puddles, Beer-Lambert absorption, reflections & underwater god rays

export const WATER_WGSL_CODE = /* wgsl */ `
fn baseWaveH(p: vec2<f32>) -> f32 {
    let t = u.time;
    let w1 = noise2(p * 0.36 + vec2<f32>(t * 0.18, -t * 0.14));
    let w2 = noise2(p * 0.36 + vec2<f32>(5.2 - t * 0.15, t * 0.17));
    let w = (vec2<f32>(w1, w2) - 0.5) * 0.8;
    let p1 = rot2(p + w, 0.38) * vec2<f32>(0.85, 1.35) + vec2<f32>(t * 0.36, t * 0.21);
    let p2 = rot2(p - w * 0.65, -0.78) * vec2<f32>(2.1, 2.9) + vec2<f32>(-t * 0.48, t * 0.32);
    return (noise2(p1) - 0.5) * 0.055 + (noise2(p2) - 0.5) * 0.022;
}

fn sampleFurrowMicroRipple(p: vec2<f32>, dist: f32) -> vec2<f32> {
    let rA = u.weather.x;
    let nM = smoothstep(14.0, 1.0, dist) * rA;
    if (nM < 0.01) { return vec2<f32>(0.0); }
    let q = p * 3.4;
    let cell = floor(q);
    let loc = fract(q);
    let rnd = hash21(cell + vec2<f32>(19.7, 43.1));
    let cyc = u.time * (1.25 + rnd * 0.85) + rnd * 6.283;
    let ph = fract(cyc);
    let id = floor(cyc);
    let dV = loc - vec2<f32>(
        0.24 + 0.52 * hash21(cell + vec2<f32>(id * 3.7, 7.1)),
        0.24 + 0.52 * hash21(cell + vec2<f32>(11.3, id * 5.9))
    );
    let d = length(dV);
    let del = d - ph * 0.38;
    return dV * (cos(del * 24.0) * (exp(-del * del * 85.0) * (1.0 - ph) * smoothstep(0.0, 0.06, ph) * nM * 0.042) / max(d, 0.01));
}

fn sampleWaterField(p: vec2<f32>, dist: f32) -> vec4<f32> {
    let t = u.time;
    var h = 0.0;
    var gx = 0.0;
    var gz = 0.0;
    var sp = 0.0;

    let rF = smoothstep(30.0, 4.0, dist);
    let rC = i32(u.camAngles.w);
    if (rC > 0 && rF > 0.01) {
        for (var i = 0; i < 24; i++) {
            if (i >= rC) { break; }
            let r = u.ripples[i];
            let rS = r.w;
            if (abs(rS) < 0.001) { continue; }
            let age = t - r.z;
            if (age <= 0.0 || age > 4.5) { continue; }
            let df = p - r.xy;
            let d2 = dot(df, df);
            if (d2 > 24.0) { continue; }
            let d = sqrt(d2);
            let uW = rS < 0.0;
            let amp = abs(rS);
            let ws = select(1.75, 1.35, uW);
            let del = d - age * ws;
            let eW = select(3.6 / (1.0 + age * 0.35), 1.7 / (1.0 + age * 0.25), uW);
            let env = exp(-del * del * eW) * smoothstep(0.0, 0.09, age) * exp(-age * 0.92) / (1.0 + d * 1.1);
            let f1 = select(17.5, 11.0, uW);
            let f2 = select(29.0, 18.0, uW);
            let p1 = del * f1 - age * 2.4;
            let p2 = del * f2 - age * 3.8;
            let sc = amp * 0.036 * rF;
            let osc = sin(p1) * 0.74 + sin(p2) * 0.26;
            let dO = cos(p1) * f1 * 0.74 + cos(p2) * f2 * 0.26;
            h = h + osc * env * sc;
            let dR = (dO - 2.0 * del * eW * osc) * env * sc / max(d, 0.002);
            gx = gx + df.x * dR;
            gz = gz + df.y * dR;
        }
    }

    let rA = u.weather.x;
    let rN = smoothstep(18.0, 2.0, dist) * rA;
    if (rN > 0.01) {
        for (var l = 0; l < 2; l++) {
            let fl = f32(l);
            let sc = select(1.65, 2.45, l == 1);
            let q = p * sc + vec2<f32>(fl * 5.7, fl * 9.3);
            let cell = floor(q);
            let loc = fract(q);
            let rnd1 = hash21(cell + vec2<f32>(fl * 31.1, 7.3));
            let rnd2 = hash21(cell + vec2<f32>(19.7, fl * 47.2));
            let cyc = t * (1.1 + rnd1 * 0.7) + rnd2 * 6.283;
            let ph = fract(cyc);
            let id = floor(cyc);
            let dV = loc - vec2<f32>(
                0.2 + 0.6 * hash21(cell + vec2<f32>(id * 3.1, fl * 11.7)),
                0.2 + 0.6 * hash21(cell + vec2<f32>(fl * 17.3, id * 5.7))
            );
            let d = length(dV);
            let del = d - ph * 0.42;
            let env = exp(-del * del * 130.0) * (1.0 - ph) * smoothstep(0.0, 0.04, ph) * select(0.0075, 0.0052, l == 1) * rN;
            h = h + sin(del * 42.0) * env;
            let dR = cos(del * 42.0) * 42.0 * env * sc / max(d, 0.004);
            gx = gx + dV.x * dR;
            gz = gz + dV.y * dR;
            if (ph < 0.08 && d < 0.032) {
                sp = sp + (1.0 - ph / 0.08) * (1.0 - d / 0.032) * rN * 0.65;
            }
        }
    }

    let nF = smoothstep(26.0, 3.0, dist);
    if (u.waves > 0.5 && nF > 0.01) {
        let e = mix(0.032, 0.14, smoothstep(4.0, 24.0, dist));
        let hC = baseWaveH(p);
        h = h + hC * nF;
        gx = gx + ((baseWaveH(p + vec2<f32>(e, 0.0)) - hC) / e) * nF;
        gz = gz + ((baseWaveH(p + vec2<f32>(0.0, e)) - hC) / e) * nF;
    }

    return vec4<f32>(h, gx, gz, sp);
}

fn computeCaustics(pos: vec3<f32>, dist: f32) -> vec3<f32> {
    let m = smoothstep(20.0, 4.0, dist) * (1.0 - u.boltData.z * 0.8);
    if (m < 0.01) { return vec3<f32>(0.0); }
    let dep = max(0.0, WATER_Y - pos.y);
    let sD = normalize(SUN_DIR);
    let pXZ = pos.xz + sD.xz * (dep / max(sD.y, 0.25));
    let c1 = abs(noise2(pXZ * 2.1 + vec2<f32>(u.time * 0.36, -u.time * 0.28)) - 0.5);
    let c2 = abs(noise2(pXZ * 2.8 - vec2<f32>(u.time * 0.28, u.time * 0.4)) - 0.5);
    return vec3<f32>(0.36, 0.86, 0.94)
         * pow(clamp(1.0 - (c1 + c2) * 3.2, 0.0, 1.0), 3.0)
         * 0.48 * exp(-dep * 0.26) * smoothstep(0.02, 0.22, dep) * m;
}

fn applyBeerLambert(col: vec3<f32>, travel: f32) -> vec3<f32> {
    let st = u.boltData.z;
    let ab = exp(-vec3<f32>(0.28, 0.08, 0.044) * travel);
    return col * ab + mix(
        mix(vec3<f32>(0.045, 0.48, 0.56), vec3<f32>(0.02, 0.16, 0.2), st * 0.7),
        mix(vec3<f32>(0.008, 0.095, 0.185), vec3<f32>(0.004, 0.04, 0.078), st * 0.7),
        smoothstep(2.0, 15.0, travel)
    ) * (1.0 - ab);
}

fn applyFurrowWater(hit: HitInfo, rd: vec3<f32>, bedCol: vec3<f32>) -> vec3<f32> {
    let sunDir = normalize(SUN_DIR);
    let storm = u.boltData.z;
    let flash = u.weather.z;
    let pPos = u.camPos.xyz + rd * hit.puddleT;
    let wTr = max(0.002, hit.dist - hit.puddleT);
    let vDep = max(0.001, pPos.y - hit.hitPos.y);
    let hasF = dot(hit.flowDir, hit.flowDir) > 0.01;

    var rG = sampleFurrowMicroRipple(pPos.xz - hit.flowDir * (u.time * 0.55), hit.puddleT);
    if (hasF) {
        rG = rG + hit.flowDir * (cos(dot(pPos.xz, hit.flowDir) * 14.0 - u.time * 5.0) * 0.022);
    }
    let n = normalize(vec3<f32>(-rG.x, 1.0, -rG.y));
    let ab = exp(-vec3<f32>(1.65, 0.95, 0.75) * wTr);
    let refBed = bedCol * ab + mix(vec3<f32>(0.025, 0.14, 0.16), vec3<f32>(0.012, 0.052, 0.068), storm) * (1.0 - ab);

    var rDir = reflect(rd, n);
    if (rDir.y < 0.015) { rDir = normalize(vec3<f32>(rDir.x, 0.015, rDir.z)); }
    let rHit = traceVoxelsFast(pPos + vec3<f32>(0.0, 0.012, 0.0), rDir, 22);
    var rCol = evalReflectSky(rDir);
    if (rHit.hit) { rCol = shadeSolidFast(rHit, rDir, true); }

    let fr = clamp(0.025 + 0.95 * pow(1.0 - clamp(dot(-rd, n), 0.0, 1.0), 4.5), 0.0, 0.94);
    var col = mix(refBed, rCol, fr)
            + vec3<f32>(1.0, 0.97, 0.9) * pow(max(dot(n, normalize(sunDir - rd)), 0.0), 320.0) * 2.2 * (1.0 - storm * 0.85);

    if (flash > 0.002) {
        let az = u.boltData.x;
        col = col + vec3<f32>(0.88, 0.9, 1.15)
                  * pow(max(dot(n, normalize(normalize(vec3<f32>(-sin(az), 0.55, -cos(az))) - rd)), 0.0), 180.0)
                  * flash * 2.4;
    }

    return mix(
        evalFogColor(rd),
        mix(bedCol, col, smoothstep(0.001, 0.01, vDep)),
        clamp(1.0 - exp(-hit.puddleT * hit.puddleT * mix(0.000036, 0.00012, storm)), 0.0, 0.78)
    );
}

fn renderWaterAbove(wPosIn: vec3<f32>, rd: vec3<f32>, wDist: f32) -> vec3<f32> {
    let sunDir = normalize(SUN_DIR);
    let storm = u.boltData.z;
    let flash = u.weather.z;
    let inF = getBlock(vec3<i32>(i32(floor(wPosIn.x)), 7, i32(floor(wPosIn.z)))) == 2u;
    let w0 = sampleWaterField(wPosIn.xz, wDist);
    let wPos = wPosIn + rd * (w0.x / min(rd.y, -0.18)) * select(smoothstep(16.0, 2.0, wDist), 0.0, inF);
    let nStr = mix(0.96, 0.24, smoothstep(6.0, 28.0, wDist));

    var n = normalize(vec3<f32>(-w0.y * nStr, 1.0, -w0.z * nStr));
    if (inF) {
        let rG = sampleFurrowMicroRipple(wPos.xz, wDist);
        n = normalize(vec3<f32>(-rG.x, 1.0, -rG.y));
    }

    var rDir = reflect(rd, n);
    if (rDir.y < 0.008) { rDir = normalize(vec3<f32>(rDir.x, 0.008, rDir.z)); }
    let rOrig = wPos + vec3<f32>(0.0, 0.012, 0.0);
    let rHit = traceVoxelsFast(rOrig, rDir, select(28, 44, u.camAngles.z > 0.5));
    var rCol = evalReflectSky(rDir);
    if (rHit.hit) { rCol = shadeSolidFast(rHit, rDir, true); }

    let rN = normalize(mix(vec3<f32>(0.0, 1.0, 0.0), n, smoothstep(26.0, 4.0, wDist)));
    let rRef = refract(rd, rN, 1.0 / 1.333);
    let bed = traceVoxelsFast(wPos + rRef * 0.008, rRef, 20);
    var uCol = mix(vec3<f32>(0.008, 0.095, 0.185), vec3<f32>(0.004, 0.04, 0.078), storm * 0.7);
    if (bed.hit) { uCol = applyBeerLambert(shadeSolidFast(bed, rRef, false), bed.dist); }

    if (!inF && storm < 0.9) {
        uCol = uCol + vec3<f32>(0.04, 0.52, 0.5) * pow(max(dot(rd, sunDir), 0.0), 3.0)
                    * smoothstep(-0.01, 0.04, w0.x) * 0.42 * smoothstep(24.0, 3.0, wDist) * (1.0 - storm);
    }

    var col = mix(uCol, rCol, clamp(0.02 + 0.98 * pow(1.0 - clamp(dot(-rd, n), 0.0, 1.0), 5.0), 0.0, select(0.94, 0.88, inF)));
    if (!inF && w0.w > 0.01) {
        col = col + mix(vec3<f32>(0.48, 0.56, 0.64), vec3<f32>(0.96, 0.98, 1.0), flash) * w0.w * 0.36;
    }

    if (storm < 0.9) {
        let ndh = max(dot(n, normalize(sunDir - rd)), 0.0);
        let a2 = pow(0.032, 4.0);
        col = col + vec3<f32>(1.0, 0.97, 0.88)
                  * min((a2 / max(3.14159 * pow(ndh * ndh * (a2 - 1.0) + 1.0, 2.0), 0.0001)) * 0.014, 2.4)
                  * traceShadow(wPos + vec3<f32>(0.0, 0.025, 0.0), sunDir, true) * (1.0 - storm);
    }

    return mix(col, evalFogColor(rd), clamp(1.0 - exp(-wDist * wDist * mix(0.000036, 0.00012, storm)), 0.0, 0.78));
}

fn renderWaterUnderside(ro: vec3<f32>, rd: vec3<f32>, wPos: vec3<f32>, wDist: f32) -> vec3<f32> {
    let sunDir = normalize(SUN_DIR);
    let storm = u.boltData.z;
    let w0 = sampleWaterField(wPos.xz, wDist);
    let nStr = mix(0.96, 0.24, smoothstep(6.0, 28.0, wDist));
    let nUp = normalize(vec3<f32>(-w0.y * nStr, 1.0, -w0.z * nStr));
    let nDn = -nUp;

    var hasS = false;
    var sCol = vec3<f32>(0.0);
    var fr = 1.0;

    if (dot(rd, nDn) < -0.001) {
        let aG = refract(rd, nDn, 1.333);
        if (dot(aG, aG) > 0.0001) {
            hasS = true;
            let sD = normalize(vec3<f32>(aG.x, max(aG.y, 0.005), aG.z));
            let aH = traceVoxelsFast(wPos + vec3<f32>(0.0, 0.03, 0.0), sD, 34);
            sCol = select(evalReflectSky(sD), shadeSolidFast(aH, sD, true), aH.hit);
            let sv = 1.0 - storm * 0.9;
            let sd = max(dot(sD, sunDir), 0.0);
            sCol = sCol + vec3<f32>(1.0, 0.96, 0.86) * (pow(sd, 12.0) * 1.4 + pow(sd, 90.0) * 3.4) * sv;
            fr = clamp(0.02 + 0.98 * pow(1.0 - clamp(dot(sD, nUp), 0.0, 1.0), 5.0), 0.0, 1.0);
        }
    }

    var tD = reflect(rd, nDn);
    if (tD.y > -0.02) { tD = normalize(vec3<f32>(tD.x, -0.02, tD.z)); }
    let tH = traceVoxelsFast(wPos + tD * 0.03, tD, 22);
    var tCol = vec3<f32>(0.025, 0.25, 0.34) * mix(1.0, 0.45, storm);
    if (tH.hit) {
        tCol = applyBeerLambert(shadeSolidFast(tH, tD, false), wDist + tH.dist * 0.72);
    }
    tCol = tCol + vec3<f32>(0.12, 0.42, 0.5)
                * pow(max(dot(nDn, normalize(-rd + vec3<f32>(0.0, -0.6, 0.0))), 0.0), 9.0)
                * 0.48 * mix(1.0, 0.5 + u.weather.z, storm);

    return select(tCol, mix(applyBeerLambert(sCol, wDist * 0.55), tCol, fr), hasS);
}

fn underwaterGodRays(ro: vec3<f32>, rd: vec3<f32>, maxDist: f32) -> vec3<f32> {
    let sv = 1.0 - u.boltData.z * 0.82;
    let sD = normalize(SUN_DIR);
    let wSD = normalize(vec3<f32>(sD.x / 1.333, sqrt(max(0.15, 1.0 - (1.0 - sD.y * sD.y) / 1.777)), sD.z / 1.333));
    let sA = max(dot(rd, wSD), 0.0);
    let ph = 0.26 + pow(sA, 3.0) * 1.3 + pow(sA, 18.0) * 1.75;
    let sL = min(maxDist, 15.0) / 6.0;

    var acc = 0.0;
    for (var i = 0; i < 6; i++) {
        let t = (f32(i) + 0.5) * sL;
        let p = ro + rd * t;
        if (p.y >= WATER_Y) { break; }
        let dep = WATER_Y - p.y;
        acc = acc + pow(
            smoothstep(0.28, 0.86, noise2((p.xz + wSD.xz * (dep / max(wSD.y, 0.2))) * 0.85 + vec2<f32>(u.time * 0.3, -u.time * 0.22))),
            2.0
        ) * exp(-dep * 0.18) * exp(-t * 0.06);
    }

    return mix(vec3<f32>(0.08, 0.52, 0.62), vec3<f32>(0.78, 0.96, 0.9), pow(sA, 4.0)) * (acc / 6.0) * ph * sv * 0.82
         + vec3<f32>(0.1, 0.46, 0.56) * smoothstep(-0.15, 0.85, rd.y) * exp(-max(0.0, WATER_Y - ro.y) * 0.2) * (0.18 * sv + u.weather.z * 0.32);
}
`;

export function createWaterSystem({ MAX_RIPPLES = 24, WATER_Y = 7.940 }) {
    const ripples = Array.from({ length: MAX_RIPPLES }, () => ({ x: 0, z: 0, t: -100, s: 0 }));
    let rippleCursor = 0;
    let latestTime = 0;

    function setTime(t) {
        latestTime = t;
    }

    function spawnRipple(x, z, s, time = latestTime) {
        ripples[rippleCursor] = { x, z, t: time, s };
        rippleCursor = (rippleCursor + 1) % MAX_RIPPLES;
    }

    function packActiveRipples(uniforms, baseOffset, currentTime, cam) {
        const cFX = -Math.sin(cam.lookYaw);
        const cFZ = -Math.cos(cam.lookYaw);
        let activeCount = 0;

        for (let i = 0; i < MAX_RIPPLES; i++) {
            const r = ripples[i];
            if (Math.abs(r.s) > 0.001 && currentTime - r.t >= 0 && currentTime - r.t <= 4.5) {
                const dx = r.x - cam.x;
                const dz = r.z - cam.z;
                if (dx * dx + dz * dz < 900 && (dx * cFX + dz * cFZ) > -5.5) {
                    const o = baseOffset + activeCount * 4;
                    uniforms[o] = r.x;
                    uniforms[o + 1] = r.z;
                    uniforms[o + 2] = r.t;
                    uniforms[o + 3] = r.s;
                    activeCount++;
                }
            }
        }
        return activeCount;
    }

    function triggerTapWater(cx, cy, rect, cam, py, stormAudio) {
        if (!rect || rect.width <= 0 || rect.height <= 0) return;
        const uX = ((cx - rect.left) * 2 - rect.width) / rect.height;
        const uY = (rect.height - (cy - rect.top) * 2) / rect.height;
        const sy = Math.sin(cam.lookYaw), cyy = Math.cos(cam.lookYaw);
        const sp = Math.sin(cam.lookPitch), cp = Math.cos(cam.lookPitch);
        const fX = -sy * cp, fY = -sp, fZ = -cyy * cp;
        const rX = cyy, rZ = -sy;
        const uX3 = -sy * sp, uY3 = cp, uZ3 = -cyy * sp;
        const rdY = fY * 1.15 + uY3 * uY;
        if (Math.abs(rdY) < 0.001) return;

        const t = (WATER_Y - cam.y) / rdY;
        if (t <= 0 || t > 40) return;

        const under = (py + 1.6) < WATER_Y || cam.y < WATER_Y;
        spawnRipple(
            cam.x + (fX * 1.15 + rX * uX + uX3 * uY) * t,
            cam.z + (fZ * 1.15 + rZ * uX + uZ3 * uY) * t,
            under ? -1.15 : 1.25
        );
        stormAudio?.playHandSplash(under);
    }

    return {
        setTime,
        spawnRipple,
        packActiveRipples,
        triggerTapWater
    };
}
