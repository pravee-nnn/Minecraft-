// @ts-nocheck
// main.js - Optimized WebGPU engine: DRS (Dynamic Resolution Scaling), Anisotropic sharp distance, rayNearSteve fix

import {
    WX, WZ, WATER_Y, MAX_RIPPLES,
    withTimeout, isSolidAt, collidesPlayer, buildVoxelWorld
} from "./world.js";
import { StormWaterAudioEngine } from "./audio.js";
import { buildTextureArray } from "./textures.js";
import { ENVIRONMENT_WGSL_CODE, createEnvironmentSystem } from "./environment.js";
import { TERRAIN_WGSL_CODE } from "./terrain.js";
import { WATER_WGSL_CODE, createWaterSystem } from "./water.js";
import { STEVE_WGSL_CODE, createSteveSystem } from "./assets/models/entity/steve/steve.js";
import { createControls } from "./controls.js";

const canvas = document.getElementById("canvas");
const loading = document.getElementById("loading");
const fpsElement = document.getElementById("fps");
const texStatus = document.getElementById("texStatus");
const audioStatus = document.getElementById("audioStatus");
const weatherStatus = document.getElementById("weatherStatus");
const thunderBtn = document.getElementById("thunderBtn");

const logLoad = (msg, type = "info") => {
    if (window.__logLoad) window.__logLoad(msg, type);
};

const FALLBACK_BOAT_WGSL = /* wgsl */ `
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

function createFallbackBoatSystem({ WATER_Y, WX, WZ, startX = 69.2, startZ = 69.5, startYaw = 1.55, isSolidAt, spawnRipple, stormAudio }) {
    let bx = startX, by = WATER_Y - 0.02, bz = startZ, boatYaw = startYaw, speed = 0, turnVel = 0, inBoat = false;
    function seat() {
        return {
            seatX: bx + Math.sin(boatYaw) * 0.12,
            seatY: by + 0.36,
            seatZ: bz + Math.cos(boatYaw) * 0.12
        };
    }
    return {
        update(dt, tSec, { px, pz, moveX, moveY }) {
            const prevYaw = boatYaw;
            if (inBoat) {
                const mF = Math.max(-1, Math.min(1, -moveY));
                const mT = Math.max(-1, Math.min(1, moveX));
                turnVel += (-mT * 1.95 - turnVel) * (1 - Math.exp(-7.5 * dt));
                boatYaw += turnVel * dt;
                speed += (mF * (mF >= 0 ? 5.4 : 2.4) - speed) * (1 - Math.exp(-3.0 * dt));
            } else {
                turnVel *= Math.exp(-5 * dt);
                speed *= Math.exp(-2.6 * dt);
            }
            const fx = -Math.sin(boatYaw), fz = -Math.cos(boatYaw);
            const nx = bx + fx * speed * dt, nz = bz + fz * speed * dt;
            if (!isSolidAt(nx, WATER_Y - 0.15, bz)) bx = Math.max(6, Math.min(WX - 6, nx));
            if (!isSolidAt(bx, WATER_Y - 0.15, nz)) bz = Math.max(6, Math.min(WZ - 6, nz));
            by = WATER_Y - 0.02 + Math.sin(tSec * 1.6) * 0.03;
            const s = seat();
            return {
                bx, by, bz, boatYaw, pitch: 0, roll: 0,
                paddleEquip: inBoat ? 1 : 0, rowPhase: tSec * 5,
                leftSweep: 0, rightSweep: 0, leftDip: 0, rightDip: 0,
                inBoat,
                canBoard: !inBoat && Math.hypot(px - bx, pz - bz) < 4.2,
                bodyLean: 0, grabReach: 0, hideWgslBoat: 0,
                meshReady: false, texReady: false,
                seatX: s.seatX, seatY: s.seatY, seatZ: s.seatZ,
                turnDelta: boatYaw - prevYaw, speed
            };
        },
        resolvePlayerCollision(px, py, pz) {
            return { x: px, y: py, z: pz, collided: false, onDeck: false };
        },
        toggleBoard({ px, pz }) {
            if (!inBoat) {
                if (Math.hypot(px - bx, pz - bz) > 4.6) return null;
                inBoat = true;
                spawnRipple?.(bx, bz, 1.25);
                stormAudio?.playWadingStep?.(false);
                const s = seat();
                return { boarded: true, px: s.seatX, py: s.seatY, pz: s.seatZ, vy: 0, playerYaw: boatYaw, boatYaw };
            }
            inBoat = false;
            spawnRipple?.(bx, bz, 1.1);
            return {
                boarded: false,
                px: bx - Math.sin(boatYaw) * 1.5,
                py: WATER_Y + 0.15,
                pz: bz - Math.cos(boatYaw) * 1.5,
                vy: 3.4,
                playerYaw: boatYaw,
                boatYaw
            };
        },
        renderRasterPass() {},
        getRenderState() {
            return {
                bx, by, bz, boatYaw, speed, inBoat, canBoard: false,
                paddleEquip: inBoat ? 1 : 0, hideWgslBoat: 0,
                meshReady: false, texReady: false
            };
        },
        resize() {}
    };
}

function buildCombinedShader(boatWgsl) {
    return /* wgsl */ `
