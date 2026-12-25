// @ts-nocheck
// assets/models/entity/boat/boat.js - Mirrored symmetric hull/paddles, raindrop impacts, wave buoyancy & collision

import { withTimeout } from "../../../../world.js";

const logLoad = (msg, type = "info") => {
    if (window.__logLoad) window.__logLoad(msg, type);
};

export const BOAT_WGSL_CODE = /* wgsl */ `
struct BoatHit {
    hit: bool,
    dist: f32,
    normal: vec3<f32>,
    hitPos: vec3<f32>,
    partId: u32,
    localPos: vec3<f32>,
};

fn traceBoat(roWorld: vec3<f32>, rdWorld: vec3<f32>) -> BoatHit {
    var best: BoatHit;
    best.hit = false;
    best.dist = 1e6;
    best.normal = vec3<f32>(0.0, 1.0, 0.0);
    best.hitPos = roWorld;
    best.partId = 0u;
    best.localPos = vec3<f32>(0.0);
    return best;
}

fn shadeBoat(bh: BoatHit, rd: vec3<f32>, applyAirFog: bool) -> vec3<f32> {
    return vec3<f32>(0.0);
}
`;

const BOAT_RASTER_WGSL = /* wgsl */ `
struct BoatPassUniforms {
    viewProj: mat4x4<f32>,
    model: mat4x4<f32>,
    camPos: vec4<f32>,    // xyz = camPos, w = time
    sunDir: vec4<f32>,
    weather: vec4<f32>,   // x = rain, y = fill/puddle, z = flash, w = bolt
    waterInfo: vec4<f32>, // x = waterY, y = wetness, z = stormDark, w = underCam
};

@group(0) @binding(0) var<uniform> bp: BoatPassUniforms;
@group(0) @binding(1) var boatSampler: sampler;
@group(0) @binding(2) var boatTex: texture_2d<f32>;

struct VSIn {
    @location(0) pos: vec3<f32>,
    @location(1) normal: vec3<f32>,
    @location(2) uv: vec2<f32>,
};

struct VSOut {
    @builtin(position) position: vec4<f32>,
    @location(0) worldPos: vec3<f32>,
    @location(1) localPos: vec3<f32>,
    @location(2) normal: vec3<f32>,
    @location(3) uv: vec2<f32>,
};

@vertex fn vsBoat(in: VSIn) -> VSOut {
    let worldPos = bp.model * vec4<f32>(in.pos, 1.0);
    var out: VSOut;
    out.position = bp.viewProj * worldPos;
    out.worldPos = worldPos.xyz;
    out.localPos = in.pos;
    out.normal = normalize((bp.model * vec4<f32>(in.normal, 0.0)).xyz);
    out.uv = in.uv;
    return out;
}

fn evalBoatSkyRefl(dir: vec3<f32>, overcast: f32, flash: f32) -> vec3<f32> {
    let elev = clamp(max(dir.y, 0.0), 0.0, 1.0);
    let hor = mix(vec3<f32>(0.76, 0.87, 0.98), vec3<f32>(0.50, 0.56, 0.64), overcast);
    let zen = mix(vec3<f32>(0.20, 0.48, 0.88), vec3<f32>(0.23, 0.28, 0.36), overcast);
    return mix(hor, zen, pow(max(elev, 0.0001), 0.52)) + vec3<f32>(0.28, 0.31, 0.42) * flash * 0.55;
}

@fragment fn fsBoat(in: VSOut) -> @location(0) vec4<f32> {
    let texel = textureSample(boatTex, boatSampler, in.uv);
    if (texel.a < 0.02) { discard; }

    let toCam = bp.camPos.xyz - in.worldPos;
    let dist = length(toCam);
    let V = toCam / max(dist, 0.0001);

    var n = normalize(in.normal);
    if (dot(n, V) < 0.0) { n = -n; }

    let sunDir = normalize(bp.sunDir.xyz);
    let ndotl = max(dot(n, sunDir), 0.0);
    let rain = bp.weather.x;
    let puddle = bp.weather.y;
    let flash = bp.weather.z;
    let wet = bp.waterInfo.y;
    let waterY = bp.waterInfo.x;
    let overcast = max(bp.waterInfo.z, rain * 0.85);

    var alb = pow(max(texel.rgb, vec3<f32>(0.001)), vec3<f32>(2.2));

    let waterlineWet = 1.0 - smoothstep(waterY - 0.04, waterY + 0.34, in.worldPos.y);
    let rainWet = wet * mix(0.45, 0.92, clamp(n.y * 0.5 + 0.5, 0.0, 1.0));
    let wMix = clamp(max(waterlineWet, rainWet), 0.0, 1.0);

    let floorMask = (1.0 - smoothstep(0.02, 0.20, in.localPos.y)) * smoothstep(-0.08, 0.04, in.localPos.y);
    let bilgePool = clamp(floorMask * (0.48 + rain * 0.42 + puddle * 0.32 + wet * 0.22), 0.0, 0.92);

    let rough = mix(0.76, 0.14, wMix);
    if (wMix > 0.01) {
        alb = mix(alb, pow(max(alb, vec3<f32>(0.0005)), vec3<f32>(1.15)) * 0.54, wMix);
    }

    let cabinAO = mix(0.72, 1.0, smoothstep(-0.05, 0.48, in.localPos.y));

    let H = normalize(sunDir + V);
    let ndv = max(dot(n, V), 0.001);
    let specPow = mix(18.0, 160.0, 1.0 - rough);
    let sunSpec = pow(max(dot(n, H), 0.0), specPow) * (1.0 - rough) * 0.85 * (1.0 - overcast * 0.82);

    let skyAmb = mix(vec3<f32>(0.22, 0.28, 0.36), vec3<f32>(0.54, 0.65, 0.80), n.y * 0.5 + 0.5)
               * mix(0.64, 0.94, overcast);

    var col = alb * (
        vec3<f32>(1.82, 1.60, 1.32) * ndotl * (1.0 - overcast * 0.82) +
        skyAmb * 0.72 * cabinAO +
        vec3<f32>(0.78, 0.84, 1.15) * flash * 0.85 * cabinAO
    ) + vec3<f32>(1.0, 0.96, 0.88) * sunSpec;

    let R = reflect(-V, n);
    let skyRefl = evalBoatSkyRefl(R, overcast, flash);
    let fresnel = 0.025 + 0.85 * pow(max(1.0 - ndv, 0.0), 4.5);
    col = mix(col, skyRefl * 0.88, clamp(fresnel * wMix * 0.75, 0.0, 0.75));

    if (bilgePool > 0.02) {
        let upR = reflect(-V, normalize(vec3<f32>(n.x * 0.12, 1.0, n.z * 0.12)));
        let poolRefl = evalBoatSkyRefl(upR, overcast, flash);
        let poolFres = clamp(0.18 + 0.72 * pow(max(1.0 - ndv, 0.0), 3.2), 0.18, 0.90);
        let poolCol = mix(alb * 0.38, poolRefl, poolFres);
        col = mix(col, poolCol, bilgePool * 0.82);
    }

    // Animated raindrop impacts on wet boat wood & inner bilge water
    if (rain > 0.05 && n.y > 0.35) {
        let tRain = bp.camPos.w;
        let g1 = in.localPos.xz * 14.0;
        let cell1 = floor(g1);
        let f1 = fract(g1) - 0.5;
        let h1 = fract(sin(dot(cell1, vec2<f32>(127.1, 311.7))) * 43758.5453);
        let ph1 = fract(tRain * (1.9 + h1 * 1.3) + h1 * 6.28);
        let ring1 = smoothstep(0.055, 0.0, abs(length(f1) - ph1 * 0.44)) * (1.0 - ph1);

        let g2 = in.localPos.xz * 21.0 + vec2<f32>(3.7, -5.2);
        let cell2 = floor(g2);
        let f2 = fract(g2) - 0.5;
        let h2 = fract(sin(dot(cell2, vec2<f32>(269.5, 183.3))) * 43758.5453);
        let ph2 = fract(tRain * (2.3 + h2 * 1.5) + h2 * 9.13);
        let ring2 = smoothstep(0.055, 0.0, abs(length(f2) - ph2 * 0.42)) * (1.0 - ph2);

        let splashSpec = (ring1 * 0.65 + ring2 * 0.55) * rain * n.y * (0.48 + bilgePool * 0.95);
        col = col + vec3<f32>(0.76, 0.84, 0.96) * splashSpec;
    }

    if (in.worldPos.y < waterY) {
        let travel = max(0.0, waterY - in.worldPos.y) * 1.45 + dist * 0.12;
        let ab = exp(-vec3<f32>(0.24, 0.072, 0.042) * travel);
        col = col * ab + mix(vec3<f32>(0.015, 0.14, 0.22), vec3<f32>(0.010, 0.075, 0.125), overcast) * (1.0 - ab);
    }

    if (bp.waterInfo.w < 0.5) {
        let fogCol = evalBoatSkyRefl(vec3<f32>(-V.x, max(-V.y, 0.0), -V.z), overcast, flash);
        col = mix(col, fogCol, clamp(1.0 - exp(-dist * dist * mix(0.000036, 0.00010, overcast)), 0.0, 0.78));
    }

    let mapped = clamp((col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14), vec3<f32>(0.0), vec3<f32>(1.0));
    return vec4<f32>(pow(max(mapped, vec3<f32>(0.0)), vec3<f32>(1.0 / 2.2)), 1.0);
}
`;

