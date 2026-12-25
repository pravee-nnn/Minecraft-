// @ts-nocheck
// water.js - Expanded boat-hull water cutout, ripple rings, caustics, Beer-Lambert absorption & furrow puddles

export const WATER_WGSL_CODE = /* wgsl */ `
fn isInsideBoatHull(pXZ: vec2<f32>) -> bool {
    let d = pXZ - u.boatPos.xz;
    let c = cos(-u.boatPos.w);
    let s = sin(-u.boatPos.w);
    let lx = d.x * c - d.y * s;
    let lz = d.x * s + d.y * c;
    return abs(lx) < 0.64 && abs(lz) < 0.98;
}

fn evalRippleHeight(pXZ: vec2<f32>) -> f32 {
    let count = i32(u.camAngles.w + 0.5);
    var h = 0.0;
    for (var i = 0; i < 24; i++) {
        if (i >= count) { break; }
        let rp = u.ripples[i];
        let age = u.time - rp.z;
        if (age <= 0.0 || age > 4.5) { continue; }
        let dist = length(pXZ - rp.xy);
        let rad = age * 2.15;
        let diff = dist - rad;
        let env = exp(-diff * diff * 5.2) * exp(-age * 0.95);
        h = h + sin(diff * 11.5) * env * rp.w * 0.032;
    }
    return h;
}

fn evalWaterWave(pXZ: vec2<f32>) -> f32 {
    let rain = u.weather.x;
    var h = evalRippleHeight(pXZ);
    if (u.waves > 0.5) {
        let t = u.time;
        let w1 = noise2(pXZ * 0.36 + vec2<f32>(t * 0.18, -t * 0.14));
        let w2 = noise2(pXZ * 0.36 + vec2<f32>(5.2 - t * 0.15, t * 0.17));
        let warp = vec2<f32>(w1 - 0.5, w2 - 0.5) * 0.80;
        let p1 = rot2(pXZ + warp, 0.38);
        let p2 = rot2(pXZ - warp * 0.65, -0.78);
        h = h + (noise2(p1 * vec2<f32>(0.85, 1.35) + vec2<f32>(t * 0.36, t * 0.21)) - 0.5) * 0.055;
        h = h + (noise2(p2 * vec2<f32>(2.1, 2.9) + vec2<f32>(-t * 0.48, t * 0.32)) - 0.5) * 0.022;
        h = h + sin(pXZ.x * 0.52 + pXZ.y * 0.31 + t * 1.45) * 0.022;
    }
    if (rain > 0.04) {
        let cell = floor(pXZ * 2.6);
        let f = fract(pXZ * 2.6) - 0.5;
        let rnd = hash21(cell);
        let ph = fract(u.time * (1.4 + rnd * 1.1) + rnd * 6.28);
        let d = length(f);
        let ring = sin((d - ph * 0.48) * 32.0) * exp(-abs(d - ph * 0.48) * 14.0) * (1.0 - ph);
        h = h + ring * rain * 0.016;
    }
    return h;
}

fn waterNormal(pXZ: vec2<f32>) -> vec3<f32> {
    let e = 0.06;
    let hc = evalWaterWave(pXZ);
    let hx = evalWaterWave(pXZ + vec2<f32>(e, 0.0));
    let hz = evalWaterWave(pXZ + vec2<f32>(0.0, e));
    return normalize(vec3<f32>(hc - hx, e * 1.15, hc - hz));
}

fn computeCaustics(pos: vec3<f32>, dist: f32) -> vec3<f32> {
    let overcast = max(u.boltData.z, u.weather.x * 0.85);
    if (overcast > 0.92 || dist > 32.0) { return vec3<f32>(0.0); }
    let t = u.time * 0.85;
    let uv1 = pos.xz * 0.72 + vec2<f32>(t * 0.22, -t * 0.17);
    let uv2 = rot2(pos.xz * 0.94, 0.65) + vec2<f32>(-t * 0.19, t * 0.24);
    let c1 = 1.0 - abs(noise2(uv1) * 2.0 - 1.0);
    let c2 = 1.0 - abs(noise2(uv2) * 2.0 - 1.0);
    let caust = pow(clamp(c1 * c2 * 1.45, 0.0, 1.0), 3.2);
    let fade = (1.0 - smoothstep(10.0, 32.0, dist)) * (1.0 - overcast * 0.88);
    return vec3<f32>(0.52, 0.76, 0.90) * caust * fade * 0.85;
}

fn applyBeerLambert(col: vec3<f32>, dist: f32) -> vec3<f32> {
    let overcast = max(u.boltData.z, u.weather.x * 0.85);
    let ab = exp(-vec3<f32>(0.24, 0.072, 0.042) * min(dist, 42.0));
    let scatter = mix(vec3<f32>(0.015, 0.145, 0.23), vec3<f32>(0.010, 0.075, 0.13), overcast);
    return col * ab + scatter * (1.0 - ab);
}

fn underwaterGodRays(ro: vec3<f32>, rd: vec3<f32>, maxD: f32) -> vec3<f32> {
    let overcast = max(u.boltData.z, u.weather.x * 0.85);
    if (overcast > 0.85) { return vec3<f32>(0.0); }
    let sunDir = normalize(SUN_DIR);
    let sd = max(dot(rd, sunDir), 0.0);
    let beam = pow(sd, 6.0) * (1.0 - overcast) * min(maxD / 14.0, 1.0);
    let shimmer = 0.65 + 0.35 * sin(ro.x * 1.4 + u.time * 1.8 + rd.x * 5.0);
    return vec3<f32>(0.18, 0.42, 0.56) * beam * shimmer * 0.32;
}

fn renderWaterAbove(wP: vec3<f32>, rd: vec3<f32>, wD: f32) -> vec3<f32> {
    let sunDir = normalize(SUN_DIR);
    let overcast = max(u.boltData.z, u.weather.x * 0.85);
    let flash = u.weather.z;
    let n = waterNormal(wP.xz);
    let V = -rd;
    let ndv = max(dot(n, V), 0.001);
    let fres = clamp(0.025 + 0.94 * pow(1.0 - ndv, 4.6), 0.025, 0.97);

    let R = reflect(rd, n);
    let skyRefl = evalReflectSky(vec3<f32>(R.x, max(R.y, 0.015), R.z));

    let refrRd = normalize(refract(rd, n, 0.75));
    let bedHit = traceVoxelsPrimary(wP + refrRd * 0.08, refrRd, 28);
    var underCol = mix(vec3<f32>(0.012, 0.11, 0.19), vec3<f32>(0.008, 0.06, 0.11), overcast);
    if (bedHit.hit) {
        let bedBase = shadeSolidPrimary(bedHit, refrRd, false)
                    + computeCaustics(bedHit.hitPos, wD + bedHit.dist);
        underCol = applyBeerLambert(bedBase, bedHit.dist);
    }

    let H = normalize(sunDir + V);
    let spec = pow(max(dot(n, H), 0.0), 190.0) * 2.2 * (1.0 - overcast * 0.86);
    var col = mix(underCol, skyRefl, fres) + vec3<f32>(1.0, 0.96, 0.88) * spec;

    if (flash > 0.005) {
        col = col + vec3<f32>(0.35, 0.42, 0.65) * flash * fres * 0.45;
    }

    let fogCol = evalFogColor(rd);
    let fogF = clamp(1.0 - exp(-wD * wD * mix(0.000036, 0.00010, overcast)), 0.0, 0.85);
    return mix(col, fogCol, fogF);
}

fn renderWaterUnderside(ro: vec3<f32>, rd: vec3<f32>, wP: vec3<f32>, wD: f32) -> vec3<f32> {
    let n = -waterNormal(wP.xz);
    let refr = refract(rd, n, 1.333);
    var col = vec3<f32>(0.0);
    if (length(refr) > 0.001) {
        col = evalReflectSky(normalize(refr)) * 0.88;
    } else {
        col = mix(vec3<f32>(0.018, 0.18, 0.28), vec3<f32>(0.012, 0.10, 0.16), u.boltData.z);
    }
    return applyBeerLambert(col, wD);
}

fn applyFurrowWater(hit: HitInfo, rd: vec3<f32>, baseCol: vec3<f32>) -> vec3<f32> {
    let fill = u.weather.y;
    if (fill < 0.02) { return baseCol; }
    let n = normalize(vec3<f32>(0.0, 1.0, 0.0) + vec3<f32>(hit.flowDir.x, 0.0, hit.flowDir.y) * 0.06);
    let V = -rd;
    let fres = clamp(0.06 + 0.82 * pow(max(1.0 - dot(n, V), 0.0), 4.0), 0.06, 0.88);
    let refl = evalReflectSky(reflect(rd, n));
    return mix(baseCol * 0.62, refl, fres * clamp(fill * 1.1, 0.0, 0.88));
}
`;