struct Uniforms {
    resolution: vec2<f32>, time: f32, waves: f32,
    camPos: vec4<f32>, camAngles: vec4<f32>, playerPos: vec4<f32>, playerAnim: vec4<f32>,
    weather: vec4<f32>, boltData: vec4<f32>, wetData: vec4<f32>,
    boatPos: vec4<f32>, boatRot: vec4<f32>, boatRow: vec4<f32>, boatState: vec4<f32>,
    ripples: array<vec4<f32>, 24>,
};
@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var<storage, read> worldData: array<u32>;
@group(0) @binding(2) var texSampler: sampler;
@group(0) @binding(3) var texArray: texture_2d_array<f32>;
@group(0) @binding(4) var<storage, read> topYData: array<u32>;

struct VertexOut { @builtin(position) position: vec4<f32> };
struct FragOut {
    @location(0) color: vec4<f32>,
    @builtin(frag_depth) depth: f32,
};
struct HitInfo {
    hit: bool, dist: f32, blockPos: vec3<i32>, normal: vec3<f32>,
    blockId: u32, hitPos: vec3<f32>, isDisp: bool, isPuddle: bool, puddleT: f32, flowDir: vec2<f32>
};
struct SteveHit {
    hit: bool, dist: f32, normal: vec3<f32>, color: vec3<f32>,
    hitPos: vec3<f32>, matId: u32, uv: vec2<f32>
};

const WX: i32 = 128; const WY: i32 = 32; const WZ: i32 = 128;
const WATER_Y: f32 = 7.940;
const FARM_DISP: f32 = 0.185; const FARM_MIP: f32 = 2.40; const FARM_POW: f32 = 0.50;
const FARM_NORM: f32 = 1.15; const FARM_AO: f32 = 1.45; const FARM_UV_SCALE: f32 = 0.65;
const SUN_DIR: vec3<f32> = vec3<f32>(-0.24, 0.54, -0.806);

@vertex fn vertexMain(@builtin(vertex_index) idx: u32) -> VertexOut {
    var p = array<vec2<f32>, 3>(vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0), vec2<f32>(-1.0, 3.0));
    var o: VertexOut; o.position = vec4<f32>(p[idx], 0.0, 1.0); return o;
}

