// @ts-nocheck
// water.js - High-realism reflective/refractive water, capillary waves, caustics, shoreline foam & boat hull cutout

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
        let rad = age * 2.20;
        let diff = dist - rad;
        let env = exp(-diff * diff * 5.0) * exp(-age * 0.92);
        h = h + sin(diff * 12.0) * env * rp.w * 0.036;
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
        let warp = vec2<f32>(w1 - 0.5, w2 - 0.5) * 0.85;
        let p1 = rot2(pXZ + warp, 0.38);
        let p2 = rot2(pXZ - warp * 0.65, -0.78);
        let p3 = rot2(pXZ * 1.45, 1.12);

        // Multi-scale realistic ocean/lake swell + capillary chop
        h = h + (noise2(p1 * vec2<f32>(0.85, 1.35) + vec2<f32>(t * 0.36, t * 0.21)) - 0.5) * 0.062;
        h = h + (noise2(p2 * vec2<f32>(2.15, 2.95) + vec2<f32>(-t * 0.48, t * 0.32)) - 0.5) * 0.026;
        h = h + (noise2(p3 * vec2<f32>(4.6, 5.4) + vec2<f32>(t * 0.82, -t * 0.64)) - 0.5) * 0.009;
        h = h + sin(pXZ.x * 0.52 + pXZ.y * 0.31 + t * 1.45) * 0.024;
    }
    if (rain > 0.04) {
        let cell = floor(pXZ * 2.8);
        let f = fract(pXZ * 2.8) - 0.5;
        let rnd = hash21(cell);
        let ph = fract(u.time * (1.5 + rnd * 1.2) + rnd * 6.28);
        let d = length(f);
        let ring = sin((d - ph * 0.48) * 34.0) * exp(-abs(d - ph * 0.48) * 14.0) * (1.0 - ph);
        h = h + ring * rain * 0.020;
    }
    return h;
}

fn waterNormal(pXZ: vec2<f32>) -> vec3<f32> {
    let e = 0.055;
    let hc = evalWaterWave(pXZ);
    let hx = evalWaterWave(pXZ + vec2<f32>(e, 0.0));
    let hz = evalWaterWave(pXZ + vec2<f32>(0.0, e));
    return normalize(vec3<f32>(hc - hx, e * 1.05, hc - hz));
}

fn computeCaustics(pos: vec3<f32>, dist: f32) -> vec3<f32> {
    let overcast = max(u.boltData.z, u.weather.x * 0.85);
    if (overcast > 0.94 || dist > 36.0) { return vec3<f32>(0.0); }
    let t = u.time * 0.92;
    let uv1 = pos.xz * 0.78 + vec2<f32>(t * 0.24, -t * 0.18);
    let uv2 = rot2(pos.xz * 1.02, 0.65) + vec2<f32>(-t * 0.21, t * 0.26);
    let c1 = 1.0 - abs(noise2(uv1) * 2.0 - 1.0);
    let c2 = 1.0 - abs(noise2(uv2) * 2.0 - 1.0);
    let caust = pow(clamp(c1 * c2 * 1.55, 0.0, 1.0), 3.0);
    let fade = (1.0 - smoothstep(12.0, 36.0, dist)) * (1.0 - overcast * 0.86);
    return vec3<f32>(0.58, 0.84, 0.96) * caust * fade * 1.05;
}

fn applyBeerLambert(col: vec3<f32>, dist: f32) -> vec3<f32> {
    let overcast = max(u.boltData.z, u.weather.x * 0.85);
    let ab = exp(-vec3<f32>(0.22, 0.068, 0.040) * min(dist, 44.0));
    let scatter = mix(vec3<f32>(0.016, 0.165, 0.255), vec3<f32>(0.010, 0.078, 0.135), overcast);
    return col * ab + scatter * (1.0 - ab);
}

