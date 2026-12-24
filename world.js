// world.js — 128x32x128 voxel world generator, collision queries & WGSL world/DDA helpers

export const WX = 128;
export const WY = 32;
export const WZ = 128;
export const WATER_Y = 7.940;

export function wrapAngle(a) {
    a = (a + Math.PI) % (Math.PI * 2);
    if (a < 0) a += Math.PI * 2;
    return a - Math.PI;
}

export function hash2D(x, z) {
    const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
    return n - Math.floor(n);
}

export function createWorldSystem() {
    const voxels = new Uint8Array(WX * WY * WZ);
    const topY = new Uint8Array(WX * WZ);

    function idx(x, y, z) {
        return x + WX * (z + WZ * y);
    }

    // Build island, lake basin, podzol/grass shores & farmland pad
    for (let z = 0; z < WZ; z++) {
        for (let x = 0; x < WX; x++) {
            const dx = (x - 64) / 38;
            const dz = (z - 64) / 38;
            const dist = Math.hypot(dx, dz);
            const hNoise = (hash2D(x, z) - 0.5) * 1.4;
            let height = Math.round(10.5 - dist * 5.2 + hNoise);

            // Central lake basin
            const lakeDist = Math.hypot((x - 68) / 14, (z - 69) / 16);
            if (lakeDist < 1.0) {
                height = Math.min(height, Math.round(4.5 + lakeDist * 2.5));
            }

            // Farmland plot on the right shore
            const isFarm = x >= 76 && x <= 87 && z >= 62 && z <= 75;
            if (isFarm) height = 8;

            height = Math.max(2, Math.min(WY - 2, height));
            topY[x + WX * z] = height;

            for (let y = 0; y <= height; y++) {
                let mat = 1; // stone
                if (y === 0) mat = 1;
                else if (isFarm && y === height) mat = 2; // farmland
                else if (y === height && height <= 8) mat = 5; // podzol/shore soil
                else if (y === height) mat = 3; // grass
                else if (y >= height - 2) mat = 4; // dirt
                voxels[idx(x, y, z)] = mat;
            }
        }
    }

    function getBlock(x, y, z) {
        const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
        if (ix < 0 || ix >= WX || iy < 0 || iy >= WY || iz < 0 || iz >= WZ) return 0;
        return voxels[idx(ix, iy, iz)];
    }

    function isSolidAt(x, y, z) {
        return getBlock(x, y, z) !== 0;
    }

    function collidesPlayer(x, y, z) {
        const r = 0.26;
        const offsets = [
            [-r, -r], [r, -r], [-r, r], [r, r]
        ];
        for (const [ox, oz] of offsets) {
            if (isSolidAt(x + ox, y + 0.05, z + oz) || isSolidAt(x + ox, y + 1.25, z + oz)) {
                return true;
            }
        }
        return false;
    }

    const WORLD_WGSL_CODE = /* wgsl */ `
const WX: i32 = 128;
const WY: i32 = 32;
const WZ: i32 = 128;
const WATER_Y: f32 = ${WATER_Y.toFixed(3)};
const SUN_DIR: vec3<f32> = vec3<f32>(-0.24, 0.54, -0.806);

struct Uniforms {
    camPos: vec4<f32>,      // xyz=pos, w=firstPersonFlag
    camAngles: vec4<f32>,   // x=yaw, y=pitch, z=quality, w=rippleCount
    playerPos: vec4<f32>,   // xyz=pos, w=bodyYaw
    playerAnim: vec4<f32>,  // x=walkPhase, y=walkSpeed, z=headRelYaw, w=headPitch
    boatPos: vec4<f32>,     // xyz=pos, w=boatYaw
    boatRot: vec4<f32>,     // x=pitch, y=roll, z=paddleEquip, w=hideWgslBoat
    boatState: vec4<f32>,   // x=inBoat, y=bodyLean, z=grabReach, w=unused
    boatRow: vec4<f32>,     // x=leftSweep, y=rightSweep, z=leftDip, w=rightDip
    weather: vec4<f32>,     // x=rain, y=fill, z=flash, w=bolt
    boltData: vec4<f32>,    // x=azimuth, y=seed, z=stormDark, w=age
    wetData: vec4<f32>,     // x=wetness, y=runoff, z=time, w=waves
    ripples: array<vec4<f32>, 24>,
};

@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var texSampler: sampler;
@group(0) @binding(2) var texArray: texture_2d_array<f32>;

struct HitInfo {
    hit: bool,
    dist: f32,
    normal: vec3<f32>,
    hitPos: vec3<f32>,
    mat: u32,
    puddleT: f32,
    flowDir: vec2<f32>,
};

struct SteveHit {
    hit: bool,
    dist: f32,
    normal: vec3<f32>,
    color: vec3<f32>,
    hitPos: vec3<f32>,
    matId: u32,
    uv: vec2<f32>,
};

fn hash11(p: f32) -> f32 {
    let h = fract(sin(p * 127.1) * 43758.5453123);
    return h;
}

fn hash21(p: vec2<f32>) -> f32 {
    let h = dot(p, vec2<f32>(127.1, 311.7));
    return fract(sin(h) * 43758.5453123);
}

fn noise2(p: vec2<f32>) -> f32 {
    let i = floor(p);
    let f = fract(p);
    let s = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    let a = hash21(i);
    let b = hash21(i + vec2<f32>(1.0, 0.0));
    let c = hash21(i + vec2<f32>(0.0, 1.0));
    let d = hash21(i + vec2<f32>(1.0, 1.0));
    return mix(mix(a, b, s.x), mix(c, d, s.x), s.y);
}

fn rot2(v: vec2<f32>, a: f32) -> vec2<f32> {
    let c = cos(a);
    let s = sin(a);
    return vec2<f32>(v.x * c - v.y * s, v.x * s + v.y * c);
}

fn rotX(v: vec3<f32>, a: f32) -> vec3<f32> {
    let c = cos(a);
    let s = sin(a);
    return vec3<f32>(v.x, v.y * c - v.z * s, v.y * s + v.z * c);
}

fn rotY(v: vec3<f32>, a: f32) -> vec3<f32> {
    let c = cos(a);
    let s = sin(a);
    return vec3<f32>(v.x * c + v.z * s, v.y, -v.x * s + v.z * c);
}

fn rotZ(v: vec3<f32>, a: f32) -> vec3<f32> {
    let c = cos(a);
    let s = sin(a);
    return vec3<f32>(v.x * c - v.y * s, v.x * s + v.y * c, v.z);
}

fn hitsBound(ro: vec3<f32>, rd: vec3<f32>, bMin: vec3<f32>, bMax: vec3<f32>) -> bool {
    let inv = 1.0 / select(rd, vec3<f32>(1e-5), abs(rd) < vec3<f32>(1e-5));
    let t0 = (bMin - ro) * inv;
    let t1 = (bMax - ro) * inv;
    let tmin = max(max(min(t0.x, t1.x), min(t0.y, t1.y)), min(t0.z, t1.z));
    let tmax = min(min(max(t0.x, t1.x), max(t0.y, t1.y)), max(t0.z, t1.z));
    return tmax >= max(tmin, 0.0);
}

fn intersectBox(ro: vec3<f32>, rd: vec3<f32>, bMin: vec3<f32>, bMax: vec3<f32>) -> vec4<f32> {
    let inv = 1.0 / select(rd, vec3<f32>(1e-5), abs(rd) < vec3<f32>(1e-5));
    let t0 = (bMin - ro) * inv;
    let t1 = (bMax - ro) * inv;
    let tminV = min(t0, t1);
    let tmaxV = max(t0, t1);
    let tmin = max(max(tminV.x, tminV.y), tminV.z);
    let tmax = min(min(tmaxV.x, tmaxV.y), tmaxV.z);
    if (tmax < max(tmin, 0.001)) {
        return vec4<f32>(-1.0, 0.0, 1.0, 0.0);
    }
    var n = vec3<f32>(0.0, 1.0, 0.0);
    if (tminV.x >= tminV.y && tminV.x >= tminV.z) {
        n = vec3<f32>(-sign(rd.x), 0.0, 0.0);
    } else if (tminV.y >= tminV.x && tminV.y >= tminV.z) {
        n = vec3<f32>(0.0, -sign(rd.y), 0.0);
    } else {
        n = vec3<f32>(0.0, 0.0, -sign(rd.z));
    }
    return vec4<f32>(tmin, n);
}

fn srgbToLinear(c: vec3<f32>) -> vec3<f32> {
    return pow(max(c, vec3<f32>(0.0001)), vec3<f32>(2.2));
}

fn sampleTexRGBA(uv: vec2<f32>, layer: i32, dist: f32, uvScale: f32) -> vec4<f32> {
    let lod = clamp(log2(max(dist * uvScale * 0.5, 1.0)), 0.0, 5.0);
    return textureSampleLevel(texArray, texSampler, fract(uv), layer, lod);
}

fn worldHash(x: i32, z: i32) -> f32 {
    return fract(sin(f32(x) * 127.1 + f32(z) * 311.7) * 43758.5453123);
}

fn getTopY(x: i32, z: i32) -> i32 {
    let cx = clamp(x, 0, WX - 1);
    let cz = clamp(z, 0, WZ - 1);
    let dx = f32(cx - 64) / 38.0;
    let dz = f32(cz - 64) / 38.0;
    let dist = sqrt(dx * dx + dz * dz);
    var h = i32(round(10.5 - dist * 5.2 + (worldHash(cx, cz) - 0.5) * 1.4));
    let lakeDist = sqrt(pow(f32(cx - 68) / 14.0, 2.0) + pow(f32(cz - 69) / 16.0, 2.0));
    if (lakeDist < 1.0) {
        h = min(h, i32(round(4.5 + lakeDist * 2.5)));
    }
    if (cx >= 76 && cx <= 87 && cz >= 62 && cz <= 75) {
        h = 8;
    }
    return clamp(h, 2, WY - 2);
}

fn getBlock(p: vec3<i32>) -> u32 {
    if (p.x < 0 || p.x >= WX || p.y < 0 || p.y >= WY || p.z < 0 || p.z >= WZ) {
        return 0u;
    }
    let top = getTopY(p.x, p.z);
    if (p.y > top) { return 0u; }
    if (p.y == 0) { return 1u; }
    if (p.x >= 76 && p.x <= 87 && p.z >= 62 && p.z <= 75 && p.y == top) { return 2u; }
    if (p.y == top && top <= 8) { return 5u; }
    if (p.y == top) { return 3u; }
    if (p.y >= top - 2) { return 4u; }
    return 1u;
}

fn traceVoxelsFast(ro: vec3<f32>, rd: vec3<f32>, maxSteps: i32) -> HitInfo {
    var hit: HitInfo;
    hit.hit = false;
    hit.dist = 1e6;
    hit.normal = vec3<f32>(0.0, 1.0, 0.0);
    hit.hitPos = ro;
    hit.mat = 0u;
    hit.puddleT = -1.0;
    hit.flowDir = vec2<f32>(0.0);

    var mapPos = vec3<i32>(floor(ro));
    let deltaDist = abs(1.0 / select(rd, vec3<f32>(1e-5), abs(rd) < vec3<f32>(1e-5)));
    let stepDir = vec3<i32>(sign(rd));
    var sideDist = (select(vec3<f32>(mapPos) + 1.0 - ro, ro - vec3<f32>(mapPos), rd < vec3<f32>(0.0))) * deltaDist;
    var mask = vec3<f32>(0.0);
    var t = 0.0;

    for (var i = 0; i < 64; i++) {
        if (i >= maxSteps) { break; }
        let mat = getBlock(mapPos);
        if (mat != 0u) {
            hit.hit = true;
            hit.dist = max(t, 0.01);
            hit.normal = -mask * vec3<f32>(stepDir);
            hit.hitPos = ro + rd * hit.dist;
            hit.mat = mat;
            return hit;
        }
        if (sideDist.x < sideDist.y) {
            if (sideDist.x < sideDist.z) {
                t = sideDist.x;
                sideDist.x = sideDist.x + deltaDist.x;
                mapPos.x = mapPos.x + stepDir.x;
                mask = vec3<f32>(1.0, 0.0, 0.0);
            } else {
                t = sideDist.z;
                sideDist.z = sideDist.z + deltaDist.z;
                mapPos.z = mapPos.z + stepDir.z;
                mask = vec3<f32>(0.0, 0.0, 1.0);
            }
        } else {
            if (sideDist.y < sideDist.z) {
                t = sideDist.y;
                sideDist.y = sideDist.y + deltaDist.y;
                mapPos.y = mapPos.y + stepDir.y;
                mask = vec3<f32>(0.0, 1.0, 0.0);
            } else {
                t = sideDist.z;
                sideDist.z = sideDist.z + deltaDist.z;
                mapPos.z = mapPos.z + stepDir.z;
                mask = vec3<f32>(0.0, 0.0, 1.0);
            }
        }
        if (t > 96.0) { break; }
    }
    return hit;
}

fn traceShadow(orig: vec3<f32>, dir: vec3<f32>, allowWater: bool) -> f32 {
    let sh = traceVoxelsFast(orig + dir * 0.04, dir, 24);
    if (sh.hit && sh.dist < 28.0) {
        if (!allowWater || sh.hitPos.y < WATER_Y - 0.15) {
            return 0.28;
        }
    }
    return 1.0;
}

fn entityContactAO(pos: vec3<f32>) -> f32 {
    let toB = pos.xz - u.boatPos.xz;
    let boatAO = 1.0 - 0.28 * exp(-dot(toB, toB) * 1.35) * (1.0 - u.boatRot.w * 0.0);
    return clamp(boatAO, 0.62, 1.0);
}
`;

    return {
        WX,
        WY,
        WZ,
        WATER_Y,
        voxels,
        topY,
        getBlock,
        isSolidAt,
        collidesPlayer,
        WORLD_WGSL_CODE
    };
}