function pushVertMirrorX(dst, src, o) {
    dst.push(-src[o], src[o + 1], src[o + 2], -src[o + 3], src[o + 4], src[o + 5], src[o + 6], src[o + 7]);
}

function mirrorTrisX(src) {
    const out = [];
    for (let i = 0; i + 23 < src.length; i += 24) {
        pushVertMirrorX(out, src, i);
        pushVertMirrorX(out, src, i + 16);
        pushVertMirrorX(out, src, i + 8);
    }
    return out;
}

function mirrorHullFromLeft(src) {
    const out = [];
    for (let i = 0; i + 23 < src.length; i += 24) {
        const cx = (src[i] + src[i + 8] + src[i + 16]) / 3;
        if (cx <= 0.02) {
            for (let k = 0; k < 24; k++) out.push(src[i + k]);
            if (cx < -0.02) {
                pushVertMirrorX(out, src, i);
                pushVertMirrorX(out, src, i + 16);
                pushVertMirrorX(out, src, i + 8);
            }
        }
    }
    return out.length >= 24 ? out : Array.from(src);
}

function shiftVerticesZ(verts, dz) {
    if (!verts || Math.abs(dz) < 1e-5) return verts;
    const out = Array.from(verts);
    for (let i = 2; i < out.length; i += 8) out[i] += dz;
    return out;
}