fn getBlock(p: vec3<i32>) -> u32 {
    if (p.x < 0 || p.x >= WX || p.y < 0 || p.y >= WY || p.z < 0 || p.z >= WZ) { return 0u; }
    let i = u32(p.x + p.z * WX + p.y * WX * WZ);
    return (worldData[i >> 2u] >> ((i & 3u) * 8u)) & 255u;
}
fn getTopY(x: i32, z: i32) -> i32 {
    if (x < 0 || x >= WX || z < 0 || z >= WZ) { return 0; }
    let i = u32(x + z * WX);
    return i32((topYData[i >> 2u] >> ((i & 3u) * 8u)) & 255u);
}
fn hash11(p: f32) -> f32 {
    var x = fract(p * 0.1031);
    x = x * (x + 33.33);
    x = x * (x + x);
    return fract(x);
}
fn hash21(p: vec2<f32>) -> f32 {
    var q = fract(vec3<f32>(p.x, p.y, p.x) * 0.1031);
    q = q + dot(q, q.yzx + vec3<f32>(33.33));
    return fract((q.x + q.y) * q.z);
}
fn noise2(p: vec2<f32>) -> f32 {
    let i = floor(p); let f = fract(p);
    let s = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(
        mix(hash21(i), hash21(i + vec2<f32>(1.0, 0.0)), s.x),
        mix(hash21(i + vec2<f32>(0.0, 1.0)), hash21(i + vec2<f32>(1.0, 1.0)), s.x),
        s.y
    );
}
fn rotY(v: vec3<f32>, a: f32) -> vec3<f32> {
    let c = cos(a); let s = sin(a);
    return vec3<f32>(v.x * c + v.z * s, v.y, -v.x * s + v.z * c);
}
fn rotX(v: vec3<f32>, a: f32) -> vec3<f32> {
    let c = cos(a); let s = sin(a);
    return vec3<f32>(v.x, v.y * c - v.z * s, v.y * s + v.z * c);
}
fn rotZ(v: vec3<f32>, a: f32) -> vec3<f32> {
    let c = cos(a); let s = sin(a);
    return vec3<f32>(v.x * c - v.y * s, v.x * s + v.y * c, v.z);
}
fn rot2(p: vec2<f32>, a: f32) -> vec2<f32> {
    let c = cos(a); let s = sin(a);
    return vec2<f32>(p.x * c - p.y * s, p.x * s + p.y * c);
}
fn srgbToLinear(c: vec3<f32>) -> vec3<f32> {
    return pow(max(c, vec3<f32>(0.0)), vec3<f32>(2.2));
}
// Gentler mip curve + max mip 3.2 keeps far terrain sharp instead of blurry
fn sampleTexRGBA(uv: vec2<f32>, layer: i32, dist: f32, uvScale: f32) -> vec4<f32> {
    let mip = clamp(log2(max(dist * 0.11 * uvScale, 1.0)), 0.0, 3.2);
    return textureSampleLevel(texArray, texSampler, uv, layer, mip);
}
fn hitsBound(ro: vec3<f32>, rd: vec3<f32>, bMin: vec3<f32>, bMax: vec3<f32>) -> bool {
    let sRd = select(rd, vec3<f32>(1e-6), abs(rd) < vec3<f32>(1e-6));
    let inv = 1.0 / sRd; let t0 = (bMin - ro) * inv; let t1 = (bMax - ro) * inv;
    let lo = min(t0, t1); let hi = max(t0, t1);
    return min(min(hi.x, hi.y), hi.z) >= max(max(max(lo.x, lo.y), lo.z), 0.0);
}
fn rayNearSteve(ro: vec3<f32>, rd: vec3<f32>) -> bool {
    let sp = u.playerPos.xyz + vec3<f32>(0.0, 1.0, 0.0);
    let oc = ro - sp;
    let b = dot(oc, rd);
    let c = dot(oc, oc) - 2.25;
    return c < 0.0 || (b < 0.0 && (b * b - c) > 0.0);
}
fn intersectBox(ro: vec3<f32>, rd: vec3<f32>, bMin: vec3<f32>, bMax: vec3<f32>) -> vec4<f32> {
    let sRd = select(rd, vec3<f32>(1e-6), abs(rd) < vec3<f32>(1e-6));
    let inv = 1.0 / sRd; let t0 = (bMin - ro) * inv; let t1 = (bMax - ro) * inv;
    let tS = min(t0, t1); let tB = max(t0, t1);
    let tN = max(max(tS.x, tS.y), tS.z); let tF = min(min(tB.x, tB.y), tB.z);
    if (tF < max(tN, 0.0)) { return vec4<f32>(-1.0, 0.0, 0.0, 0.0); }
    if (tN >= 0.0) {
        var n = vec3<f32>(0.0);
        if (tN == tS.x) { n.x = -sign(sRd.x); }
        else if (tN == tS.y) { n.y = -sign(sRd.y); }
        else { n.z = -sign(sRd.z); }
        return vec4<f32>(tN, n.x, n.y, n.z);
    }
    if (tF > 0.005) {
        let sn = normalize(vec3<f32>(-sRd.x, 0.35, -sRd.z));
        return vec4<f32>(0.001, sn.x, sn.y, sn.z);
    }
    return vec4<f32>(-1.0, 0.0, 0.0, 0.0);
}
fn acesToneMap(x: vec3<f32>) -> vec3<f32> {
    return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3<f32>(0.0), vec3<f32>(1.0));
}
fn distToNdcDepth(dist: f32, rd: vec3<f32>, yaw: f32, pitch: f32) -> f32 {
    if (dist >= 1e5) { return 1.0; }
    let fwd = normalize(vec3<f32>(-sin(yaw) * cos(pitch), -sin(pitch), -cos(yaw) * cos(pitch)));
    let viewZ = max(0.12, dist * dot(rd, fwd));
    let near = 0.1; let far = 240.0;
    return clamp((far * (viewZ - near)) / (viewZ * (far - near)), 0.0, 0.999999);
}

${ENVIRONMENT_WGSL_CODE}
${TERRAIN_WGSL_CODE}
${WATER_WGSL_CODE}
${STEVE_WGSL_CODE}
${boatWgsl}

