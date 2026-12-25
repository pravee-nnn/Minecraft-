// @ts-nocheck
// water.js — Sun-only caustics, no foam, water-only drip ripples, cloud/sky reflections on farmland water, gradual drying & Steve refraction/reflection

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

// Raindrop ripple gradients & crowns strictly for water surfaces (never dry soil)
fn sampleFurrowRainField(p: vec2<f32>, dist: f32) -> vec3<f32> {
    let rA = u.weather.x;
    let nM = (1.0 - smoothstep(1.0, 16.0, dist)) * rA;
    if (nM < 0.01) { return vec3<f32>(0.0); }

    let t = u.time;
    var gx = 0.0;
    var gz = 0.0;
    var sp = 0.0;

    for (var l = 0; l < 2; l++) {
        let fl = f32(l);
        let sc = select(2.6, 3.85, l == 1);
        let q = p * sc + vec2<f32>(fl * 7.3, fl * 13.1);
        let cell = floor(q);
        let loc = fract(q);
        let rnd = hash21(cell + vec2<f32>(19.7 + fl * 29.3, 43.1 + fl * 11.7));
        let cyc = t * (1.35 + rnd * 0.90) + rnd * 6.2831853;
        let ph = fract(cyc);
        let id = floor(cyc);
        let dV = loc - vec2<f32>(
            0.22 + 0.56 * hash21(cell + vec2<f32>(id * 3.7, 7.1 + fl * 5.3)),
            0.22 + 0.56 * hash21(cell + vec2<f32>(11.3 + fl * 8.9, id * 5.9))
        );
        let d2 = dot(dV, dV);
        if (d2 > 0.25) { continue; }
        let d = sqrt(d2);
        let rad = ph * 0.44;
        let del = d - rad;
        let ringEnv = exp(-del * del * 115.0) * (1.0 - ph) * smoothstep(0.0, 0.04, ph) * nM;
        let amp = select(0.078, 0.054, l == 1);
        let dr = cos(del * 34.0) * ringEnv * amp * sc / max(d, 0.008);
        gx = gx + dV.x * dr;
        gz = gz + dV.y * dr;

        let impact = (1.0 - smoothstep(0.0, 0.11, ph)) * (1.0 - smoothstep(0.0, 0.048, d)) * 0.85;
        let ringGlint = max(0.0, sin(del * 34.0 + 1.1)) * ringEnv * 0.42;
        sp = sp + (impact * nM + ringGlint);
    }

    return vec3<f32>(gx, gz, clamp(sp, 0.0, 1.15));
}

fn boatHullSDF(lx: f32, lz: f32, hw: f32, hl: f32) -> f32 {
    let taper = 1.0 - 0.14 * smoothstep(hl * 0.42, hl, abs(lz));
    let q = vec2<f32>(abs(lx) - hw * taper + 0.12, abs(lz) - hl + 0.12);
    return length(max(q, vec2<f32>(0.0))) + min(max(q.x, q.y), 0.0) - 0.12;
}

fn isInsideBoatHull(posXZ: vec2<f32>) -> bool {
    let rel = posXZ - u.boatPos.xz;
    if (dot(rel, rel) > 2.25) { return false; }
    let l = rotY(vec3<f32>(rel.x, 0.0, rel.y), -u.boatPos.w);
    return boatHullSDF(l.x, l.z, 0.56, 0.74) < 0.0;
}