function computeStowTransform(verts, pivot, hullBounds, side) {
    const [px, py, pz] = pivot;
    let farDistSq = -1, tx = side * 0.5, ty = -0.2, tz = 0.0;
    for (let i = 0; i < verts.length; i += 8) {
        const dx = verts[i] - px, dy = verts[i + 1] - py, dz = verts[i + 2] - pz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > farDistSq) { farDistSq = d2; tx = dx; ty = dy; tz = dz; }
    }

    let stowRz = 0.0, stowRx = 0.0;
    if (Math.abs(tx) >= Math.abs(tz) && Math.abs(tx) > 1e-4) {
        stowRz = Math.max(-1.25, Math.min(1.25, Math.atan(-ty / tx)));
    } else if (Math.abs(tz) > 1e-4) {
        stowRx = Math.max(-1.25, Math.min(1.25, Math.atan(ty / tz)));
    }

    const cz = Math.cos(stowRz), sz = Math.sin(stowRz);
    const x1 = cz * tx - sz * ty, y1 = sz * tx + cz * ty, z1 = tz;
    const cx = Math.cos(stowRx), sx = Math.sin(stowRx);
    const x2 = x1, z2 = sx * y1 + cx * z1;
    const stowRy = Math.hypot(x2, z2) > 1e-4 ? -Math.atan2(x2, z2) : 0.0;

    const cy = Math.cos(stowRy), sy = Math.sin(stowRy);
    let rMinX = Infinity, rMaxX = -Infinity, rMinY = Infinity, rMaxY = -Infinity, rMinZ = Infinity, rMaxZ = -Infinity;
    for (let i = 0; i < verts.length; i += 8) {
        const vx = verts[i] - px, vy = verts[i + 1] - py, vz = verts[i + 2] - pz;
        const ax = cz * vx - sz * vy, ay = sz * vx + cz * vy, az = vz;
        const bx = ax, by = cx * ay - sx * az, bz = sx * ay + cx * az;
        const rx = cy * bx + sy * bz + px, ry = by + py, rz = -sy * bx + cy * bz + pz;
        if (rx < rMinX) rMinX = rx; if (rx > rMaxX) rMaxX = rx;
        if (ry < rMinY) rMinY = ry; if (ry > rMaxY) rMaxY = ry;
        if (rz < rMinZ) rMinZ = rz; if (rz > rMaxZ) rMaxZ = rz;
    }

    const halfW = Math.max(0.35, (hullBounds.maxX - hullBounds.minX) * 0.5);
    const hullH = Math.max(0.30, hullBounds.maxY - hullBounds.minY);
    return {
        rot: [stowRx, stowRy, stowRz],
        offset: [
            side * halfW * 0.54 - (rMinX + rMaxX) * 0.5,
            (hullBounds.minY + hullH * 0.24) - rMinY,
            -(rMinZ + rMaxZ) * 0.5
        ]
    };
}

function cpuHash21(x, y) {
    let qx = (x * 0.1031) % 1; if (qx < 0) qx += 1;
    let qy = (y * 0.1031) % 1; if (qy < 0) qy += 1;
    let qz = qx;
    const d = qx * (qy + 33.33) + qy * (qz + 33.33) + qz * (qx + 33.33);
    qx += d; qy += d; qz += d;
    const r = ((qx + qy) * qz) % 1;
    return r < 0 ? r + 1 : r;
}

function cpuNoise2(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const sy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const a = cpuHash21(ix, iy), b = cpuHash21(ix + 1, iy);
    const c = cpuHash21(ix, iy + 1), d = cpuHash21(ix + 1, iy + 1);
    return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy;
}

function sampleBoatWaveHeight(x, z, t, wavesEnabled, rainAmount = 0) {
    const stormChop = rainAmount * (
        Math.sin(x * 1.45 + t * 2.8) * 0.022 +
        Math.cos(z * 1.75 - t * 2.4) * 0.022 +
        Math.sin((x - z) * 2.3 + t * 4.2) * 0.010
    );
    if (!wavesEnabled) return stormChop;

    const w1 = cpuNoise2(x * 0.36 + t * 0.18, z * 0.36 - t * 0.14);
    const w2 = cpuNoise2(x * 0.36 + 5.2 - t * 0.15, z * 0.36 + t * 0.17);
    const wx = (w1 - 0.5) * 0.80, wz = (w2 - 0.5) * 0.80;

    const c1 = Math.cos(0.38), s1 = Math.sin(0.38);
    const px1 = (x + wx) * c1 - (z + wz) * s1;
    const pz1 = (x + wx) * s1 + (z + wz) * c1;
    const h1 = (cpuNoise2(px1 * 0.85 + t * 0.36, pz1 * 1.35 + t * 0.21) - 0.5) * 0.055;

    const c2 = Math.cos(-0.78), s2 = Math.sin(-0.78);
    const px2 = (x - wx * 0.65) * c2 - (z - wz * 0.65) * s2;
    const pz2 = (x - wx * 0.65) * s2 + (z - wz * 0.65) * c2;
    const h2 = (cpuNoise2(px2 * 2.1 - t * 0.48, pz2 * 2.9 + t * 0.32) - 0.5) * 0.022;

    const swell = Math.sin(x * 0.52 + z * 0.31 + t * 1.45) * 0.028
                + Math.cos(z * 0.68 - x * 0.27 - t * 1.18) * 0.018;

    return h1 + h2 + swell + stormChop;
}

function mat4Identity() {
    return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}

function mat4Multiply(a, b) {
    const out = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
        for (let r = 0; r < 4; r++) {
            out[c * 4 + r] =
                a[0 * 4 + r] * b[c * 4 + 0] +
                a[1 * 4 + r] * b[c * 4 + 1] +
                a[2 * 4 + r] * b[c * 4 + 2] +
                a[3 * 4 + r] * b[c * 4 + 3];
        }
    }
    return out;
}

function mat4Translate(tx, ty, tz) {
    return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, tx, ty, tz, 1]);
}

function mat4Scale(sx, sy, sz) {
    return new Float32Array([sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, 0, 0, 0, 1]);
}

function mat4RotY(a) {
    const c = Math.cos(a), s = Math.sin(a);
    return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
}

function mat4RotX(a) {
    const c = Math.cos(a), s = Math.sin(a);
    return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]);
}

function mat4RotZ(a) {
    const c = Math.cos(a), s = Math.sin(a);
    return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}

function mat4Perspective(fovRad, aspect, near, far) {
    const f = 1.0 / Math.tan(fovRad * 0.5);
    const nf = 1.0 / (near - far);
    return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, far * nf, -1, 0, 0, near * far * nf, 0]);
}

function mat4LookAt(eyeX, eyeY, eyeZ, tgtX, tgtY, tgtZ) {
    let fx = tgtX - eyeX, fy = tgtY - eyeY, fz = tgtZ - eyeZ;
    const fl = Math.hypot(fx, fy, fz) || 1;
    fx /= fl; fy /= fl; fz /= fl;
    let rx = -fz, ry = 0, rz = fx;
    const rl = Math.hypot(rx, ry, rz) || 1;
    rx /= rl; ry /= rl; rz /= rl;
    const ux = ry * fz - rz * fy;
    const uy = rz * fx - rx * fz;
    const uz = rx * fy - ry * fx;
    return new Float32Array([
        rx, ux, -fx, 0,
        ry, uy, -fy, 0,
        rz, uz, -fz, 0,
        -(rx * eyeX + ry * eyeY + rz * eyeZ),
        -(ux * eyeX + uy * eyeY + uz * eyeZ),
        (fx * eyeX + fy * eyeY + fz * eyeZ),
        1
    ]);
}