@fragment fn fragmentMain(vIn: VertexOut) -> FragOut {
    let res = max(u.resolution, vec2<f32>(1.0));
    let uv = vec2<f32>((vIn.position.x * 2.0 - res.x) / res.y, (res.y - vIn.position.y * 2.0) / res.y);
    let ro = u.camPos.xyz;
    let yaw = u.camAngles.x;
    let pitch = u.camAngles.y;
    let qL = u.camAngles.z;

    let fwd = normalize(vec3<f32>(-sin(yaw) * cos(pitch), -sin(pitch), -cos(yaw) * cos(pitch)));
    let right = normalize(cross(fwd, vec3<f32>(0.0, 1.0, 0.0)));
    let up = cross(right, fwd);
    let rd = normalize(fwd * 1.15 + right * uv.x + up * uv.y);

    // Optimized voxel march step budgets
    let solidHit = traceVoxelsPrimary(ro, rd, select(52, select(68, 86, qL > 1.5), qL > 0.5));
    let boatHit = traceBoat(ro, rd);
    var steveHit: SteveHit; steveHit.hit = false; steveHit.dist = 1e6;
    if (u.camPos.w < 0.5 && u.boatState.w < 0.5 && rayNearSteve(ro, rd)) {
        steveHit = traceSteve(ro, rd);
    }

    var bestD = 1e6; var bestK = 0u;
    if (solidHit.hit) { bestD = solidHit.dist; bestK = 1u; }
    if (steveHit.hit && steveHit.dist < bestD) { bestD = steveHit.dist; bestK = 2u; }
    if (boatHit.hit && boatHit.dist < bestD) { bestD = boatHit.dist; bestK = 3u; }

    let under = ro.y < WATER_Y;
    var hitW = false; var wD = 1e6; var wP = vec3<f32>(0.0);
    if (!under && rd.y < -0.0001) {
        let tW = (WATER_Y - ro.y) / rd.y;
        if (tW > 0.0 && tW < 105.0 && tW < bestD) {
            let candP = ro + rd * tW;
            if (!isInsideBoatHull(candP.xz)) {
                hitW = true; wD = tW; wP = candP;
            }
        }
    } else if (under && rd.y > 0.0001) {
        let tW = (WATER_Y - ro.y) / rd.y;
        if (tW > 0.0 && tW < 90.0 && tW < bestD) {
            hitW = true; wD = tW; wP = ro + rd * tW;
        }
    }

    var col = vec3<f32>(0.008, 0.095, 0.185);
    var surfD = bestD;

    if (hitW) {
        col = select(renderWaterAbove(wP, rd, wD), renderWaterUnderside(ro, rd, wP, wD), under);
        surfD = wD;
    } else {
        if (bestK == 3u) { col = shadeBoat(boatHit, rd, !under); }
        else if (bestK == 2u) { col = shadeSteve(steveHit, rd); }
        else if (bestK == 1u) {
            col = shadeSolidPrimary(solidHit, rd, !under && !solidHit.isPuddle);
            if (!under && solidHit.isPuddle) {
                col = applyFurrowWater(solidHit, rd, col);
                surfD = solidHit.puddleT;
            }
        } else if (!under) { col = renderSkyVolumetric(rd); }
        if (under && bestK != 0u) { col = applyBeerLambert(col, bestD); }
    }

    if (!under) {
        let rS = renderFallingRain(ro, rd, surfD);
        if (rS > 0.002) {
            let dC = vec3<f32>(0.72, 0.79, 0.88) * (0.68 + u.weather.z * 1.9);
            col = mix(col, dC, rS * 0.45) + dC * rS * 0.18;
        }
    } else {
        col = col + underwaterGodRays(ro, rd, select(min(bestD, 15.0), min(wD, 15.0), hitW));
    }

    let sUV = vIn.position.xy / res;
    let vig = 16.0 * sUV.x * sUV.y * (1.0 - sUV.x) * (1.0 - sUV.y);
    col = col * (0.9 + 0.1 * pow(max(vig, 0.0), 0.25));
    col = pow(max(acesToneMap(col * 1.08), vec3<f32>(0.0)), vec3<f32>(1.0 / 2.2));

    var out: FragOut;
    out.color = vec4<f32>(col, 1.0);
    out.depth = select(1.0, distToNdcDepth(surfD, rd, yaw, pitch), hitW || bestK != 0u);
    return out;
}
`;
}

async function start() {
    logLoad("Initializing WebGPU...", "title");
    logLoad("Requesting WebGPU adapter & device...");
    if (!navigator.gpu) throw new Error("WebGPU is unavailable in this browser.");
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
    if (!adapter) throw new Error("No compatible WebGPU adapter found.");
    const device = await adapter.requestDevice();
    const context = canvas.getContext("webgpu");
    if (!context) throw new Error("Unable to create WebGPU canvas context.");
    logLoad("WebGPU device ready", "ok");

    const format = navigator.gpu.getPreferredCanvasFormat();
    let deviceLost = false;
    device.lost.then((info) => {
        deviceLost = true;
        loading.style.display = "flex";
        logLoad("GPU Device Lost", "title");
        logLoad("GPU device lost: " + (info.message || "Unknown"), "err");
    });

    const configureCanvas = () => context.configure({ device, format, alphaMode: "opaque" });
    configureCanvas();

    const stormAudio = new StormWaterAudioEngine();

    logLoad("Loading boat.js...", "title");
    const boatMod = await withTimeout(
        import("./assets/models/entity/boat/boat.js").catch((e) => {
            logLoad("boat.js import error: " + e.message, "warn");
            return null;
        }),
        4000,
        null
    );
    logLoad(boatMod ? "boat.js loaded" : "boat.js missing/timed out (using fallback)", boatMod ? "ok" : "warn");
    const boatWgslCode = (boatMod && boatMod.BOAT_WGSL_CODE) || FALLBACK_BOAT_WGSL;

    logLoad("Building PBR Texture Array...", "title");
    let texInfo = null;
    try {
        texInfo = await withTimeout(
            buildTextureArray(device, (msg) => {
                logLoad(msg, "title");
                logLoad(msg);
            }),
            60000,
            null
        );
    } catch (e) {
        logLoad("Texture array error: " + e.message, "err");
    }
    if (!texInfo) {
        throw new Error("Texture array timed out or failed to build.");
    }
    logLoad("Textures ready: " + texInfo.loadedFiles + "/" + texInfo.totalFiles + " (" + texInfo.texSize + "px)", "ok");

    logLoad("Preloading spatial audio...", "title");
    await withTimeout(
        stormAudio.preloadAll().catch((e) => logLoad("Audio preload error: " + e.message, "warn")),
        5000,
        null
    );

    const { texArray, loadedFiles, totalFiles, texSize } = texInfo;
    const texMipBias = texSize >= 1024 ? 0.5 : 0;
    texStatus.textContent = "PBR:" + loadedFiles + "/" + totalFiles + " | Boat:-- | Steve:--";
    texStatus.style.color = loadedFiles > 0 ? "#8aff81" : "#ffaa66";
    audioStatus.textContent =
        "SFX: " + stormAudio.rainBufs.length + "r " +
        stormAudio.thunderBufs.length + "th " +
        stormAudio.wanderBufs.length + "w " +
        stormAudio.throughBufs.length + "t";
    audioStatus.style.color =
        (stormAudio.rainBufs.length + stormAudio.thunderBufs.length + stormAudio.wanderBufs.length) > 0
            ? "#8aff81"
            : "#ffaa66";

    // Anisotropic filtering keeps distant terrain & blocks crisp
    const sampler = device.createSampler({
        magFilter: "linear",
        minFilter: "linear",
        mipmapFilter: "linear",
        addressModeU: "repeat",
        addressModeV: "repeat",
        maxAnisotropy: 8
    });

    logLoad("Generating voxel world...", "title");
    const { worldPacked, topYPacked } = buildVoxelWorld();
    const worldBuffer = device.createBuffer({
        label: "Voxel World Buffer",
        size: worldPacked.byteLength,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
    });
    device.queue.writeBuffer(worldBuffer, 0, worldPacked);

    const topYBuffer = device.createBuffer({
        label: "Column TopY Buffer",
        size: topYPacked.byteLength,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
    });
    device.queue.writeBuffer(topYBuffer, 0, topYPacked);
    logLoad("Voxel world buffers uploaded", "ok");

    logLoad("Compiling WGSL shaders...", "title");
    const module = device.createShaderModule({
        label: "Steve + Boat + Real Water Shader",
        code: buildCombinedShader(boatWgslCode)
    });
    const comp = await module.getCompilationInfo();
    const errs = comp.messages.filter((m) => m.type === "error");
    if (errs.length) {
        throw new Error(errs.map((m) => "WGSL Line " + m.lineNum + ": " + m.message).join("\n"));
    }
    logLoad("WGSL shader compiled cleanly", "ok");

    const bindGroupLayout = device.createBindGroupLayout({
        label: "Raymarch BindGroupLayout",
        entries: [
            { binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: "uniform" } },
            { binding: 1, visibility: GPUShaderStage.FRAGMENT, buffer: { type: "read-only-storage" } },
            { binding: 2, visibility: GPUShaderStage.FRAGMENT, sampler: { type: "filtering" } },
            { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "float", viewDimension: "2d-array" } },
            { binding: 4, visibility: GPUShaderStage.FRAGMENT, buffer: { type: "read-only-storage" } }
        ]
    });

    logLoad("Creating render pipeline...", "title");
    const pipeline = await device.createRenderPipelineAsync({
        label: "Steve + Boat + Real Water Pipeline",
        layout: device.createPipelineLayout({ bindGroupLayouts: [bindGroupLayout] }),
        vertex: { module, entryPoint: "vertexMain" },
        fragment: { module, entryPoint: "fragmentMain", targets: [{ format }] },
        primitive: { topology: "triangle-list" },
        depthStencil: { format: "depth24plus", depthWriteEnabled: true, depthCompare: "always" }
    });
    logLoad("Render pipeline ready", "ok");

    const uniformBuffer = device.createBuffer({
        label: "Scene Uniforms",
        size: 576,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
    });
    const texView = texArray.createView({ dimension: "2d-array" });
    const bindGroup = device.createBindGroup({
        layout: bindGroupLayout,
        entries: [
            { binding: 0, resource: { buffer: uniformBuffer } },
            { binding: 1, resource: { buffer: worldBuffer } },
            { binding: 2, resource: sampler },
            { binding: 3, resource: texView },
            { binding: 4, resource: { buffer: topYBuffer } }
        ]
    });

    let sharedDepthTex = null, sharedDepthView = null, sharedDepthW = 0, sharedDepthH = 0;
    function ensureSharedDepth(w, h) {
        if (w <= 0 || h <= 0) return null;
        if (sharedDepthTex && sharedDepthW === w && sharedDepthH === h) return sharedDepthView;
        if (sharedDepthTex) sharedDepthTex.destroy();
        sharedDepthW = w;
        sharedDepthH = h;
        sharedDepthTex = device.createTexture({
            label: "Shared Raymarch + Entities Depth",
            size: [w, h, 1],
            format: "depth24plus",
            usage: GPUTextureUsage.RENDER_ATTACHMENT
        });
        sharedDepthView = sharedDepthTex.createView();
        return sharedDepthView;
    }

    const waterSys = createWaterSystem({ MAX_RIPPLES, WATER_Y });
    const envSys = createEnvironmentSystem({ stormAudio, WATER_Y, thunderBtn });

    const boatFactory = (boatMod && boatMod.createBoatSystem) || createFallbackBoatSystem;
    const boatSys = boatFactory({
        device, format, WATER_Y, WX, WZ,
        startX: 69.2, startZ: 69.5, startYaw: 1.55,
        isSolidAt,
        spawnRipple: (x, z, s) => waterSys.spawnRipple(x, z, s),
        stormAudio
    });

    const steveSys = createSteveSystem({
        device, format,
        WATER_Y, WX, WZ,
        startX: 72.2, startY: 8.5, startZ: 69.5, startYaw: 1.55,
        collidesPlayer,
        isSolidAt,
        resolveBoatCollision: (px, py, pz, r) =>
            boatSys.resolvePlayerCollision
                ? boatSys.resolvePlayerCollision(px, py, pz, r)
                : { x: px, y: py, z: pz, collided: false, onDeck: false },
        spawnRipple: (x, z, s) => waterSys.spawnRipple(x, z, s),
        stormAudio
    });

    let currentTime = 0;
    const uniforms = new Float32Array(144);

    // Dynamic Resolution Scaling (DRS) state
    let drsScale = 1.0;

    const getCurrentCam = () => {
        const { camYaw, camPitch } = controls.getCameraAngles();
        return steveSys.computeCameraState({
            camYaw,
            camPitch,
            viewMode: controls.getViewMode(),
            inBoat: boatSys.getRenderState().inBoat
        });
    };

    const controls = createControls({
        canvas,
        stormAudio,
        onToggleRain: () => envSys.toggleRain(),
        onToggleThunder: () => envSys.toggleThunder(currentTime),
        onToggleBoard: () => {
            const st = steveSys.getState();
            const r = boatSys.toggleBoard({ px: st.px, py: st.py, pz: st.pz, playerYaw: st.playerYaw });
            if (r) {
                steveSys.applyBoardResult(r);
                if (r.boarded) controls.setCamYaw(r.boatYaw);
            }
        },
        onCanBoardOrInBoat: () => {
            const bs = boatSys.getRenderState();
            return Boolean(bs.canBoard || bs.inBoat);
        },
        onTapWater: (cx, cy) => {
            waterSys.triggerTapWater(
                cx, cy, canvas.getBoundingClientRect(),
                getCurrentCam(), steveSys.getState().py, stormAudio
            );
        },
        onCameraDrag: () => steveSys.resetHeadFacingUser(),
        onQualityChange: () => { drsScale = 1.0; resize(); }
    });

    function resize() {
        const preset = controls.getQualityPreset();
        const baseDpr = Math.min(window.devicePixelRatio || 1, preset.dpr, 1.35);
        const effDpr = baseDpr * drsScale;
        const lim = device.limits.maxTextureDimension2D;
        const w = Math.min(lim, Math.max(1, Math.floor((canvas.clientWidth || innerWidth) * effDpr)));
        const h = Math.min(lim, Math.max(1, Math.floor((canvas.clientHeight || innerHeight) * effDpr)));
        if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
            configureCanvas();
        }
        boatSys.resize(window.innerWidth, window.innerHeight);
    }

    new ResizeObserver(resize).observe(canvas);
    window.addEventListener("resize", resize);
    resize();

    loading.style.display = "none";
    let frames = 0, fpsStart = performance.now(), previous = performance.now();

    function frame(now) {
        if (deviceLost) return;
        const dt = Math.min((now - previous) / 1000, 0.05);
        previous = now;
        currentTime = now * 0.001;
        waterSys.setTime(currentTime);

        const preCam = getCurrentCam();
        const preSteve = steveSys.getState();
        const env = envSys.update(dt, currentTime, preCam, preSteve.py);

        const { moveX, moveY, wantJump, wantDive } = controls.getInput();
        const wavesEnabled = controls.isWavesEnabled();

        const boatInfo = boatSys.update(dt, currentTime, {
            px: preSteve.px, py: preSteve.py, pz: preSteve.pz,
            moveX, moveY, wantJump, wavesEnabled,
            rainAmount: env.rainAmount, cam: preCam
        });
        controls.updateBoardButton(boatInfo);

        const { camYaw, camPitch } = controls.getCameraAngles();
        const steveRes = steveSys.update(dt, currentTime, {
            boatInfo, moveX, moveY, wantJump, wantDive,
            camYaw, camPitch,
            viewMode: controls.getViewMode(),
            lookActive: controls.isLookActive()
        });
        if (steveRes.camYawDelta !== 0) controls.addCamYaw(steveRes.camYawDelta);

        const st = steveSys.getState();
        const cam = getCurrentCam();
        const camUnder = cam.y < WATER_Y;
        const submergeDepth = Math.max(0, WATER_Y - cam.y);
        const lDx = 64 - cam.x, lDz = 64 - cam.z;
        const dLake = Math.hypot(lDx, lDz);
        const nearW = steveRes.touchingWater ? 1 : Math.max(0, 1 - Math.max(0, dLake - 11) / 18);
        const panL = dLake > 1 ? ((lDx * Math.cos(cam.lookYaw) + lDz * -Math.sin(cam.lookYaw)) / dLake) * 0.65 : 0;
        stormAudio.updateAmbience(
            camUnder || steveRes.headUnderwater,
            nearW, panL, env.rainAmount, env.unifiedFill, submergeDepth
        );

        const activeCount = waterSys.packActiveRipples(uniforms, 48, currentTime, cam);
        const preset = controls.getQualityPreset();

        uniforms[0] = canvas.width;
        uniforms[1] = canvas.height;
        uniforms[2] = currentTime;
        uniforms[3] = wavesEnabled ? 1 : 0;
        uniforms[4] = cam.x;
        uniforms[5] = cam.y;
        uniforms[6] = cam.z;
        uniforms[7] = controls.getViewMode() === 2 ? 1 : 0;
        uniforms[8] = cam.lookYaw;
        uniforms[9] = cam.lookPitch;
        uniforms[10] = preset.qLevel;
        uniforms[11] = activeCount;
        uniforms[12] = st.px;
        uniforms[13] = st.py;
        uniforms[14] = st.pz;
        uniforms[15] = st.playerYaw;
        uniforms[16] = st.walkPhase;
        uniforms[17] = st.walkSpeed;
        uniforms[18] = steveRes.headRelYaw;
        uniforms[19] = st.headPitch;
        uniforms[20] = env.rainAmount;
        uniforms[21] = env.unifiedFill;
        uniforms[22] = env.flash;
        uniforms[23] = env.bolt;
        uniforms[24] = env.boltAzimuth;
        uniforms[25] = env.boltSeed;
        uniforms[26] = env.stormDark;
        uniforms[27] = env.boltAge;
        uniforms[28] = env.surfaceWetness;
        uniforms[29] = env.runoffFlow;
        uniforms[30] = boatInfo.speed || 0;
        uniforms[31] = texMipBias;
        uniforms[32] = boatInfo.bx;
        uniforms[33] = boatInfo.by;
        uniforms[34] = boatInfo.bz;
        uniforms[35] = boatInfo.boatYaw;
        uniforms[36] = boatInfo.pitch;
        uniforms[37] = boatInfo.roll;
        uniforms[38] = boatInfo.paddleEquip;
        uniforms[39] = boatInfo.rowPhase;
        uniforms[40] = boatInfo.leftSweep;
        uniforms[41] = boatInfo.rightSweep;
        uniforms[42] = boatInfo.leftDip;
        uniforms[43] = boatInfo.rightDip;
        uniforms[44] = boatInfo.inBoat ? 1 : 0;
        uniforms[45] = boatInfo.bodyLean;
        uniforms[46] = boatInfo.grabReach;
        uniforms[47] = st.meshReady ? 1 : 0;

        device.queue.writeBuffer(uniformBuffer, 0, uniforms);

        const tex = context.getCurrentTexture();
        if (tex.width > 0 && tex.height > 0) {
            const colorView = tex.createView();
            const depthView = ensureSharedDepth(canvas.width, canvas.height);
            const enc = device.createCommandEncoder();

            const pass = enc.beginRenderPass({
                colorAttachments: [{
                    view: colorView,
                    clearValue: { r: 0.06, g: 0.1, b: 0.16, a: 1 },
                    loadOp: "clear",
                    storeOp: "store"
                }],
                depthStencilAttachment: depthView
                    ? { view: depthView, depthClearValue: 1.0, depthLoadOp: "clear", depthStoreOp: "store" }
                    : undefined
            });
            pass.setPipeline(pipeline);
            pass.setBindGroup(0, bindGroup);
            pass.draw(3);
            pass.end();

            boatSys.renderRasterPass(enc, colorView, canvas.width, canvas.height, {
                cam, boatInfo,
                rainAmount: env.rainAmount,
                unifiedFill: env.unifiedFill,
                flash: env.flash,
                bolt: env.bolt,
                stormDark: env.stormDark,
                wetness: env.surfaceWetness,
                depthView,
                tSec: currentTime
            });

            steveSys.renderRasterPass(enc, colorView, canvas.width, canvas.height, {
                cam, boatInfo,
                viewMode: controls.getViewMode(),
                rainAmount: env.rainAmount,
                unifiedFill: env.unifiedFill,
                flash: env.flash,
                bolt: env.bolt,
                boltAzimuth: env.boltAzimuth,
                stormDark: env.stormDark,
                wetness: env.surfaceWetness,
                depthView
            });

            device.queue.submit([enc.finish()]);
        }

        frames++;
        const el = now - fpsStart;
        if (el >= 650) {
            const fps = Math.round((frames * 1000) / el);

            // Dynamic Resolution Scaling: hold smooth 45-60 FPS automatically
            let nextDrs = drsScale;
            if (fps < 42 && drsScale > 0.65) nextDrs = Math.max(0.65, drsScale - 0.08);
            else if (fps > 56 && drsScale < 1.0) nextDrs = Math.min(1.0, drsScale + 0.05);
            if (Math.abs(nextDrs - drsScale) >= 0.04) {
                drsScale = nextDrs;
                resize();
            }

            fpsElement.textContent = "FPS: " + fps + " (" + preset.name + " " + Math.round(drsScale * 100) + "%)";
            const bTag = (boatInfo.meshReady ? "M" : "-") + (boatInfo.texReady ? "T" : "-");
            const sTag = (st.meshReady ? "M" : "-") + (st.pbrMapsLoaded ? "T" : "-");
            texStatus.textContent = "PBR:" + loadedFiles + "/" + totalFiles + " | Boat:" + bTag + " | Steve:" + sTag;
            weatherStatus.textContent = envSys.getStatusText(boatInfo);
            frames = 0;
            fpsStart = now;
        }

        requestAnimationFrame(frame);
    }

    requestAnimationFrame(frame);
}

start().catch((err) => {
    console.error(err);
    loading.style.display = "flex";
    logLoad("WebGPU Initialization Failed", "title");
    logLoad(err && err.stack ? err.stack : String(err), "err");
});