fn sampleWaterField(p: vec2<f32>, dist: f32) -> vec4<f32> {
    let t = u.time;
    var h = 0.0;
    var gx = 0.0;
    var gz = 0.0;
    var sp = 0.0;

    let rF = 1.0 - smoothstep(4.0, 30.0, dist);
    let rC = i32(u.camAngles.w);
    if (rC > 0 && rF > 0.01) {
        for (var i = 0; i < 24; i++) {
            if (i >= rC) { break; }
            let r = u.ripples[i];
            let rS = r.w;
            if (abs(rS) < 0.001) { continue; }
            let age = t - r.z;
            if (age <= 0.0 || age > 4.2) { continue; }
            let df = p - r.xy;
            let d2 = dot(df, df);
            if (d2 > 22.0) { continue; }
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
    let rN = (1.0 - smoothstep(2.0, 18.0, dist)) * rA;
    if (rN > 0.01) {
        for (var l = 0; l < 2; l++) {
            let fl = f32(l);
            let sc = select(1.65, 2.55, l == 1);
            let q = p * sc + vec2<f32>(fl * 5.7, fl * 9.3);
            let cell = floor(q);
            let loc = fract(q);
            let rnd1 = hash21(cell + vec2<f32>(fl * 31.1, 7.3));
            let rnd2 = hash21(cell + vec2<f32>(19.7, fl * 47.2));
            let cyc = t * (1.15 + rnd1 * 0.75) + rnd2 * 6.2831853;
            let ph = fract(cyc);
            let id = floor(cyc);
            let dV = loc - vec2<f32>(
                0.2 + 0.6 * hash21(cell + vec2<f32>(id * 3.1, fl * 11.7)),
                0.2 + 0.6 * hash21(cell + vec2<f32>(fl * 17.3, id * 5.7))
            );
            let d2 = dot(dV, dV);
            if (d2 > 0.24) { continue; }
            let d = sqrt(d2);
            let del = d - ph * 0.42;
            let env = exp(-del * del * 130.0) * (1.0 - ph) * smoothstep(0.0, 0.04, ph) * select(0.0085, 0.0058, l == 1) * rN;
            h = h + sin(del * 42.0) * env;
            let dR = cos(del * 42.0) * 42.0 * env * sc / max(d, 0.004);
            gx = gx + dV.x * dR;
            gz = gz + dV.y * dR;
            if (ph < 0.09 && d < 0.036) {
                sp = sp + (1.0 - ph / 0.09) * (1.0 - d / 0.036) * rN * 0.85;
            }
        }
    }

    let nF = 1.0 - smoothstep(3.0, 26.0, dist);
    if (u.waves > 0.5 && nF > 0.01) {
        let e = mix(0.032, 0.14, smoothstep(4.0, 24.0, dist));
        let hC = baseWaveH(p);
        h = h + hC * nF;
        gx = gx + ((baseWaveH(p + vec2<f32>(e, 0.0)) - hC) / e) * nF;
        gz = gz + ((baseWaveH(p + vec2<f32>(0.0, e)) - hC) / e) * nF;
    }

    return vec4<f32>(h, gx, gz, sp);
}

fn causticPattern(p: vec2<f32>, t: f32) -> f32 {
    let p1 = rot2(p, 0.42) * 2.15 + vec2<f32>(t * 0.34, -t * 0.26);
    let p2 = rot2(p, -0.68) * 2.75 + vec2<f32>(-t * 0.25, t * 0.37);
    let n1 = abs(noise2(p1) * 2.0 - 1.0);
    let n2 = abs(noise2(p2) * 2.0 - 1.0);
    return pow(clamp(1.0 - min(n1, n2) * 1.65 - (n1 + n2) * 0.38, 0.0, 1.0), 4.2);
}

fn computeCaustics(pos: vec3<f32>, dist: f32) -> vec3<f32> {
    let sD = normalize(SUN_DIR);
    let sunVis = (1.0 - smoothstep(0.06, 0.52, u.boltData.z))
               * (1.0 - smoothstep(0.04, 0.38, u.weather.x))
               * smoothstep(0.05, 0.28, sD.y);
    if (sunVis < 0.01) { return vec3<f32>(0.0); }

    let m = (1.0 - smoothstep(3.5, 22.0, dist)) * sunVis;
    if (m < 0.01) { return vec3<f32>(0.0); }

    let dep = max(0.0, WATER_Y - pos.y);
    let depFade = smoothstep(0.08, 0.32, dep) * exp(-dep * 0.34);
    if (depFade < 0.01) { return vec3<f32>(0.0); }

    let pXZ = pos.xz + sD.xz * (dep / max(sD.y, 0.25));
    let disp = 0.012 * smoothstep(0.15, 2.0, dep);
    let cR = causticPattern(pXZ + vec2<f32>(disp, 0.0), u.time);
    let cG = causticPattern(pXZ, u.time);
    let cB = causticPattern(pXZ - vec2<f32>(disp, disp * 0.6), u.time);
    return vec3<f32>(cR * 0.96, cG * 1.02, cB * 1.06) * 0.22 * depFade * m;
}

fn applyBeerLambert(col: vec3<f32>, travel: f32) -> vec3<f32> {
    let st = max(u.boltData.z, u.weather.x * 0.85);
    let ab = exp(-vec3<f32>(0.24, 0.072, 0.042) * travel);
    let deepFade = smoothstep(0.35, 6.5, travel);
    let scatter = mix(
        mix(vec3<f32>(0.032, 0.28, 0.34), vec3<f32>(0.022, 0.14, 0.18), st * 0.65),
        mix(vec3<f32>(0.008, 0.085, 0.165), vec3<f32>(0.008, 0.052, 0.095), st * 0.65),
        smoothstep(1.8, 12.0, travel)
    ) * deepFade;
    return col * ab + scatter * (1.0 - ab);
}

fn rayNearSteve(orig: vec3<f32>, dir: vec3<f32>) -> bool {
    let toC = (u.playerPos.xyz + vec3<f32>(0.0, 0.95, 0.0)) - orig;
    let t = dot(toC, dir);
    if (t < -1.2 || t > 24.0) { return false; }
    let closest = toC - dir * max(t, 0.0);
    return dot(closest, closest) < 2.65;
}

fn traceWaterReflection(rOrig: vec3<f32>, rDir: vec3<f32>, maxSteps: i32, camDist: f32) -> vec3<f32> {
    let rHit = traceVoxelsFast(rOrig, rDir, maxSteps);
    var rBestD = select(1e6, rHit.dist, rHit.hit);
    var rCol = evalReflectSky(rDir);
    if (rHit.hit) {
        rCol = shadeSolidFast(rHit, rDir, true);
    }

    if (u.camPos.w < 0.5 && camDist < 24.0 && rayNearSteve(rOrig, rDir)) {
        let rSteve = traceSteve(rOrig, rDir);
        if (rSteve.hit && rSteve.dist < rBestD) {
            var sRef = rSteve;
            sRef.dist = camDist + rSteve.dist;
            rCol = shadeSteve(sRef, rDir);
            let fogF = clamp(1.0 - exp(-sRef.dist * sRef.dist * mix(0.000036, 0.00010, u.boltData.z)), 0.0, 0.78);
            rCol = mix(rCol, evalFogColor(rDir), fogF);
        }
    }

    return rCol;
}

fn shadeSubmergedFarmland(fPos: vec3<f32>, rRef: vec3<f32>, camDist: f32) -> vec3<f32> {
    let sunDir = normalize(SUN_DIR);
    let storm = max(u.boltData.z, u.weather.x * 0.85);
    let dryWet = clamp(u.wetData.x, 0.0, 1.0);
    let sUV = fract(fPos.xz * FARM_UV_SCALE);
    var alb = srgbToLinear(sampleTexRGBA(sUV, 2, camDist, FARM_UV_SCALE).rgb);
    let nM = sampleTexRGBA(sUV, 31, camDist, FARM_UV_SCALE).rgb;
    let fp = sampleTexRGBA(sUV, 32, camDist, FARM_UV_SCALE);
    let cH = sampleFarmH(fPos.xz, camDist);

    let geoN = farmRidgeNormal(fPos.xz, camDist);
    let mF = (1.0 - smoothstep(1.5, 20.0, camDist)) * FARM_NORM;
    let n = normalize(geoN + vec3<f32>((nM.x * 2.0 - 1.0) * mF, 0.0, (nM.y * 2.0 - 1.0) * mF));
    let ao = clamp(pow(max(mix(0.42, 1.0, fp.r) * mix(0.42, 1.0, smoothstep(0.04, 0.82, cH)), 0.0001), FARM_AO), 0.14, 1.0) * entityContactAO(fPos);

    let wetSoil = pow(max(alb, vec3<f32>(0.001)), vec3<f32>(1.16)) * 0.42;
    alb = mix(alb * 0.72, wetSoil, clamp(0.45 + dryWet * 0.55, 0.0, 1.0));

    let ndl = max(dot(n, sunDir), 0.0);
    var shd = 1.0;
    if (ndl > 0.01 && storm < 0.88) {
        shd = traceShadow(fPos + vec3<f32>(0.0, 0.02, 0.0), sunDir, true);
        shd = min(shd, traceFarmSelfShadow(fPos, 8.0 - FARM_DISP, camDist, sunDir));
    }

    let skyAmb = mix(vec3<f32>(0.18, 0.25, 0.34), vec3<f32>(0.42, 0.56, 0.78), n.y * 0.5 + 0.5)
               * mix(0.62, 0.86, storm);

    var col = alb * (
        vec3<f32>(1.82, 1.60, 1.32) * ndl * shd * (1.0 - storm * 0.82) +
        skyAmb * ao +
        vec3<f32>(0.85, 0.88, 1.15) * u.weather.z * 1.15 * ao
    );
    col = col + computeCaustics(fPos, camDist) * max(n.y * 0.5 + 0.5, 0.3) * shd;
    return col;
}

fn applyFurrowWater(hit: HitInfo, rd: vec3<f32>, bedCol: vec3<f32>) -> vec3<f32> {
    let sunDir = normalize(SUN_DIR);
    let storm = max(u.boltData.z, u.weather.x * 0.85);
    let flash = u.weather.z;
    let pPos = u.camPos.xyz + rd * hit.puddleT;
    let wTr = max(0.002, hit.dist - hit.puddleT);
    let vDep = max(0.001, pPos.y - hit.hitPos.y);
    let edgeBl = smoothstep(0.004, 0.018, vDep);
    let hasF = dot(hit.flowDir, hit.flowDir) > 0.01;

    let rainHit = sampleFurrowRainField(pPos.xz - hit.flowDir * (u.time * 0.55), hit.puddleT);
    var rG = rainHit.xy;
    if (hasF) {
        rG = rG + hit.flowDir * (cos(dot(pPos.xz, hit.flowDir) * 14.0 - u.time * 5.0) * 0.026);
    }
    let n = normalize(vec3<f32>(-rG.x, 1.0, -rG.y));

    let ab = exp(-vec3<f32>(0.24, 0.16, 0.13) * wTr * 1.8);
    let refBed = bedCol * ab + vec3<f32>(0.018, 0.020, 0.022) * (1.0 - ab) * smoothstep(0.03, 0.25, wTr);

    var rDir = reflect(rd, n);
    rDir = normalize(vec3<f32>(rDir.x, max(rDir.y * 1.35 + 0.06, 0.06), rDir.z));
    let rCol = traceWaterReflection(pPos + vec3<f32>(0.0, 0.012, 0.0), rDir, 24, hit.puddleT);

    let ndv = clamp(dot(-rd, n), 0.0, 1.0);
    let fr = clamp(0.18 + 0.78 * pow(max(1.0 - ndv, 0.0), 3.4), 0.18, 0.94);
    let pShd = select(1.0, traceShadow(pPos + vec3<f32>(0.0, 0.02, 0.0), sunDir, true), storm < 0.88);

    var col = mix(refBed, rCol, fr);

    if (rainHit.z > 0.005) {
        let impactCol = mix(vec3<f32>(0.68, 0.75, 0.84), vec3<f32>(1.0, 1.0, 1.08), clamp(flash, 0.0, 1.0));
        col = col + impactCol * rainHit.z * 0.44 * edgeBl;
    }

    if (storm < 0.88) {
        col = col + vec3<f32>(1.0, 0.97, 0.9)
                  * pow(max(dot(n, normalize(sunDir - rd)), 0.0), 340.0) * 2.2 * pShd * (1.0 - storm);
    }

    if (flash > 0.002) {
        let az = u.boltData.x;
        let bDir = normalize(vec3<f32>(-sin(az), 0.55, -cos(az)));
        col = col + vec3<f32>(0.88, 0.90, 1.15)
                  * pow(max(dot(n, normalize(bDir - rd)), 0.0), 160.0) * flash * 2.6;
    }

    let wetFactor = clamp(max(u.weather.y, u.wetData.x * 0.72), 0.0, 1.0);
    let waterCol = mix(bedCol, col, edgeBl * wetFactor);
    let fogAmt = clamp(1.0 - exp(-hit.puddleT * hit.puddleT * mix(0.000036, 0.00010, storm)), 0.0, 0.78);
    return mix(waterCol, evalFogColor(rd), fogAmt);
}

fn renderWaterAbove(wPosIn: vec3<f32>, rd: vec3<f32>, wDist: f32) -> vec3<f32> {
    let sunDir = normalize(SUN_DIR);
    let storm = max(u.boltData.z, u.weather.x * 0.85);
    let flash = u.weather.z;
    let inF = getBlock(vec3<i32>(i32(floor(wPosIn.x)), 7, i32(floor(wPosIn.z)))) == 2u;
    let w0 = sampleWaterField(wPosIn.xz, wDist);
    let wPos = wPosIn + rd * (w0.x / min(rd.y, -0.18)) * select(1.0 - smoothstep(2.0, 16.0, wDist), 0.0, inF);
    let nStr = mix(0.96, 0.24, smoothstep(6.0, 28.0, wDist));

    var rainGlint = w0.w * 0.42;

    var n = normalize(vec3<f32>(-w0.y * nStr, 1.0, -w0.z * nStr));
    if (inF) {
        let rHit = sampleFurrowRainField(wPos.xz, wDist);
        let rG = rHit.xy + vec2<f32>(w0.y, w0.z) * 0.28;
        n = normalize(vec3<f32>(-rG.x, 1.0, -rG.y));
        rainGlint = max(rainGlint, rHit.z * 0.46);
    }

    var rDir = reflect(rd, n);
    if (inF) {
        rDir = normalize(vec3<f32>(rDir.x, max(rDir.y * 1.32 + 0.06, 0.06), rDir.z));
    } else if (rDir.y < 0.008) {
        rDir = normalize(vec3<f32>(rDir.x, 0.008, rDir.z));
    }
    let rOrig = wPos + vec3<f32>(0.0, 0.012, 0.0);
    let rCol = traceWaterReflection(rOrig, rDir, select(26, 42, u.camAngles.z > 0.5), wDist);

    let rN = normalize(mix(vec3<f32>(0.0, 1.0, 0.0), n, 1.0 - smoothstep(4.0, 26.0, wDist)));
    let rRef = refract(rd, rN, 1.0 / 1.333);
    let subOrig = wPos + rRef * 0.008;

    var uCol = mix(vec3<f32>(0.008, 0.085, 0.165), vec3<f32>(0.010, 0.052, 0.095), storm * 0.65);
    var bedTravel = 1e6;
    var vDepth = 1.0;

    if (inF) {
        let baseY = 8.0 - FARM_DISP;
        let tFloor = max(0.004, (baseY - subOrig.y) / min(rRef.y, -0.15));
        let dt = tFloor / 6.0;
        var pT = 0.0;
        var cT = tFloor;
        var hS = false;
        for (var s = 1; s <= 6; s++) {
            let tCur = dt * f32(s);
            let p = subOrig + rRef * tCur;
            if (p.y <= baseY + sampleFarmH(p.xz, wDist) * FARM_DISP) {
                cT = tCur;
                hS = true;
                break;
            }
            pT = tCur;
        }
        var fT = tFloor;
        if (hS) {
            var lo = pT;
            var hi = cT;
            for (var b = 0; b < 2; b++) {
                let mT = 0.5 * (lo + hi);
                let mp = subOrig + rRef * mT;
                if (mp.y > baseY + sampleFarmH(mp.xz, wDist) * FARM_DISP) { lo = mT; } else { hi = mT; }
            }
            fT = 0.5 * (lo + hi);
        }
        let fPos = subOrig + rRef * fT;
        if (getBlock(vec3<i32>(i32(floor(fPos.x)), 7, i32(floor(fPos.z)))) == 2u) {
            bedTravel = fT;
            vDepth = max(0.001, WATER_Y - fPos.y);
            let soilCol = shadeSubmergedFarmland(fPos, rRef, wDist + fT);
            let clearAb = exp(-vec3<f32>(0.22, 0.14, 0.12) * bedTravel * 1.4);
            uCol = soilCol * clearAb;
        } else {
            let bed = traceVoxelsFast(subOrig, rRef, 22);
            if (bed.hit) {
                bedTravel = bed.dist;
                vDepth = max(0.001, WATER_Y - bed.hitPos.y);
                uCol = applyBeerLambert(shadeSolidFast(bed, rRef, false), bed.dist);
            }
        }
    } else {
        let bed = traceVoxelsFast(subOrig, rRef, 22);
        if (bed.hit) {
            bedTravel = bed.dist;
            vDepth = max(0.001, WATER_Y - bed.hitPos.y);
            uCol = applyBeerLambert(shadeSolidFast(bed, rRef, false), bed.dist);
        }
    }

    if (u.camPos.w < 0.5 && rayNearSteve(subOrig, rRef)) {
        let subSteve = traceSteve(subOrig, rRef);
        if (subSteve.hit && subSteve.dist < bedTravel) {
            let sTravel = subSteve.dist;
            var sShaded = subSteve;
            sShaded.dist = wDist + sTravel;
            let steveCol = shadeSteve(sShaded, rRef);
            uCol = applyBeerLambert(steveCol, sTravel);
            bedTravel = sTravel;
            vDepth = max(0.001, WATER_Y - subSteve.hitPos.y);
        }
    }

    let surfShd = select(1.0, traceShadow(wPos + vec3<f32>(0.0, 0.025, 0.0), sunDir, true), storm < 0.88);

    if (!inF && storm < 0.85) {
        uCol = uCol + vec3<f32>(0.04, 0.44, 0.42) * pow(max(dot(rd, sunDir), 0.0), 3.0)
                    * smoothstep(-0.01, 0.04, w0.x) * 0.30 * (1.0 - smoothstep(3.0, 24.0, wDist)) * surfShd * (1.0 - storm);
    }

    let ndv = clamp(dot(-rd, n), 0.0, 1.0);
    let f0 = select(0.02, 0.16, inF);
    let frExp = select(5.0, 3.4, inF);
    let frMax = select(0.94, 0.92, inF);
    let fr = clamp(f0 + (1.0 - f0) * pow(max(1.0 - ndv, 0.0), frExp), 0.0, frMax) * smoothstep(0.002, 0.024, vDepth);

    var col = mix(uCol, rCol * mix(0.86, 1.0, surfShd), fr);

    if (rainGlint > 0.006) {
        let dropCol = mix(vec3<f32>(0.68, 0.76, 0.86), vec3<f32>(0.98, 1.0, 1.08), clamp(flash, 0.0, 1.0));
        col = col + dropCol * rainGlint;
    }

    if (storm < 0.88) {
        let ndh = max(dot(n, normalize(sunDir - rd)), 0.0);
        let a2 = pow(0.032, 4.0);
        col = col + vec3<f32>(1.0, 0.97, 0.88)
                  * min((a2 / max(3.14159 * pow(ndh * ndh * (a2 - 1.0) + 1.0, 2.0), 0.0001)) * 0.014, 2.4)
                  * surfShd * (1.0 - storm);
    }

    if (flash > 0.002) {
        let az = u.boltData.x;
        let bDir = normalize(vec3<f32>(-sin(az), 0.55, -cos(az)));
        col = col + vec3<f32>(0.85, 0.90, 1.18) * pow(max(dot(n, normalize(bDir - rd)), 0.0), 160.0) * flash * 2.2;
    }

    return mix(col, evalFogColor(rd), clamp(1.0 - exp(-wDist * wDist * mix(0.000036, 0.00010, storm)), 0.0, 0.78));
}

fn renderWaterUnderside(ro: vec3<f32>, rd: vec3<f32>, wPos: vec3<f32>, wDist: f32) -> vec3<f32> {
    let sunDir = normalize(SUN_DIR);
    let storm = max(u.boltData.z, u.weather.x * 0.85);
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
            let sOrig = wPos + vec3<f32>(0.0, 0.03, 0.0);
            let aH = traceVoxelsFast(sOrig, sD, 32);
            var bestAirD = select(1e6, aH.dist, aH.hit);
            sCol = select(evalReflectSky(sD), shadeSolidFast(aH, sD, true), aH.hit);

            if (u.camPos.w < 0.5 && rayNearSteve(sOrig, sD)) {
                let airSteve = traceSteve(sOrig, sD);
                if (airSteve.hit && airSteve.dist < bestAirD) {
                    var sCopy = airSteve;
                    sCopy.dist = wDist + airSteve.dist;
                    sCol = shadeSteve(sCopy, sD);
                }
            }

            let sv = 1.0 - storm * 0.9;
            let sd = max(dot(sD, sunDir), 0.0);
            sCol = sCol + vec3<f32>(1.0, 0.96, 0.86) * (pow(max(sd, 0.0001), 12.0) * 1.4 + pow(max(sd, 0.0001), 90.0) * 3.4) * sv;
            fr = clamp(0.02 + 0.98 * pow(max(1.0 - clamp(dot(sD, nUp), 0.0, 1.0), 0.0), 5.0), 0.0, 1.0);
        }
    }

    var tD = reflect(rd, nDn);
    if (tD.y > -0.02) { tD = normalize(vec3<f32>(tD.x, -0.02, tD.z)); }
    let tOrig = wPos + tD * 0.03;
    let tH = traceVoxelsFast(tOrig, tD, 22);
    var bestSubD = select(1e6, tH.dist, tH.hit);
    var tCol = vec3<f32>(0.025, 0.25, 0.34) * mix(1.0, 0.58, storm);
    if (tH.hit) {
        tCol = applyBeerLambert(shadeSolidFast(tH, tD, false), wDist + tH.dist * 0.72);
    }

    if (u.camPos.w < 0.5 && rayNearSteve(tOrig, tD)) {
        let tirSteve = traceSteve(tOrig, tD);
        if (tirSteve.hit && tirSteve.dist < bestSubD) {
            var sCopy = tirSteve;
            sCopy.dist = wDist + tirSteve.dist;
            tCol = applyBeerLambert(shadeSteve(sCopy, tD), wDist + tirSteve.dist * 0.72);
        }
    }

    tCol = tCol + vec3<f32>(0.12, 0.42, 0.5)
                * pow(max(dot(nDn, normalize(-rd + vec3<f32>(0.0, -0.6, 0.0))), 0.0), 9.0)
                * 0.48 * mix(1.0, 0.62 + u.weather.z, storm);

    return select(tCol, mix(applyBeerLambert(sCol, wDist * 0.55), tCol, fr), hasS);
}