function makeFallbackWoodTexView(device) {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#8c6239";
    ctx.fillRect(0, 0, 64, 64);
    for (let y = 0; y < 64; y += 8) {
        ctx.fillStyle = y % 16 === 0 ? "#7a5330" : "#9b6f43";
        ctx.fillRect(0, y, 64, 7);
        ctx.fillStyle = "#54361d";
        ctx.fillRect(0, y + 7, 64, 1);
    }
    const tex = device.createTexture({
        label: "boat_fallback_wood",
        size: [64, 64, 1],
        format: "rgba8unorm",
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT
    });
    device.queue.copyExternalImageToTexture({ source: c }, { texture: tex }, [64, 64]);
    c.width = 1;
    c.height = 1;
    return tex.createView();
}

function buildPaddleModel(rootMat, grp, activeRx, activeRy, activeRz, equip) {
    const p = Math.max(0.0, Math.min(1.0, (equip - 0.14) / 0.86));
    const u = p * p * (3.0 - 2.0 * p);
    const inv = 1.0 - u;
    const [srx, sry, srz] = grp.stowRot;
    const [sox, soy, soz] = grp.stowOffset;
    const liftArc = Math.sin(u * Math.PI) * 0.30;

    const [px, py, pz] = grp.pivot;
    let m = rootMat;
    m = mat4Multiply(m, mat4Translate(px + sox * inv, py + soy * inv + liftArc, pz + soz * inv));
    m = mat4Multiply(m, mat4RotY(sry * inv + activeRy * u));
    m = mat4Multiply(m, mat4RotX(srx * inv + activeRx * u));
    m = mat4Multiply(m, mat4RotZ(srz * inv + activeRz * u));
    m = mat4Multiply(m, mat4Translate(-px, -py, -pz));
    return m;
}