export function createWaterSystem({ MAX_RIPPLES = 24, WATER_Y = 7.94 }) {
    const ripples = [];
    let currentTime = 0;

    function setTime(t) {
        currentTime = t;
    }

    function spawnRipple(x, z, strength = 1.0) {
        ripples.push({ x, z, t: currentTime, s: strength });
        if (ripples.length > MAX_RIPPLES) {
            ripples.shift();
        }
    }

    function packActiveRipples(uniforms, offset, nowSec, cam) {
        let count = 0;
        for (let i = ripples.length - 1; i >= 0 && count < MAX_RIPPLES; i--) {
            const r = ripples[i];
            const age = nowSec - r.t;
            if (age < 0 || age > 4.5) {
                ripples.splice(i, 1);
                continue;
            }
            const dx = r.x - cam.x;
            const dz = r.z - cam.z;
            if (dx * dx + dz * dz > 1600) continue;
            const o = offset + count * 4;
            uniforms[o] = r.x;
            uniforms[o + 1] = r.z;
            uniforms[o + 2] = r.t;
            uniforms[o + 3] = r.s;
            count++;
        }
        return count;
    }

    function triggerTapWater(cx, cy, rect, cam, py, stormAudio) {
        if (!rect || rect.width <= 0 || rect.height <= 0) return;
        const ux = ((cx - rect.left) * 2 - rect.width) / rect.height;
        const uy = (rect.height - (cy - rect.top) * 2) / rect.height;

        const fx = -Math.sin(cam.lookYaw) * Math.cos(cam.lookPitch);
        const fy = -Math.sin(cam.lookPitch);
        const fz = -Math.cos(cam.lookYaw) * Math.cos(cam.lookPitch);
        const rx = Math.cos(cam.lookYaw);
        const rz = -Math.sin(cam.lookYaw);
        const upX = -fz * 0 - (-Math.sin(cam.lookPitch) * Math.sin(cam.lookYaw));
        const upY = Math.cos(cam.lookPitch);
        const upZ = -Math.sin(cam.lookPitch) * Math.cos(cam.lookYaw);

        let dx = fx * 1.15 + rx * ux + upX * uy;
        let dy = fy * 1.15 + upY * uy;
        let dz = fz * 1.15 + rz * ux + upZ * uy;
        const len = Math.hypot(dx, dy, dz) || 1;
        dx /= len; dy /= len; dz /= len;

        if (Math.abs(dy) < 0.001) return;
        const t = (WATER_Y - cam.y) / dy;
        if (t > 0.2 && t < 45) {
            spawnRipple(cam.x + dx * t, cam.z + dz * t, 1.35);
            stormAudio?.playSwimThrough?.((py + 1.55) < WATER_Y, 0.75);
        }
    }

    return { setTime, spawnRipple, packActiveRipples, triggerTapWater };
}