fn underwaterGodRays(ro: vec3<f32>, rd: vec3<f32>, maxDist: f32) -> vec3<f32> {
    let sD = normalize(SUN_DIR);
    let sv = (1.0 - smoothstep(0.06, 0.55, u.boltData.z))
           * (1.0 - smoothstep(0.04, 0.40, u.weather.x))
           * smoothstep(0.05, 0.25, sD.y);
    let ambScatter = vec3<f32>(0.10, 0.42, 0.52) * smoothstep(-0.15, 0.85, rd.y)
                   * exp(-max(0.0, WATER_Y - ro.y) * 0.2) * (0.16 + u.weather.z * 0.34);
    if (sv < 0.01) { return ambScatter; }

    let wSD = normalize(vec3<f32>(sD.x / 1.333, sqrt(max(0.15, 1.0 - (1.0 - sD.y * sD.y) / 1.777)), sD.z / 1.333));
    let sA = max(dot(rd, wSD), 0.0);
    let ph = 0.26 + pow(max(sA, 0.0001), 3.0) * 1.25 + pow(max(sA, 0.0001), 18.0) * 1.6;
    let sL = min(maxDist, 15.0) / 6.0;

    var acc = 0.0;
    for (var i = 0; i < 6; i++) {
        let t = (f32(i) + 0.5) * sL;
        let p = ro + rd * t;
        if (p.y >= WATER_Y) { break; }
        let dep = WATER_Y - p.y;
        acc = acc + pow(
            max(smoothstep(0.28, 0.86, noise2((p.xz + wSD.xz * (dep / max(wSD.y, 0.2))) * 0.85 + vec2<f32>(u.time * 0.3, -u.time * 0.22))), 0.0),
            2.0
        ) * exp(-dep * 0.18) * exp(-t * 0.06);
    }

    return mix(vec3<f32>(0.08, 0.52, 0.62), vec3<f32>(0.78, 0.96, 0.9), pow(max(sA, 0.0001), 4.0))
         * (acc / 6.0) * ph * sv * 0.62 + ambScatter;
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
        const slot = ripples[rippleCursor];
        slot.x = x;
        slot.z = z;
        slot.t = time;
        slot.s = s;
        rippleCursor = (rippleCursor + 1) % MAX_RIPPLES;
    }

    function packActiveRipples(uniforms, baseOffset, currentTime, cam) {
        const cFX = -Math.sin(cam.lookYaw);
        const cFZ = -Math.cos(cam.lookYaw);
        let activeCount = 0;

        for (let i = 0; i < MAX_RIPPLES; i++) {
            const r = ripples[i];
            const age = currentTime - r.t;
            if (Math.abs(r.s) > 0.001 && age >= 0 && age <= 4.2) {
                const dx = r.x - cam.x;
                const dz = r.z - cam.z;
                if (dx * dx + dz * dz < 840 && (dx * cFX + dz * cFZ) > -5.5) {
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