export function createBoatSystem({
    device, format,
    WATER_Y, WX, WZ,
    startX = 69.2, startZ = 69.5, startYaw = 1.55,
    isSolidAt, spawnRipple, stormAudio
}) {
    let bx = startX, by = WATER_Y - 0.015, bz = startZ, boatYaw = startYaw;
    let speed = 0.0, turnVel = 0.0, inBoat = false, canBoard = false;
    let meshReady = false, texReady = false;
    let paddleEquip = 0.0, grabReach = 0.0, rowPhase = 0.0, driveHoldTimer = 0.0;
    let leftSweep = 0.0, rightSweep = 0.0, leftDip = 0.0, rightDip = 0.0, bodyLean = 0.0;
    let hopVel = 0.0, hopOffset = 0.0;
    let lastWakeT = 0.0, prevLeftDipSign = 1, prevRightDipSign = 1, lastOarSplashT = 0.0;

    let bobY = 0.0, bobVel = 0.0;
    let pitch = 0.0, pitchVel = 0.0;
    let roll = 0.0, rollVel = 0.0;

    const boatScale = 1.05;
    const BOAT_WATER_Y_OFFSET = -0.015;
    const seatOffset = [0.0, -0.45, 0.14];
    let hullMinY = 0.0;
    const SOLID_HALF_W = 0.66;
    const SOLID_HALF_L = 0.88;
    const SOLID_DECK_H = 0.52;

    const groupsData = {
        hull: { pivot: [0, 0, 0], buffer: null, count: 0, stowRot: [0, 0, 0], stowOffset: [0, 0, 0] },
        paddle_left: { pivot: [-0.5625, 0.6875, -0.1875], buffer: null, count: 0, stowRot: [0, 1.35, -0.45], stowOffset: [0.24, -0.22, 0.0] },
        paddle_right: { pivot: [0.5625, 0.6875, -0.1875], buffer: null, count: 0, stowRot: [0, -1.35, 0.45], stowOffset: [-0.24, -0.22, 0.0] }
    };

    let bindGroupLayout = null, pipeline = null, sampler = null, boatTexView = null;
    let fallbackDepthTex = null, fallbackDepthView = null, fallbackDepthW = 0, fallbackDepthH = 0;

    const uniformStride = 256;
    const partUniformBuffer = (device && typeof GPUBufferUsage !== "undefined")
        ? device.createBuffer({
            label: "Boat Part Uniforms",
            size: uniformStride * 3,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        })
        : null;
    const partUniformData = new Float32Array(64);
    let bindGroups = [null, null, null];

    function rebuildBindGroups() {
        if (!device || !bindGroupLayout || !sampler || !boatTexView || !partUniformBuffer) return;
        bindGroups = [0, 1, 2].map((i) => device.createBindGroup({
            layout: bindGroupLayout,
            entries: [
                { binding: 0, resource: { buffer: partUniformBuffer, offset: i * uniformStride, size: uniformStride } },
                { binding: 1, resource: sampler },
                { binding: 2, resource: boatTexView }
            ]
        }));
    }

    function uploadVertexGroup(key, verticesArray, pivot, stowData = null) {
        if (!verticesArray || verticesArray.length === 0) return;
        const arr = new Float32Array(verticesArray);
        const buf = device.createBuffer({
            label: "boat_" + key + "_vb",
            size: arr.byteLength,
            usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST
        });
        device.queue.writeBuffer(buf, 0, arr);
        groupsData[key] = {
            pivot: Array.isArray(pivot) && pivot.length === 3 ? pivot : groupsData[key].pivot,
            buffer: buf,
            count: arr.length / 8,
            stowRot: stowData ? stowData.rot : groupsData[key].stowRot,
            stowOffset: stowData ? stowData.offset : groupsData[key].stowOffset
        };
    }

    (async () => {
        if (!device || !format || !partUniformBuffer) return;
        try {
            sampler = device.createSampler({
                magFilter: "nearest",
                minFilter: "linear",
                mipmapFilter: "linear",
                addressModeU: "repeat",
                addressModeV: "repeat"
            });

            boatTexView = makeFallbackWoodTexView(device);

            bindGroupLayout = device.createBindGroupLayout({
                label: "Boat BindGroupLayout",
                entries: [
                    { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: "uniform" } },
                    { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: { type: "filtering" } },
                    { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "float" } }
                ]
            });

            const mod = device.createShaderModule({ label: "Boat Shader (boat.png)", code: BOAT_RASTER_WGSL });
            const comp = await mod.getCompilationInfo();
            const errs = comp.messages.filter((m) => m.type === "error");
            if (errs.length) {
                logLoad("Boat shader error: " + errs.map((m) => "L" + m.lineNum + ": " + m.message).join(" | "), "err");
                return;
            }

            pipeline = await device.createRenderPipelineAsync({
                label: "Boat Pipeline",
                layout: device.createPipelineLayout({ bindGroupLayouts: [bindGroupLayout] }),
                vertex: {
                    module: mod,
                    entryPoint: "vsBoat",
                    buffers: [{
                        arrayStride: 32,
                        attributes: [
                            { shaderLocation: 0, offset: 0, format: "float32x3" },
                            { shaderLocation: 1, offset: 12, format: "float32x3" },
                            { shaderLocation: 2, offset: 24, format: "float32x2" }
                        ]
                    }]
                },
                fragment: { module: mod, entryPoint: "fsBoat", targets: [{ format }] },
                primitive: { topology: "triangle-list", cullMode: "none" },
                depthStencil: { format: "depth24plus", depthWriteEnabled: true, depthCompare: "less" }
            });
            rebuildBindGroups();
        } catch (err) {
            logLoad("Boat pipeline init failed: " + err.message, "err");
            return;
        }

        const texPromise = (async () => {
            const candidates = [
                new URL("../../../textures/entity/boat/boat.png", import.meta.url).href,
                "./assets/textures/entity/boat/boat.png",
                "assets/textures/entity/boat/boat.png",
                "./boat.png"
            ];
            for (const p of candidates) {
                try {
                    const res = await withTimeout(fetch(p), 2500, null);
                    if (!res || !res.ok) continue;
                    const bmp = await withTimeout(createImageBitmap(await res.blob()), 2500, null);
                    if (!bmp) continue;
                    const tex = device.createTexture({
                        label: "boat.png",
                        size: [bmp.width, bmp.height, 1],
                        format: "rgba8unorm",
                        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT
                    });
                    device.queue.copyExternalImageToTexture({ source: bmp }, { texture: tex }, [bmp.width, bmp.height]);
                    bmp.close();
                    boatTexView = tex.createView();
                    texReady = true;
                    rebuildBindGroups();
                    logLoad("Loaded boat texture: " + p, "ok");
                    return;
                } catch {}
            }
            logLoad("boat.png not found (using fallback wood)", "warn");
        })();

        const meshPromise = (async () => {
            const meshCandidates = [
                new URL("./boat_mesh.json", import.meta.url).href,
                "./assets/models/entity/boat/boat_mesh.json",
                "assets/models/entity/boat/boat_mesh.json",
                "./boat_mesh.json"
            ];
            for (const p of meshCandidates) {
                try {
                    const res = await withTimeout(fetch(p), 3000, null);
                    if (!res || !res.ok) continue;
                    const data = await res.json();
                    if (!data || !data.groups) continue;

                    let hullCenterZ = 0.0;
                    const hullBounds = { minX: -0.625, maxX: 0.625, minY: 0.0, maxY: 0.5625, minZ: -1.0, maxZ: 1.0 };

                    const rawHull = data.groups.hull && data.groups.hull.vertices;
                    if (Array.isArray(rawHull) && rawHull.length >= 24) {
                        const symHull = mirrorHullFromLeft(rawHull);
                        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
                        for (let i = 0; i < symHull.length; i += 8) {
                            const x = symHull[i], y = symHull[i + 1], z = symHull[i + 2];
                            if (x < minX) minX = x; if (x > maxX) maxX = x;
                            if (y < minY) minY = y; if (y > maxY) maxY = y;
                            if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
                        }
                        if (Number.isFinite(minY)) hullMinY = minY;
                        if (Number.isFinite(minZ) && Number.isFinite(maxZ)) hullCenterZ = (minZ + maxZ) * 0.5;
                        if (Number.isFinite(minX) && Number.isFinite(maxX)) {
                            hullBounds.minX = minX; hullBounds.maxX = maxX;
                            hullBounds.minY = minY; hullBounds.maxY = maxY;
                            hullBounds.minZ = minZ - hullCenterZ; hullBounds.maxZ = maxZ - hullCenterZ;
                        }
                        uploadVertexGroup("hull", shiftVerticesZ(symHull, -hullCenterZ), [0, 0, 0]);
                    }

                    const leftGrp = data.groups.paddle_left;
                    if (leftGrp && Array.isArray(leftGrp.vertices) && leftGrp.vertices.length >= 24) {
                        const lVerts = shiftVerticesZ(leftGrp.vertices, -hullCenterZ);
                        const rp = Array.isArray(leftGrp.pivot) && leftGrp.pivot.length === 3 ? leftGrp.pivot : [-0.5625, 0.6875, -0.1875];
                        const lPivot = [rp[0], rp[1], rp[2] - hullCenterZ];
                        uploadVertexGroup("paddle_left", lVerts, lPivot, computeStowTransform(lVerts, lPivot, hullBounds, -1));

                        const rVerts = mirrorTrisX(lVerts);
                        const rPivot = [-lPivot[0], lPivot[1], lPivot[2]];
                        uploadVertexGroup("paddle_right", rVerts, rPivot, computeStowTransform(rVerts, rPivot, hullBounds, 1));
                    }

                    meshReady = Boolean(groupsData.hull.buffer);
                    logLoad(
                        "Loaded boat mesh (mirrored L->R): " + p + " (hull:" + groupsData.hull.count +
                        " L:" + groupsData.paddle_left.count + " R:" + groupsData.paddle_right.count + ")",
                        "ok"
                    );
                    return;
                } catch (err) {
                    logLoad("boat_mesh.json error (" + p + "): " + err.message, "warn");
                }
            }
            logLoad("boat_mesh.json not found", "warn");
        })();

        await Promise.all([texPromise, meshPromise]);
    })();

    function ensureFallbackDepthTexture(w, h) {
        if (!device || w <= 0 || h <= 0) return null;
        if (fallbackDepthTex && fallbackDepthW === w && fallbackDepthH === h) return fallbackDepthView;
        if (fallbackDepthTex) fallbackDepthTex.destroy();
        fallbackDepthW = w;
        fallbackDepthH = h;
        fallbackDepthTex = device.createTexture({
            label: "Boat Fallback Depth Buffer",
            size: [w, h, 1],
            format: "depth24plus",
            usage: GPUTextureUsage.RENDER_ATTACHMENT
        });
        fallbackDepthView = fallbackDepthTex.createView();
        return fallbackDepthView;
    }

    function boatCollides(cx, cz) {
        const checkY = Math.floor(WATER_Y - 0.15), topCheckY = Math.floor(WATER_Y + 0.35);
        for (const [ox, oz] of [[0, 0], [0.76, 0], [-0.76, 0], [0, 0.76], [0, -0.76], [0.56, 0.56], [-0.56, 0.56], [0.56, -0.56], [-0.56, -0.56]]) {
            if (isSolidAt(cx + ox, checkY, cz + oz) || isSolidAt(cx + ox, topCheckY, cz + oz)) return true;
        }
        return false;
    }

    function resolvePlayerCollision(px, py, pz, playerRadius = 0.28) {
        if (inBoat) return { x: px, y: py, z: pz, collided: false, onDeck: false };

        const dx = px - bx;
        const dz = pz - bz;
        if (dx * dx + dz * dz > 5.0) return { x: px, y: py, z: pz, collided: false, onDeck: false };

        const deckTopY = by + SOLID_DECK_H;
        const hullBotY = by - 0.28;
        if (py + 1.8 < hullBotY || py > deckTopY + 0.22) {
            return { x: px, y: py, z: pz, collided: false, onDeck: false };
        }

        const c = Math.cos(boatYaw), s = Math.sin(boatYaw);
        const lx = dx * c - dz * s;
        const lz = dx * s + dz * c;

        const hw = SOLID_HALF_W + playerRadius;
        const hl = SOLID_HALF_L + playerRadius;
        const ox = hw - Math.abs(lx);
        const oz = hl - Math.abs(lz);

        if (ox <= 0 || oz <= 0) return { x: px, y: py, z: pz, collided: false, onDeck: false };

        if (py >= deckTopY - 0.24) {
            return { x: px, y: deckTopY, z: pz, collided: true, onDeck: true };
        }

        let nlx = lx, nlz = lz;
        if (ox < oz) nlx = (lx >= 0 ? 1 : -1) * hw;
        else nlz = (lz >= 0 ? 1 : -1) * hl;

        return {
            x: bx + nlx * c + nlz * s,
            y: py,
            z: bz - nlx * s + nlz * c,
            collided: true,
            onDeck: false
        };
    }

    function computeSeatPos() {
        const [ox, oy, oz] = seatOffset;
        const cp = Math.cos(pitch), sp = Math.sin(pitch);
        const cr = Math.cos(roll), sr = Math.sin(roll);
        const rx = ox * cr - oy * sr;
        const ry1 = ox * sr + oy * cr;
        const ry = ry1 * cp - oz * sp;
        const rz = ry1 * sp + oz * cp;

        const s = Math.sin(boatYaw), c = Math.cos(boatYaw);
        return {
            seatX: bx + rx * c + rz * s,
            seatY: by + ry + hopOffset * 0.35,
            seatZ: bz - rx * s + rz * c
        };
    }

    function triggerHop() {
        if (inBoat && hopOffset <= 0.01) hopVel = 3.2;
    }

    function toggleBoard({ px, pz }) {
        if (!inBoat) {
            if (Math.hypot(px - bx, pz - bz) > 4.6) return null;
            inBoat = true;
            driveHoldTimer = 0.0;
            hopVel = 0; hopOffset = 0;
            bobVel -= 0.85;
            spawnRipple?.(bx, bz, 1.35);
            stormAudio?.playWadingStep?.(false);
            const seat = computeSeatPos();
            return { boarded: true, px: seat.seatX, py: seat.seatY, pz: seat.seatZ, vy: 0.0, playerYaw: boatYaw, boatYaw };
        }
        inBoat = false;
        driveHoldTimer = 0.0;
        hopVel = 0; hopOffset = 0;
        bobVel += 0.65;
        let exitX = bx, exitY = WATER_Y + 0.15, exitZ = bz;
        for (const ang of [boatYaw + Math.PI * 0.5, boatYaw - Math.PI * 0.5, boatYaw, boatYaw + Math.PI]) {
            const tx = bx - Math.sin(ang) * 1.65, tz = bz - Math.cos(ang) * 1.65;
            if (isSolidAt(tx, 7.2, tz) && !isSolidAt(tx, 8.2, tz) && !isSolidAt(tx, 9.2, tz)) {
                exitX = tx; exitY = 8.15; exitZ = tz; break;
            }
            if (!isSolidAt(tx, WATER_Y, tz) && !isSolidAt(tx, WATER_Y + 1.0, tz)) {
                exitX = tx; exitY = WATER_Y + 0.1; exitZ = tz;
            }
        }
        spawnRipple?.(bx, bz, 1.15);
        stormAudio?.playSwimThrough?.(false, 0.85);
        return { boarded: false, px: exitX, py: exitY, pz: exitZ, vy: 3.4, playerYaw: boatYaw, boatYaw };
    }

    function update(dt, tSec, { px, pz, moveX, moveY, wantJump = false, wavesEnabled, rainAmount = 0 }) {
        const prevYaw = boatYaw;
        canBoard = !inBoat && Math.hypot(px - bx, pz - bz) < 4.2;

        if (inBoat && wantJump) triggerHop();
        if (hopVel !== 0 || hopOffset > 0) {
            hopOffset += hopVel * dt;
            hopVel -= 14.0 * dt;
            if (hopOffset <= 0) { hopOffset = 0; hopVel = 0; }
        }

        let moveInput = 0.0, turnInput = 0.0;
        if (inBoat) {
            moveInput = Math.max(-1.0, Math.min(1.0, -moveY));
            turnInput = Math.max(-1.0, Math.min(1.0, moveX));
            const drivingInput = Math.abs(moveInput) > 0.05 || Math.abs(turnInput) > 0.05;
            driveHoldTimer = drivingInput ? 2.6 : Math.max(0.0, driveHoldTimer - dt);
        } else {
            driveHoldTimer = 0.0;
        }

        const wantPaddlesOut = inBoat && (driveHoldTimer > 0.0 || Math.abs(speed) > 0.35);
        const targetEquip = wantPaddlesOut ? 1.0 : 0.0;
        paddleEquip = paddleEquip < targetEquip
            ? Math.min(targetEquip, paddleEquip + dt * 1.75)
            : Math.max(targetEquip, paddleEquip - dt * 1.55);

        const grabBell = Math.sin(paddleEquip * Math.PI);
        grabReach = grabBell * 1.25;

        const ready = Math.max(0.0, (paddleEquip - 0.50) / 0.50);
        if (inBoat) {
            turnVel += (-turnInput * 2.1 * ready - turnVel) * (1 - Math.exp(-8.5 * dt));
            boatYaw += turnVel * dt;
            const targetSpeed = (moveInput >= 0 ? moveInput * 5.4 : moveInput * 2.4) * ready;
            speed += (targetSpeed - speed) * (1 - Math.exp(-(Math.abs(moveInput) > 0.05 ? 3.8 : 2.2) * dt));
        } else {
            turnVel *= Math.exp(-5.0 * dt);
            speed *= Math.exp(-2.6 * dt);
        }

        const fwdX = -Math.sin(boatYaw), fwdZ = -Math.cos(boatYaw);
        const nextX = bx + fwdX * speed * dt;
        if (!boatCollides(nextX, bz)) bx = Math.max(6, Math.min(WX - 6, nextX)); else speed *= -0.18;
        const nextZ = bz + fwdZ * speed * dt;
        if (!boatCollides(bx, nextZ)) bz = Math.max(6, Math.min(WZ - 6, nextZ)); else speed *= -0.18;

        const rightX = Math.cos(boatYaw), rightZ = -Math.sin(boatYaw);
        const sampleL = 0.78, sampleW = 0.54;
        const hBow = sampleBoatWaveHeight(bx + fwdX * sampleL, bz + fwdZ * sampleL, tSec, wavesEnabled, rainAmount);
        const hStern = sampleBoatWaveHeight(bx - fwdX * sampleL, bz - fwdZ * sampleL, tSec, wavesEnabled, rainAmount);
        const hPort = sampleBoatWaveHeight(bx - rightX * sampleW, bz - rightZ * sampleW, tSec, wavesEnabled, rainAmount);
        const hStbd = sampleBoatWaveHeight(bx + rightX * sampleW, bz + rightZ * sampleW, tSec, wavesEnabled, rainAmount);

        const targetHeave = (hBow + hStern + hPort + hStbd) * 0.25;
        const speedLiftPitch = Math.max(-0.08, Math.min(0.11, speed * 0.015));
        const targetPitch = Math.max(-0.24, Math.min(0.24, Math.atan2(hBow - hStern, sampleL * 2.0) * 1.45 - speedLiftPitch));
        const turnBank = Math.max(-0.14, Math.min(0.14, turnVel * 0.065));
        const targetRoll = Math.max(-0.26, Math.min(0.26, Math.atan2(hPort - hStbd, sampleW * 2.0) * 1.55 + turnBank));

        const sDt = Math.min(dt, 0.04);
        bobVel += ((targetHeave - bobY) * 28.0 - bobVel * 6.5) * sDt;
        bobY += bobVel * sDt;
        pitchVel += ((targetPitch - pitch) * 24.0 - pitchVel * 6.0) * sDt;
        pitch += pitchVel * sDt;
        rollVel += ((targetRoll - roll) * 22.0 - rollVel * 5.8) * sDt;
        roll += rollVel * sDt;

        const loadSink = inBoat ? -0.02 : 0.0;
        by = WATER_Y + BOAT_WATER_Y_OFFSET + loadSink + bobY;

        const rowingIntensity = inBoat ? Math.min(1.0, Math.hypot(moveInput, turnInput * 0.9) + Math.min(1.0, Math.abs(speed) / 3.0)) : 0.0;
        const grabLeanTarget = inBoat ? -grabBell * 0.28 : 0.0;

        if (rowingIntensity > 0.08 && ready > 0.1) {
            rowPhase += dt * (6.2 + rowingIntensity * 3.2) * (moveInput < -0.15 ? -1.0 : 1.0);
            const lPow = Math.max(-0.9, Math.min(1.25, (Math.abs(moveInput) > 0.08 ? 1.0 : 0.0) + turnInput * 1.05));
            const rPow = Math.max(-0.9, Math.min(1.25, (Math.abs(moveInput) > 0.08 ? 1.0 : 0.0) - turnInput * 1.05));
            const stroke = Math.sin(rowPhase), lift = Math.max(0, Math.cos(rowPhase));
            leftSweep += (stroke * 0.68 * lPow * ready - leftSweep) * (1 - Math.exp(-18 * dt));
            rightSweep += (stroke * 0.68 * rPow * ready - rightSweep) * (1 - Math.exp(-18 * dt));
            leftDip += (lift * 0.35 * Math.abs(lPow) * ready - leftDip) * (1 - Math.exp(-18 * dt));
            rightDip += (lift * 0.35 * Math.abs(rPow) * ready - rightDip) * (1 - Math.exp(-18 * dt));
            bodyLean += ((grabLeanTarget + stroke * 0.12 * rowingIntensity * ready) - bodyLean) * (1 - Math.exp(-14 * dt));

            const lSign = lift > 0.25 ? 1 : -1, rSign = lift > 0.25 ? 1 : -1;
            if ((lSign > 0 && prevLeftDipSign < 0) || (rSign > 0 && prevRightDipSign < 0)) {
                if (tSec - lastOarSplashT > 0.22) {
                    if (Math.abs(lPow) > 0.2) spawnRipple?.(bx - rightX * 1.30, bz - rightZ * 1.30, 1.05);
                    if (Math.abs(rPow) > 0.2) spawnRipple?.(bx + rightX * 1.30, bz + rightZ * 1.30, 1.05);
                    stormAudio?.playSwimThrough?.(false, 0.72);
                    lastOarSplashT = tSec;
                }
            }
            prevLeftDipSign = lSign; prevRightDipSign = rSign;
        } else {
            leftSweep *= Math.exp(-10 * dt);
            rightSweep *= Math.exp(-10 * dt);
            leftDip *= Math.exp(-10 * dt);
            rightDip *= Math.exp(-10 * dt);
            bodyLean += (grabLeanTarget - bodyLean) * (1 - Math.exp(-12 * dt));
        }

        if (Math.abs(speed) > 0.35 && tSec - lastWakeT > 0.16) {
            spawnRipple?.(bx - fwdX * 1.05 - rightX * 0.32, bz - fwdZ * 1.05 - rightZ * 0.32, Math.min(1.35, 0.55 + Math.abs(speed) * 0.2));
            spawnRipple?.(bx - fwdX * 1.05 + rightX * 0.32, bz - fwdZ * 1.05 + rightZ * 0.32, Math.min(1.35, 0.55 + Math.abs(speed) * 0.2));
            lastWakeT = tSec;
        }

        const seat = computeSeatPos();
        return {
            bx, by: by + hopOffset * 0.35, bz, boatYaw, pitch, roll, paddleEquip, rowPhase,
            leftSweep, rightSweep, leftDip, rightDip,
            inBoat, canBoard, bodyLean, grabReach,
            hideWgslBoat: meshReady ? 1 : 0,
            meshReady, texReady,
            seatX: seat.seatX, seatY: seat.seatY, seatZ: seat.seatZ,
            turnDelta: boatYaw - prevYaw, speed
        };
    }

    function renderRasterPass(encoder, colorView, width, height, {
        cam, boatInfo, rainAmount, unifiedFill, flash, bolt, stormDark, wetness, depthView, tSec = 0
    }) {
        if (!meshReady || !pipeline || !partUniformBuffer || !bindGroups[0] || !groupsData.hull.buffer) return;
        const dView = depthView || ensureFallbackDepthTexture(width, height);
        if (!dView) return;

        const aspect = width / Math.max(1, height);
        const fov = 2 * Math.atan(1.0 / 1.15);
        const proj = mat4Perspective(fov, aspect, 0.1, 240.0);
        const fx = -Math.sin(cam.lookYaw) * Math.cos(cam.lookPitch);
        const fy = -Math.sin(cam.lookPitch);
        const fz = -Math.cos(cam.lookYaw) * Math.cos(cam.lookPitch);
        const view = mat4LookAt(cam.x, cam.y, cam.z, cam.x + fx, cam.y + fy, cam.z + fz);
        const viewProj = mat4Multiply(proj, view);

        const drawY = boatInfo.by - hullMinY * boatScale;

        let rootModel = mat4Identity();
        rootModel = mat4Multiply(rootModel, mat4Translate(boatInfo.bx, drawY, boatInfo.bz));
        rootModel = mat4Multiply(rootModel, mat4RotY(boatInfo.boatYaw));
        rootModel = mat4Multiply(rootModel, mat4RotX(boatInfo.pitch || 0));
        rootModel = mat4Multiply(rootModel, mat4RotZ(boatInfo.roll || 0));
        rootModel = mat4Multiply(rootModel, mat4Scale(boatScale, boatScale, boatScale));

        const equip = boatInfo.paddleEquip ?? 0.0;
        const partModels = [
            rootModel,
            buildPaddleModel(rootModel, groupsData.paddle_left, boatInfo.leftDip * 0.65, boatInfo.leftSweep * 0.85, 0, equip),
            buildPaddleModel(rootModel, groupsData.paddle_right, boatInfo.rightDip * 0.65, -boatInfo.rightSweep * 0.85, 0, equip)
        ];

        const underCam = cam.y < WATER_Y ? 1.0 : 0.0;
        for (let i = 0; i < 3; i++) {
            partUniformData.set(viewProj, 0);
            partUniformData.set(partModels[i], 16);
            partUniformData[32] = cam.x;
            partUniformData[33] = cam.y;
            partUniformData[34] = cam.z;
            partUniformData[35] = tSec;
            partUniformData[36] = -0.24;
            partUniformData[37] = 0.54;
            partUniformData[38] = -0.806;
            partUniformData[39] = 0;
            partUniformData[40] = rainAmount;
            partUniformData[41] = unifiedFill;
            partUniformData[42] = flash;
            partUniformData[43] = bolt;
            partUniformData[44] = WATER_Y;
            partUniformData[45] = wetness;
            partUniformData[46] = stormDark;
            partUniformData[47] = underCam;
            device.queue.writeBuffer(partUniformBuffer, i * uniformStride, partUniformData);
        }

        const pass = encoder.beginRenderPass({
            colorAttachments: [{ view: colorView, loadOp: "load", storeOp: "store" }],
            depthStencilAttachment: {
                view: dView,
                depthClearValue: depthView ? undefined : 1.0,
                depthLoadOp: depthView ? "load" : "clear",
                depthStoreOp: "store"
            }
        });
        pass.setPipeline(pipeline);

        for (const { grp, bg } of [
            { grp: groupsData.hull, bg: bindGroups[0] },
            { grp: groupsData.paddle_left, bg: bindGroups[1] },
            { grp: groupsData.paddle_right, bg: bindGroups[2] }
        ]) {
            if (!grp.buffer || grp.count === 0 || !bg) continue;
            pass.setBindGroup(0, bg);
            pass.setVertexBuffer(0, grp.buffer);
            pass.draw(grp.count);
        }
        pass.end();
    }

    function resize() {}

    return {
        update,
        toggleBoard,
        resolvePlayerCollision,
        renderRasterPass,
        getRenderState: () => ({
            bx, by, bz, boatYaw, pitch, roll, speed, inBoat, canBoard, paddleEquip,
            hideWgslBoat: meshReady ? 1 : 0, meshReady, texReady
        }),
        resize
    };
}