fn underwaterGodRays(ro: vec3<f32>, rd: vec3<f32>, maxD: f32) -> vec3<f32> {
    let overcast = max(u.boltData.z, u.weather.x * 0.85);
    if (overcast > 0.88) { return vec3<f32>(0.0); }
    let sunDir = normalize(SUN_DIR);
    let sd = max(dot(rd, sunDir), 0.0);
    let beam = pow(sd, 5.5) * (1.0 - overcast) * min(maxD / 14.0, 1.0);
    let shimmer = 0.65 + 0.35 * sin(ro.x * 1.4 + u.time * 1.8 + rd.x * 5.0);
    return vec3<f32>(0.20, 0.46, 0.60) * beam * shimmer * 0.38;
}

fn renderWaterAbove(wP: vec3<f32>, rd: vec3<f32>, wD: f32) -> vec3<f32> {
    let sunDir = normalize(SUN_DIR);
    let overcast = max(u.boltData.z, u.weather.x * 0.85);
    let flash = u.weather.z;
    let n = waterNormal(wP.xz);
    let V = -rd;
    let ndv = max(dot(n, V), 0.001);
    let fres = clamp(0.022 + 0.95 * pow(1.0 - ndv, 4.8), 0.022, 0.98);

    let R = reflect(rd, n);
    let skyRefl = evalReflectSky(vec3<f32>(R.x, max(R.y, 0.012), R.z));

    let refrRd = normalize(refract(rd, n, 0.75));
    let bedHit = traceVoxelsPrimary(wP + refrRd * 0.06, refrRd, 20);
    var underCol = mix(vec3<f32>(0.014, 0.125, 0.21), vec3<f32>(0.008, 0.062, 0.115), overcast);
    var foam = 0.0;

    if (bedHit.hit) {
        let bedBase = shadeSolidPrimary(bedHit, refrRd, false)
                    + computeCaustics(bedHit.hitPos, wD + bedHit.dist);
        underCol = applyBeerLambert(bedBase, bedHit.dist);
        // Subtle shallow-water shoreline foam
        let depth = max(0.0, WATER_Y - bedHit.hitPos.y);
        let foamNoise = noise2(wP.xz * 4.5 + vec2<f32>(u.time * 0.35, -u.time * 0.28));
        foam = (1.0 - smoothstep(0.0, 0.32, depth)) * smoothstep(0.35, 0.75, foamNoise) * 0.42;
    }

    let H = normalize(sunDir + V);
    let specTight = pow(max(dot(n, H), 0.0), 260.0) * 3.2 * (1.0 - overcast * 0.88);
    let specBroad = pow(max(dot(n, H), 0.0), 36.0) * 0.28 * (1.0 - overcast * 0.82);

    var col = mix(underCol, skyRefl, fres)
            + vec3<f32>(1.0, 0.97, 0.90) * (specTight + specBroad);
    col = mix(col, mix(vec3<f32>(0.88, 0.94, 0.98), vec3<f32>(0.55, 0.60, 0.68), overcast), foam);

    if (flash > 0.005) {
        col = col + vec3<f32>(0.48, 0.50, 0.78) * flash * fres * 0.65;
    }

    let fogCol = evalFogColor(rd);
    let fogF = clamp(1.0 - exp(-wD * wD * mix(0.000028, 0.000085, overcast)), 0.0, 0.84);
    return mix(col, fogCol, fogF);
}

fn renderWaterUnderside(ro: vec3<f32>, rd: vec3<f32>, wP: vec3<f32>, wD: f32) -> vec3<f32> {
    let n = -waterNormal(wP.xz);
    let refr = refract(rd, n, 1.333);
    var col = vec3<f32>(0.0);
    if (length(refr) > 0.001) {
        col = evalReflectSky(normalize(refr)) * 0.92;
    } else {
        col = mix(vec3<f32>(0.020, 0.20, 0.30), vec3<f32>(0.012, 0.10, 0.16), u.boltData.z);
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
        const upX = Math.sin(cam.lookPitch) * Math.sin(cam.lookYaw);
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
