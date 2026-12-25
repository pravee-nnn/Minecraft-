// @ts-nocheck
// assets/models/entity/steve/steve.js — GLB/JSON steve_mesh.json parser & WebGPU rasterizer (all 12 body + outer-layer meshes with steve.png), physics & zero-lag water SFX

import { wrapAngle, withTimeout } from "../../../../world.js";

export const STEVE_WGSL_CODE = /* wgsl */ `
fn traceSteve(roWorld: vec3<f32>, rdWorld: vec3<f32>) -> SteveHit {
    var best: SteveHit;
    best.hit = false;
    best.dist = 1e6;
    best.normal = vec3<f32>(0.0, 1.0, 0.0);
    best.color = vec3<f32>(0.5);
    best.hitPos = roWorld;
    best.matId = 0u;
    best.uv = vec2<f32>(0.5);

    let inBoat = u.boatState.x > 0.5;
    let bodyYaw = select(u.playerPos.w, u.boatPos.w, inBoat);
    let bPitch = select(0.0, u.boatRot.x, inBoat);
    let bRoll = select(0.0, u.boatRot.y, inBoat);

    var ro = rotY(roWorld - u.playerPos.xyz, -bodyYaw);
    var rd = rotY(rdWorld, -bodyYaw);
    if (inBoat) {
        let sp = vec3<f32>(0.0, 0.55, 0.0);
        ro = rotX(rotZ(ro - sp, -bRoll), -bPitch) + sp;
        rd = rotX(rotZ(rd, -bRoll), -bPitch);
    }

    if (!hitsBound(ro, rd, vec3<f32>(-0.82, -0.05, -0.82), vec3<f32>(0.82, 2.02, 0.82))) {
        return best;
    }

    let sw = sin(u.playerAnim.x) * min(u.playerAnim.y, 1.0) * 0.65;
    let hYaw = u.playerAnim.z;
    let hPitch = u.playerAnim.w;
    let bLean = select(0.0, u.boatState.y, inBoat);
    let eq = u.boatRot.z;
    let gr = u.boatState.z;

    let lAP = select(sw, -0.58 - eq * 0.42 - gr * 0.32 + u.boatRow.x * 0.85, inBoat);
    let rAP = select(-sw, -0.58 - eq * 0.42 - gr * 0.32 + u.boatRow.y * 0.85, inBoat);
    let lAS = select(0.0, -0.22 - eq * 0.16, inBoat);
    let rAS = select(0.0, 0.22 + eq * 0.16, inBoat);

    let skin = vec3<f32>(0.78, 0.56, 0.42);
    let hair = vec3<f32>(0.18, 0.11, 0.06);
    let shirt = vec3<f32>(0.04, 0.56, 0.62);
    let pants = vec3<f32>(0.14, 0.16, 0.48);
    let shoe = vec3<f32>(0.24, 0.24, 0.26);

    let hip = vec3<f32>(0.0, 0.72, 0.0);
    let uRo = rotX(ro - hip, -bLean) + hip;
    let uRd = rotX(rd, -bLean);

    let neck = vec3<f32>(0.0, 1.38, 0.0);
    let hRo = rotX(rotY(uRo - neck, -hYaw), -hPitch);
    let hRd = rotX(rotY(uRd, -hYaw), -hPitch);
    let hH = intersectBox(hRo, hRd, vec3<f32>(-0.22, 0.0, -0.22), vec3<f32>(0.22, 0.44, 0.22));
    if (hH.x > 0.0 && hH.x < best.dist) {
        best.hit = true;
        best.dist = hH.x;
        let hp = hRo + hRd * hH.x;
        let ln = hH.yzw;
        best.normal = rotY(rotZ(rotX(rotX(rotY(rotX(ln, hPitch), hYaw), bLean), bPitch), bRoll), bodyYaw);
        if (ln.z < -0.5) {
            best.matId = 1u;
            best.uv = vec2<f32>(clamp((0.22 - hp.x) / 0.44, 0.0, 1.0), clamp((0.44 - hp.y) / 0.44, 0.0, 1.0));
            best.color = skin;
        } else if (ln.x < -0.5) {
            best.matId = 2u;
            best.uv = vec2<f32>(clamp((0.22 - hp.z) / 0.44, 0.0, 1.0), clamp((0.44 - hp.y) / 0.44, 0.0, 1.0));
            best.color = skin;
        } else if (ln.x > 0.5) {
            best.matId = 3u;
            best.uv = vec2<f32>(clamp((0.22 - hp.z) / 0.44, 0.0, 1.0), clamp((0.44 - hp.y) / 0.44, 0.0, 1.0));
            best.color = skin;
        } else if (ln.y > 0.5) {
            best.matId = 4u;
            best.uv = vec2<f32>(clamp((0.22 - hp.x) / 0.44, 0.0, 1.0), clamp((0.22 - hp.z) / 0.44, 0.0, 1.0));
            best.color = hair;
        } else {
            best.matId = 0u;
            best.color = select(skin, hair, ln.z > 0.5);
        }
    }

    let tH = intersectBox(uRo, uRd, vec3<f32>(-0.22, 0.72, -0.12), vec3<f32>(0.22, 1.38, 0.12));
    if (tH.x > 0.0 && tH.x < best.dist) {
        best.hit = true;
        best.dist = tH.x;
        let hp = uRo + uRd * tH.x;
        let ln = tH.yzw;
        best.normal = rotY(rotZ(rotX(rotX(ln, bLean), bPitch), bRoll), bodyYaw);
        if (ln.z < -0.5) {
            best.matId = 5u;
            best.uv = vec2<f32>(clamp((0.22 - hp.x) / 0.44, 0.0, 1.0), clamp((1.38 - hp.y) / 0.66, 0.0, 1.0));
        } else if (ln.z > 0.5) {
            best.matId = 6u;
            best.uv = vec2<f32>(clamp((hp.x + 0.22) / 0.44, 0.0, 1.0), clamp((1.38 - hp.y) / 0.66, 0.0, 1.0));
        } else if (ln.x < -0.5) {
            best.matId = 7u;
            best.uv = vec2<f32>(clamp((0.12 - hp.z) / 0.24, 0.0, 1.0), clamp((1.38 - hp.y) / 0.66, 0.0, 1.0));
        } else if (ln.x > 0.5) {
            best.matId = 8u;
            best.uv = vec2<f32>(clamp((0.12 - hp.z) / 0.24, 0.0, 1.0), clamp((1.38 - hp.y) / 0.66, 0.0, 1.0));
        } else {
            best.matId = 0u;
        }
        best.color = shirt;
    }

    for (var s = 0; s < 2; s++) {
        let side = select(-1.0, 1.0, s == 1);
        let aP = select(lAP, rAP, s == 1);
        let aS = select(lAS, rAS, s == 1);
        let piv = vec3<f32>(side * 0.33, 1.34, 0.0);
        let aRo = rotX(rotZ(uRo - piv, -aS), aP);
        let aRd = rotX(rotZ(uRd, -aS), aP);
        let aH = intersectBox(aRo, aRd, vec3<f32>(-0.11, -0.62, -0.11), vec3<f32>(0.11, 0.04, 0.11));
        if (aH.x > 0.0 && aH.x < best.dist) {
            best.hit = true;
            best.dist = aH.x;
            best.matId = 0u;
            let hp = aRo + aRd * aH.x;
            best.normal = rotY(rotZ(rotX(rotX(rotZ(rotX(aH.yzw, -aP), aS), bLean), bPitch), bRoll), bodyYaw);
            best.color = select(skin, shirt, hp.y > -0.2);
        }
    }

    for (var s = 0; s < 2; s++) {
        let side = select(-1.0, 1.0, s == 1);
        let lA = select(select(-sw, sw, s == 1), -1.42, inBoat);
        let piv = vec3<f32>(side * 0.11, 0.72, 0.0);
        let lRo = rotX(ro - piv, lA);
        let lRd = rotX(rd, lA);
        let lH = intersectBox(lRo, lRd, vec3<f32>(-0.11, -0.72, -0.11), vec3<f32>(0.11, 0.0, 0.11));
        if (lH.x > 0.0 && lH.x < best.dist) {
            best.hit = true;
            best.dist = lH.x;
            best.matId = 0u;
            let hp = lRo + lRd * lH.x;
            best.normal = rotY(rotZ(rotX(rotX(lH.yzw, -lA), bPitch), bRoll), bodyYaw);
            best.color = select(pants, shoe, hp.y < -0.58);
        }
    }

    best.hitPos = roWorld + rdWorld * best.dist;
    return best;
}

fn shadeSteve(sh: SteveHit, rd: vec3<f32>) -> vec3<f32> {
    let sunDir = normalize(SUN_DIR);
    let overcast = max(u.boltData.z, u.weather.x * 0.85);
    let flash = u.weather.z;
    let wet = u.wetData.x;

    var alb = srgbToLinear(sh.color);
    let n = sh.normal;
    var rough = 0.82;

    if (sh.matId != 0u) {
        var aL = 13;
        if (sh.matId == 2u || sh.matId == 3u) { aL = 16; }
        else if (sh.matId == 4u) { aL = 19; }
        else if (sh.matId == 5u) { aL = 22; }
        else if (sh.matId == 6u) { aL = 25; }
        else if (sh.matId == 7u || sh.matId == 8u) { aL = 28; }
        alb = srgbToLinear(sampleTexRGBA(sh.uv, aL, sh.dist, 1.5).rgb);
    }

    alb = mix(alb, pow(max(alb, vec3<f32>(0.001)), vec3<f32>(1.12)) * 0.72, wet * 0.65);
    rough = mix(rough, 0.24, wet * 0.7);

    let ndl = max(dot(n, sunDir), 0.0);
    let shd = select(1.0, traceShadow(sh.hitPos + sh.normal * 0.02, sunDir, false), ndl > 0.01 && overcast < 0.88);
    let V = -rd;
    let H = normalize(sunDir + V);
    let ndv = max(dot(n, V), 0.001);
    let ndh = max(dot(n, H), 0.0);
    let hdv = max(dot(H, V), 0.0);

    let F0 = vec3<f32>(0.04);
    let F = F0 + (1.0 - F0) * pow(1.0 - hdv, 5.0);
    let a2 = pow(rough, 4.0);
    let D = a2 / max(3.14159 * pow(ndh * ndh * (a2 - 1.0) + 1.0, 2.0), 0.0001);
    let k = pow(rough + 1.0, 2.0) / 8.0;
    let G = (ndv / (ndv * (1.0 - k) + k)) * (ndl / (ndl * (1.0 - k) + k));

    let skyAmb = mix(vec3<f32>(0.24, 0.30, 0.38), vec3<f32>(0.54, 0.66, 0.82), n.y * 0.5 + 0.5)
               * mix(0.64, 0.94, overcast);

    var col = ((1.0 - F) * alb + (D * G * F) / max(4.0 * ndv * ndl, 0.001))
            * vec3<f32>(1.72, 1.54, 1.30) * ndl * shd * (1.0 - overcast * 0.82)
            + alb * skyAmb;

    if (flash > 0.002) {
        let az = u.boltData.x;
        col = col + alb * vec3<f32>(0.85, 0.88, 1.15)
                  * max(dot(n, normalize(vec3<f32>(-sin(az), 0.55, -cos(az)))), 0.15) * flash * 1.45;
    }
    if (sh.hitPos.y < WATER_Y) {
        col = col + computeCaustics(sh.hitPos, sh.dist) * max(n.y * 0.5 + 0.5, 0.3) * shd;
    }
    return col;
}
`;

const STEVE_RASTER_WGSL = /* wgsl */ `
struct StevePassUniforms {
    viewProj: mat4x4<f32>,
    model: mat4x4<f32>,
    camPos: vec4<f32>,
    sunDir: vec4<f32>,
    weather: vec4<f32>,
    waterInfo: vec4<f32>, // x=waterY, y=wetness, z=stormDark, w=underCam
};

@group(0) @binding(0) var<uniform> sp: StevePassUniforms;
@group(0) @binding(1) var steveSampler: sampler;
@group(0) @binding(2) var steveTex: texture_2d<f32>;

struct VSIn {
    @location(0) pos: vec3<f32>,
    @location(1) normal: vec3<f32>,
    @location(2) uv: vec2<f32>,
};

struct VSOut {
    @builtin(position) position: vec4<f32>,
    @location(0) worldPos: vec3<f32>,
    @location(1) normal: vec3<f32>,
    @location(2) uv: vec2<f32>,
};

@vertex fn vsSteve(in: VSIn) -> VSOut {
    let worldPos = sp.model * vec4<f32>(in.pos, 1.0);
    var out: VSOut;
    out.position = sp.viewProj * worldPos;
    out.worldPos = worldPos.xyz;
    out.normal = normalize((sp.model * vec4<f32>(in.normal, 0.0)).xyz);
    out.uv = in.uv;
    return out;
}

fn evalSteveSkyRefl(dir: vec3<f32>, overcast: f32, flash: f32) -> vec3<f32> {
    let elev = clamp(max(dir.y, 0.0), 0.0, 1.0);
    let hor = mix(vec3<f32>(0.76, 0.87, 0.98), vec3<f32>(0.50, 0.56, 0.64), overcast);
    let zen = mix(vec3<f32>(0.20, 0.48, 0.88), vec3<f32>(0.23, 0.28, 0.36), overcast);
    return mix(hor, zen, pow(elev, 0.52)) + vec3<f32>(0.28, 0.31, 0.42) * flash * 0.78;
}

@fragment fn fsSteve(in: VSOut) -> @location(0) vec4<f32> {
    let texel = textureSample(steveTex, steveSampler, in.uv);
    if (texel.a < 0.05) {
        discard;
    }

    let toCam = sp.camPos.xyz - in.worldPos;
    let dist = length(toCam);
    let V = toCam / max(dist, 0.0001);

    var n = normalize(in.normal);
    if (dot(n, V) < 0.0) {
        n = -n;
    }

    let sunDir = normalize(sp.sunDir.xyz);
    let ndotl = max(dot(n, sunDir), 0.0);
    let rain = sp.weather.x;
    let flash = sp.weather.z;
    let waterY = sp.waterInfo.x;
    let wet = sp.waterInfo.y;
    let overcast = max(sp.waterInfo.z, rain * 0.85);

    var alb = pow(max(texel.rgb, vec3<f32>(0.001)), vec3<f32>(2.2));

    let waterSoak = 1.0 - smoothstep(waterY - 0.04, waterY + 0.28, in.worldPos.y);
    let wMix = clamp(max(waterSoak, wet * 0.68), 0.0, 1.0);
    let rough = mix(0.82, 0.22, wMix);
    if (wMix > 0.01) {
        alb = mix(alb, pow(max(alb, vec3<f32>(0.001)), vec3<f32>(1.12)) * 0.70, wMix);
    }

    let H = normalize(sunDir + V);
    let ndv = max(dot(n, V), 0.001);
    let specPow = mix(16.0, 96.0, 1.0 - rough);
    let spec = pow(max(dot(n, H), 0.0), specPow) * (1.0 - rough) * 0.45 * (1.0 - overcast * 0.82);

    let skyAmb = mix(vec3<f32>(0.24, 0.30, 0.38), vec3<f32>(0.54, 0.66, 0.82), n.y * 0.5 + 0.5)
               * mix(0.64, 0.94, overcast);

    var col = alb * (
        vec3<f32>(1.78, 1.58, 1.32) * ndotl * (1.0 - overcast * 0.82) +
        skyAmb * 0.86 +
        vec3<f32>(0.82, 0.86, 1.15) * flash * 1.10
    ) + vec3<f32>(1.0, 0.97, 0.90) * spec;

    if (wMix > 0.05) {
        let fres = 0.03 + 0.45 * pow(max(1.0 - ndv, 0.0), 4.5);
        col = mix(col, evalSteveSkyRefl(reflect(-V, n), overcast, flash) * 0.85, fres * wMix * 0.45);
    }

    if (in.worldPos.y < waterY) {
        let travel = max(0.0, waterY - in.worldPos.y) * 1.35 + dist * 0.14;
        let ab = exp(-vec3<f32>(0.24, 0.072, 0.042) * travel);
        col = col * ab + mix(vec3<f32>(0.016, 0.16, 0.24), vec3<f32>(0.010, 0.08, 0.13), overcast) * (1.0 - ab);
    }

    if (sp.waterInfo.w < 0.5) {
        let fogCol = evalSteveSkyRefl(vec3<f32>(-V.x, max(-V.y, 0.0), -V.z), overcast, flash);
        col = mix(col, fogCol, clamp(1.0 - exp(-dist * dist * mix(0.000036, 0.00010, overcast)), 0.0, 0.78));
    }

    let mapped = clamp((col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14), vec3<f32>(0.0), vec3<f32>(1.0));
    return vec4<f32>(pow(max(mapped, vec3<f32>(0.0)), vec3<f32>(1.0 / 2.2)), 1.0);
}
`;

// Matrix helpers (column-major, matching boat.js & WebGPU)
function mat4Identity() { return new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]); }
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
function mat4Translate(tx, ty, tz) { return new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, tx,ty,tz,1]); }
function mat4Scale(sx, sy, sz) { return new Float32Array([sx,0,0,0, 0,sy,0,0, 0,0,sz,0, 0,0,0,1]); }
function mat4RotY(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c,0,-s,0, 0,1,0,0, s,0,c,0, 0,0,0,1]); }
function mat4RotX(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,0,1]); }
function mat4RotZ(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c,s,0,0, -s,c,0,0, 0,0,1,0, 0,0,0,1]); }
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
    const ux = ry * fz - rz * fy, uy = rz * fx - rx * fz, uz = rx * fy - ry * fx;
    return new Float32Array([
        rx, ux, -fx, 0, ry, uy, -fy, 0, rz, uz, -fz, 0,
        -(rx * eyeX + ry * eyeY + rz * eyeZ),
        -(ux * eyeX + uy * eyeY + uz * eyeZ),
        (fx * eyeX + fy * eyeY + fz * eyeZ), 1
    ]);
}

function readGltfAccessor(gltf, dv, binOffset, accIdx) {
    const acc = gltf.accessors?.[accIdx];
    if (!acc) return null;
    const bv = gltf.bufferViews?.[acc.bufferView];
    if (!bv) return null;

    const numComps = acc.type === "VEC3" ? 3 : acc.type === "VEC2" ? 2 : 1;
    const compSize = (acc.componentType === 5126 || acc.componentType === 5125) ? 4
        : (acc.componentType === 5123 || acc.componentType === 5122) ? 2 : 1;
    const stride = bv.byteStride || (numComps * compSize);
    const base = binOffset + (bv.byteOffset || 0) + (acc.byteOffset || 0);
    const out = (acc.componentType === 5126)
        ? new Float32Array(acc.count * numComps)
        : new Uint32Array(acc.count * numComps);

    for (let i = 0; i < acc.count; i++) {
        const elemOff = base + i * stride;
        for (let c = 0; c < numComps; c++) {
            const p = elemOff + c * compSize;
            if (acc.componentType === 5126) out[i * numComps + c] = dv.getFloat32(p, true);
            else if (acc.componentType === 5123) out[i * numComps + c] = dv.getUint16(p, true);
            else if (acc.componentType === 5125) out[i * numComps + c] = dv.getUint32(p, true);
            else if (acc.componentType === 5121) out[i * numComps + c] = dv.getUint8(p);
        }
    }
    return out;
}

function mapSteveGroupKey(name) {
    const n = String(name || "").toLowerCase();
    if (n.includes("head") || n.includes("hat")) return "head";
    if (n.includes("right arm") || n.includes("right_arm")) return "right_arm";
    if (n.includes("left arm") || n.includes("left_arm")) return "left_arm";
    if (n.includes("right leg") || n.includes("right_leg")) return "right_leg";
    if (n.includes("left leg") || n.includes("left_leg")) return "left_leg";
    if (n.includes("body") || n.includes("torso")) return "body";
    return null;
}

function parseSteveMeshBuffer(arrayBuffer) {
    if (!arrayBuffer || arrayBuffer.byteLength < 20) return null;
    const dv = new DataView(arrayBuffer);
    const magic = dv.getUint32(0, true);

    // Format A: Binary GLB (Blockbench glTF 2.0 export saved as steve_mesh.json)
    if (magic === 0x46546C67) {
        let gltf = null;
        let binOffset = -1;
        let binLength = 0;
        let off = 12;

        while (off + 8 <= arrayBuffer.byteLength) {
            const chunkLen = dv.getUint32(off, true);
            const chunkType = dv.getUint32(off + 4, true);
            const dataStart = off + 8;
            if (chunkType === 0x4E4F534A) {
                const jsonBytes = new Uint8Array(arrayBuffer, dataStart, chunkLen);
                gltf = JSON.parse(new TextDecoder("utf-8").decode(jsonBytes));
            } else if (chunkType === 0x004E4942) {
                binOffset = dataStart;
                binLength = chunkLen;
            }
            off = dataStart + chunkLen;
        }

        if (!gltf || binOffset < 0 || !Array.isArray(gltf.nodes) || !Array.isArray(gltf.meshes)) {
            return null;
        }

        const pivots = {
            waist: [0, 0.75, 0],
            head: [0, 0.75, 0],
            body: [0, 0.75, 0],
            right_arm: [0.3125, 0.625, 0],
            left_arm: [-0.3125, 0.625, 0],
            right_leg: [0.11875, 0.75, 0],
            left_leg: [-0.11875, 0.75, 0]
        };

        const groupVerts = {
            head: [],
            body: [],
            right_arm: [],
            left_arm: [],
            right_leg: [],
            left_leg: []
        };

        for (const node of gltf.nodes) {
            const nameLower = String(node.name || "").toLowerCase();
            // Parent joint nodes hold children and define the joint pivot translation
            if (Array.isArray(node.children) && node.children.length > 0 && Array.isArray(node.translation)) {
                if (nameLower.includes("waist")) {
                    pivots.waist = [...node.translation];
                } else {
                    const gk = mapSteveGroupKey(node.name);
                    if (gk) pivots[gk] = [...node.translation];
                }
            }
        }

        // Extract every mesh leaf node (both base limbs & outer layers) into its joint-local group
        for (const node of gltf.nodes) {
            if (typeof node.mesh !== "number") continue;
            const gk = mapSteveGroupKey(node.name);
            if (!gk) continue;

            const mesh = gltf.meshes[node.mesh];
            if (!mesh?.primitives) continue;

            const t = Array.isArray(node.translation) ? node.translation : [0, 0, 0];
            const dst = groupVerts[gk];

            for (const prim of mesh.primitives) {
                const pos = readGltfAccessor(gltf, dv, binOffset, prim.attributes?.POSITION);
                const norm = readGltfAccessor(gltf, dv, binOffset, prim.attributes?.NORMAL);
                const uv = readGltfAccessor(gltf, dv, binOffset, prim.attributes?.TEXCOORD_0);
                if (!pos || !uv) continue;

                const idx = typeof prim.indices === "number"
                    ? readGltfAccessor(gltf, dv, binOffset, prim.indices)
                    : null;
                const count = idx ? idx.length : (pos.length / 3);

                for (let k = 0; k < count; k++) {
                    const vi = idx ? idx[k] : k;
                    const p3 = vi * 3;
                    const p2 = vi * 2;
                    dst.push(
                        pos[p3] + t[0], pos[p3 + 1] + t[1], pos[p3 + 2] + t[2],
                        norm ? norm[p3] : 0, norm ? norm[p3 + 1] : 1, norm ? norm[p3 + 2] : 0,
                        uv[p2], uv[p2 + 1]
                    );
                }
            }
        }

        // Optional fallback PNG bytes embedded inside GLB if steve.png is missing on disk
        let embeddedPngBlob = null;
        const img0 = gltf.images?.[0];
        if (img0 && typeof img0.bufferView === "number") {
            const ibv = gltf.bufferViews?.[img0.bufferView];
            if (ibv && binOffset + (ibv.byteOffset || 0) + ibv.byteLength <= binOffset + binLength) {
                const bytes = new Uint8Array(arrayBuffer, binOffset + (ibv.byteOffset || 0), ibv.byteLength);
                embeddedPngBlob = new Blob([bytes], { type: img0.mimeType || "image/png" });
            }
        }

        return { pivots, groupVerts, embeddedPngBlob };
    }

    // Format B: Plain JSON with `groups` (same style as boat_mesh.json)
    try {
        const text = new TextDecoder("utf-8").decode(new Uint8Array(arrayBuffer));
        const data = JSON.parse(text);
        if (data?.groups) {
            const pivots = {
                waist: [0, 0.75, 0],
                head: data.groups.head?.pivot || [0, 0.75, 0],
                body: data.groups.body?.pivot || [0, 0.75, 0],
                right_arm: data.groups.right_arm?.pivot || [0.3125, 0.625, 0],
                left_arm: data.groups.left_arm?.pivot || [-0.3125, 0.625, 0],
                right_leg: data.groups.right_leg?.pivot || [0.11875, 0.75, 0],
                left_leg: data.groups.left_leg?.pivot || [-0.11875, 0.75, 0]
            };
            const groupVerts = {};
            for (const k of ["head", "body", "right_arm", "left_arm", "right_leg", "left_leg"]) {
                groupVerts[k] = Array.isArray(data.groups[k]?.vertices) ? data.groups[k].vertices : [];
            }
            return { pivots, groupVerts, embeddedPngBlob: null };
        }
    } catch {}

    return null;
}

const PART_KEYS = ["head", "body", "right_arm", "left_arm", "right_leg", "left_leg"];

export function createSteveSystem({
    device, format,
    WATER_Y, WX, WZ,
    startX = 72.2, startY = 8.5, startZ = 69.5, startYaw = 1.55,
    collidesPlayer, isSolidAt, resolveBoatCollision, spawnRipple, stormAudio
}) {
    let px = startX, py = startY, pz = startZ, vy = 0;
    let onGround = false, wasTouchingWater = false;
    let playerYaw = startYaw, headYaw = startYaw, headPitch = -0.25;
    let headFacingUser = false;
    let walkPhase = 0, walkSpeed = 0, stepSide = 1;
    let lastWakeTime = 0, lastStepSfxTime = 0, lastStrokeSfxTime = 0;

    // WebGPU raster pipeline state for steve_mesh.json + steve.png
    const steveScale = 0.94;
    let meshReady = false;
    let bindGroupLayout = null, pipeline = null, sampler = null, steveTexView = null;
    let fallbackDepthTex = null, fallbackDepthView = null, fallbackDepthW = 0, fallbackDepthH = 0;

    const pivots = {
        waist: [0, 0.75, 0],
        head: [0, 0.75, 0],
        body: [0, 0.75, 0],
        right_arm: [0.3125, 0.625, 0],
        left_arm: [-0.3125, 0.625, 0],
        right_leg: [0.11875, 0.75, 0],
        left_leg: [-0.11875, 0.75, 0]
    };

    const partBuffers = {};
    for (const k of PART_KEYS) partBuffers[k] = { buffer: null, count: 0 };

    const uniformStride = 256;
    const partUniformBuffer = (device && typeof GPUBufferUsage !== "undefined")
        ? device.createBuffer({
            label: "Steve Part Uniforms",
            size: uniformStride * PART_KEYS.length,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        })
        : null;
    const partUniformData = new Float32Array(64);
    let bindGroups = PART_KEYS.map(() => null);

    function rebuildBindGroups() {
        if (!device || !bindGroupLayout || !sampler || !steveTexView || !partUniformBuffer) return;
        bindGroups = PART_KEYS.map((_, i) => device.createBindGroup({
            layout: bindGroupLayout,
            entries: [
                { binding: 0, resource: { buffer: partUniformBuffer, offset: i * uniformStride, size: uniformStride } },
                { binding: 1, resource: sampler },
                { binding: 2, resource: steveTexView }
            ]
        }));
    }

    async function uploadSteveTextureFromBlob(blob, label) {
        const bmp = await createImageBitmap(blob);
        const tex = device.createTexture({
            label,
            size: [bmp.width, bmp.height, 1],
            format: "rgba8unorm",
            usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT
        });
        device.queue.copyExternalImageToTexture({ source: bmp }, { texture: tex }, [bmp.width, bmp.height]);
        bmp.close();
        steveTexView = tex.createView();
        rebuildBindGroups();
    }

    (async () => {
        if (!device || !format || !partUniformBuffer) return;
        try {
            sampler = device.createSampler({
                magFilter: "nearest",
                minFilter: "nearest",
                mipmapFilter: "nearest",
                addressModeU: "clamp-to-edge",
                addressModeV: "clamp-to-edge"
            });

            bindGroupLayout = device.createBindGroupLayout({
                label: "Steve BindGroupLayout",
                entries: [
                    { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: "uniform" } },
                    { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: { type: "filtering" } },
                    { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "float" } }
                ]
            });

            const mod = device.createShaderModule({ label: "Steve Mesh Shader (steve.png)", code: STEVE_RASTER_WGSL });
            pipeline = await device.createRenderPipelineAsync({
                label: "Steve Mesh Pipeline",
                layout: device.createPipelineLayout({ bindGroupLayouts: [bindGroupLayout] }),
                vertex: {
                    module: mod,
                    entryPoint: "vsSteve",
                    buffers: [{
                        arrayStride: 8 * 4,
                        attributes: [
                            { shaderLocation: 0, offset: 0, format: "float32x3" },
                            { shaderLocation: 1, offset: 12, format: "float32x3" },
                            { shaderLocation: 2, offset: 24, format: "float32x2" }
                        ]
                    }]
                },
                fragment: { module: mod, entryPoint: "fsSteve", targets: [{ format }] },
                primitive: { topology: "triangle-list", cullMode: "none" },
                depthStencil: { format: "depth24plus", depthWriteEnabled: true, depthCompare: "less" }
            });
        } catch (err) {
            window.__logLoad?.(`Steve pipeline init failed: ${err.message}`, "err");
            return;
        }

        // Load steve.png directly from assets/textures/entity/steve/steve.png
        let externalTexLoaded = false;
        const texPromise = (async () => {
            const candidates = [
                "./assets/textures/entity/steve/steve.png",
                "assets/textures/entity/steve/steve.png",
                "./steve.png"
            ];
            for (const p of candidates) {
                try {
                    const res = await withTimeout(fetch(p), 3000, null);
                    if (!res || !res.ok) continue;
                    await uploadSteveTextureFromBlob(await res.blob(), "steve.png");
                    externalTexLoaded = true;
                    window.__logLoad?.(`Loaded steve.png for mesh: ${p}`, "ok");
                    return;
                } catch {}
            }
            window.__logLoad?.("steve.png not found in assets/textures/entity/steve/", "warn");
        })();

        // Load steve_mesh.json (Blockbench GLB or JSON)
        let embeddedBlob = null;
        const meshPromise = (async () => {
            const meshCandidates = [
                "./assets/models/entity/steve/steve_mesh.json",
                "assets/models/entity/steve/steve_mesh.json",
                "./steve_mesh.json"
            ];
            for (const p of meshCandidates) {
                try {
                    const res = await withTimeout(fetch(p), 3500, null);
                    if (!res || !res.ok) continue;
                    const parsed = parseSteveMeshBuffer(await res.arrayBuffer());
                    if (!parsed) continue;

                    Object.assign(pivots, parsed.pivots);
                    embeddedBlob = parsed.embeddedPngBlob;

                    let totalVerts = 0;
                    for (const key of PART_KEYS) {
                        const verts = parsed.groupVerts[key];
                        if (!verts || verts.length < 24) continue;
                        const arr = new Float32Array(verts);
                        const buf = device.createBuffer({
                            label: `steve_${key}_vb`,
                            size: arr.byteLength,
                            usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST
                        });
                        device.queue.writeBuffer(buf, 0, arr);
                        partBuffers[key] = { buffer: buf, count: arr.length / 8 };
                        totalVerts += partBuffers[key].count;
                    }

                    if (totalVerts > 0) {
                        meshReady = true;
                        window.__logLoad?.(
                            `Loaded steve_mesh.json: ${p} (${totalVerts} verts across 6 limb+layer groups)`,
                            "ok"
                        );
                        return;
                    }
                } catch (err) {
                    window.__logLoad?.(`steve_mesh.json parse error (${p}): ${err.message}`, "warn");
                }
            }
            window.__logLoad?.("steve_mesh.json not found — using WGSL fallback", "warn");
        })();

        await Promise.all([texPromise, meshPromise]);

        // Only fall back to GLB-embedded texture if steve.png was missing
        if (!externalTexLoaded && embeddedBlob) {
            try {
                await uploadSteveTextureFromBlob(embeddedBlob, "steve_embedded.png");
                window.__logLoad?.("Using embedded GLB skin fallback", "warn");
            } catch {}
        }
    })();

    function ensureFallbackDepthTexture(w, h) {
        if (!device || w <= 0 || h <= 0) return null;
        if (fallbackDepthTex && fallbackDepthW === w && fallbackDepthH === h) return fallbackDepthView;
        if (fallbackDepthTex) fallbackDepthTex.destroy();
        fallbackDepthW = w;
        fallbackDepthH = h;
        fallbackDepthTex = device.createTexture({
            label: "Steve Fallback Depth Buffer",
            size: [w, h, 1],
            format: "depth24plus",
            usage: GPUTextureUsage.RENDER_ATTACHMENT
        });
        fallbackDepthView = fallbackDepthTex.createView();
        return fallbackDepthView;
    }

    function resetHeadFacingUser() {
        headFacingUser = false;
    }

    function applyBoardResult(r) {
        if (!r) return;
        px = r.px; py = r.py; pz = r.pz; vy = r.vy;
        playerYaw = r.playerYaw;
        if (r.boarded) headFacingUser = false;
    }

    function computeCameraState({ camYaw, camPitch, viewMode, inBoat }) {
        const eyeY = inBoat ? py + 1.48 : py + 1.6;
        if (viewMode === 2) {
            return { x: px, y: eyeY, z: pz, lookYaw: camYaw, lookPitch: camPitch };
        }

        const pivY = inBoat ? py + 1.42 : py + 1.48;
        const front = viewMode === 1;
        const oYaw = front ? camYaw + Math.PI : camYaw;
        const oPitch = front ? -camPitch : camPitch;
        const dX = Math.sin(oYaw) * Math.cos(oPitch);
        const dY = Math.sin(oPitch);
        const dZ = Math.cos(oYaw) * Math.cos(oPitch);
        const maxD = front ? 3.4 : inBoat ? 5.2 : 4.4;

        let safeD = maxD;
        for (let i = 1; i <= 28; i++) {
            const d = (i / 28) * maxD;
            const cx = px + dX * d, cy = pivY + dY * d, cz = pz + dZ * d;
            if (isSolidAt(cx, cy, cz) || isSolidAt(cx, cy - 0.16, cz) || isSolidAt(cx, cy + 0.16, cz)) {
                safeD = Math.max(0.65, ((i - 1) / 28) * maxD - 0.12);
                break;
            }
        }
        return { x: px + dX * safeD, y: pivY + dY * safeD, z: pz + dZ * safeD, lookYaw: oYaw, lookPitch: oPitch };
    }

    function update(dt, currentTime, { boatInfo, moveX, moveY, wantJump, wantDive, camYaw, camPitch, viewMode, lookActive }) {
        let touchingWater = false;
        let headUnderwater = false;
        let camYawDelta = 0;

        if (boatInfo.inBoat) {
            px = boatInfo.seatX; py = boatInfo.seatY; pz = boatInfo.seatZ;
            vy = 0; onGround = false; playerYaw = boatInfo.boatYaw;
            walkSpeed = 0; touchingWater = true;

            if (!lookActive && Math.abs(boatInfo.turnDelta) > 0.0001) {
                camYawDelta = boatInfo.turnDelta * 0.85;
            }
            const nextCamYaw = camYaw + camYawDelta;
            headYaw += wrapAngle(nextCamYaw - headYaw) * (1 - Math.exp(-16 * dt));
            headPitch += (Math.max(-0.85, Math.min(0.85, -camPitch)) - headPitch) * (1 - Math.exp(-16 * dt));
        } else {
            const wDep = Math.max(0, WATER_Y - py);
            touchingWater = wDep > 0.03;
            const shW = touchingWater && wDep <= 0.98;
            const dpS = wDep > 0.98;
            headUnderwater = (py + 1.55) < WATER_Y;
            const spd = dpS ? 3.8 : shW ? 4.4 : 5.4;

            if (touchingWater && !wasTouchingWater) {
                spawnRipple(px, pz, 1.45);
                if (vy < -1.8 || wDep > 0.55) {
                    stormAudio?.playSwimThrough?.(headUnderwater, 1.15);
                } else {
                    stormAudio?.playWadingStep?.(headUnderwater, 1.0);
                }
                lastWakeTime = lastStepSfxTime = lastStrokeSfxTime = currentTime;
            }
            wasTouchingWater = touchingWater;

            const fX = -Math.sin(camYaw), fZ = -Math.cos(camYaw);
            const rX = Math.cos(camYaw), rZ = -Math.sin(camYaw);
            const vx = (rX * moveX - fX * moveY) * spd;
            const vz = (rZ * moveX - fZ * moveY) * spd;

            let hitW = false;
            if (!collidesPlayer(px + vx * dt, py, pz)) px += vx * dt; else hitW = true;
            if (!collidesPlayer(px, py, pz + vz * dt)) pz += vz * dt; else hitW = true;
            px = Math.max(4, Math.min(WX - 4, px));
            pz = Math.max(4, Math.min(WZ - 4, pz));

            if (dpS) {
                if (wantJump) {
                    if (wDep < 1.38 && hitW) {
                        vy = 7.6;
                        stormAudio?.playSwimThrough?.(false, 0.95);
                    } else {
                        vy += 12.2 * dt;
                    }
                } else if (wantDive) {
                    vy -= 11.2 * dt;
                } else {
                    vy -= 3.2 * dt;
                }
                vy *= Math.exp(-5 * dt);
                onGround = false;
            } else {
                if (wantJump && onGround) {
                    vy = 8.1; onGround = false;
                    if (shW) {
                        spawnRipple(px, pz, 1.25);
                        stormAudio?.playSwimThrough?.(false, 0.85);
                    }
                }
                vy -= 20 * dt;
            }

            if (!collidesPlayer(px, py + vy * dt, pz)) {
                py += vy * dt; onGround = false;
            } else {
                if (vy < 0) onGround = true;
                vy = 0;
            }

            if (resolveBoatCollision) {
                const bc = resolveBoatCollision(px, py, pz, 0.28);
                if (bc.collided) {
                    px = bc.x; pz = bc.z;
                    if (bc.onDeck) { py = bc.y; if (vy < 0) vy = 0; onGround = true; }
                    else { hitW = true; }
                }
            }

            const hSpd = Math.hypot(vx, vz);
            let dHY = camYaw;
            let dHP = Math.max(-1, Math.min(1, -camPitch));

            if (hSpd > 0.15) {
                const mYaw = Math.atan2(-vx, -vz);
                playerYaw += wrapAngle(mYaw - playerYaw) * (1 - Math.exp(-12 * dt));
                walkPhase += dt * (dpS ? 7.5 : 10);
                walkSpeed = Math.min(1, hSpd / spd);

                if (Math.abs(wrapAngle(mYaw - camYaw)) > 1.22) {
                    headFacingUser = true;
                    dHY = playerYaw + Math.max(-0.55, Math.min(0.55, wrapAngle(camYaw + Math.PI - playerYaw)));
                    dHP = Math.max(-0.55, Math.min(0.55, camPitch * 0.65));
                } else {
                    headFacingUser = false;
                }
            } else {
                walkSpeed *= Math.exp(-10 * dt);
                if (headFacingUser) {
                    dHY = playerYaw + Math.max(-0.55, Math.min(0.55, wrapAngle(camYaw + Math.PI - playerYaw)));
                    dHP = Math.max(-0.55, Math.min(0.55, camPitch * 0.65));
                } else {
                    const nOff = wrapAngle(headYaw - playerYaw);
                    if (Math.abs(nOff) > 0.78) playerYaw += (nOff - Math.sign(nOff) * 0.78) * (1 - Math.exp(-14 * dt));
                }
            }

            headYaw += wrapAngle(dHY - headYaw) * (1 - Math.exp(-16 * dt));
            headPitch += (dHP - headPitch) * (1 - Math.exp(-16 * dt));

            if (viewMode === 2) { playerYaw = camYaw; headYaw = camYaw; headFacingUser = false; }

            const totM = Math.hypot(hSpd, vy * 0.7);
            if (touchingWater && totM > 0.18) {
                const wInt = headUnderwater ? 0.34 : 0.24;
                if (currentTime - lastWakeTime >= wInt) {
                    if (headUnderwater) {
                        const s = Math.min(1.15, 0.35 + totM * 0.18) * Math.exp(-Math.max(0, WATER_Y - (py + 1.55)) * 0.32);
                        if (s > 0.08) spawnRipple(px, pz, -s);
                    } else {
                        stepSide = -stepSide;
                        spawnRipple(
                            px + Math.cos(playerYaw) * 0.18 * stepSide,
                            pz - Math.sin(playerYaw) * 0.18 * stepSide,
                            Math.min(1.1, 0.32 + totM * 0.16)
                        );
                    }
                    lastWakeTime = currentTime;
                }

                if (headUnderwater) {
                    if (totM > 3.2 && currentTime - lastStrokeSfxTime >= 0.46) {
                        stormAudio?.playSwimThrough?.(true, 0.9);
                        lastStrokeSfxTime = currentTime;
                    } else if (currentTime - lastStrokeSfxTime >= 0.42) {
                        stormAudio?.playUnderwaterWander?.(Math.min(1.1, 0.55 + totM * 0.16));
                        lastStrokeSfxTime = currentTime;
                    }
                } else if (shW && onGround) {
                    if (currentTime - lastStepSfxTime >= 0.32) {
                        stormAudio?.playWadingStep?.(false, Math.min(1.15, 0.65 + hSpd * 0.12));
                        lastStepSfxTime = currentTime;
                    }
                } else if (dpS && currentTime - lastStrokeSfxTime >= 0.46) {
                    stormAudio?.playSwimThrough?.(false, 0.92);
                    lastStrokeSfxTime = currentTime;
                }
            } else {
                lastStepSfxTime = 0;
                lastStrokeSfxTime = 0;
            }
        }

        const headRelYaw = Math.max(-0.88, Math.min(0.88, wrapAngle(headYaw - playerYaw)));
        return { touchingWater, headUnderwater, headRelYaw, camYawDelta };
    }

    function renderRasterPass(encoder, colorView, width, height, {
        cam, viewMode, boatInfo, rainAmount, unifiedFill, flash, bolt, stormDark, wetness, depthView
    }) {
        if (viewMode === 2) return;
        if (!meshReady || !pipeline || !partUniformBuffer || !steveTexView || !bindGroups[0]) return;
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

        const inBoat = Boolean(boatInfo.inBoat);
        const bodyYaw = inBoat ? boatInfo.boatYaw : playerYaw;
        const bPitch = inBoat ? (boatInfo.pitch || 0) : 0;
        const bRoll = inBoat ? (boatInfo.roll || 0) : 0;
        const bLean = inBoat ? (boatInfo.bodyLean || 0) : 0;
        const eq = boatInfo.paddleEquip || 0;
        const gr = boatInfo.grabReach || 0;

        // Root transform: position -> yaw -> boat pitch/roll around seat -> scale
        let rootMat = mat4Identity();
        rootMat = mat4Multiply(rootMat, mat4Translate(px, py, pz));
        rootMat = mat4Multiply(rootMat, mat4RotY(bodyYaw));
        if (inBoat) {
            rootMat = mat4Multiply(rootMat, mat4Translate(0, 0.55, 0));
            rootMat = mat4Multiply(rootMat, mat4RotZ(bRoll));
            rootMat = mat4Multiply(rootMat, mat4RotX(bPitch));
            rootMat = mat4Multiply(rootMat, mat4Translate(0, -0.55, 0));
        }
        rootMat = mat4Multiply(rootMat, mat4Scale(steveScale, steveScale, steveScale));

        const sw = Math.sin(walkPhase) * Math.min(walkSpeed, 1.0) * 0.65;
        const headRelYaw = Math.max(-0.88, Math.min(0.88, wrapAngle(headYaw - playerYaw)));

        // Positive X rotation swings hanging limbs forward (-Z); negative swings back (+Z)
        const leftArmPitch  = inBoat ? (0.58 + eq * 0.42 + gr * 0.32 - (boatInfo.leftSweep || 0) * 0.85) : sw;
        const rightArmPitch = inBoat ? (0.58 + eq * 0.42 + gr * 0.32 - (boatInfo.rightSweep || 0) * 0.85) : -sw;
        const leftArmRoll   = inBoat ? (-0.22 - eq * 0.16) : -0.04;
        const rightArmRoll  = inBoat ? (0.22 + eq * 0.16) : 0.04;
        const leftLegPitch  = inBoat ? 1.38 : -sw;
        const rightLegPitch = inBoat ? 1.38 : sw;
        const leftLegRoll   = inBoat ? -0.14 : 0;
        const rightLegRoll  = inBoat ? 0.14 : 0;

        // Waist hierarchy (Head, Body, Arms inherit waist pivot + upper-body lean)
        let waistMat = mat4Multiply(rootMat, mat4Translate(pivots.waist[0], pivots.waist[1], pivots.waist[2]));
        waistMat = mat4Multiply(waistMat, mat4RotX(bLean));

        let headMat = mat4Multiply(waistMat, mat4Translate(pivots.head[0], pivots.head[1], pivots.head[2]));
        headMat = mat4Multiply(headMat, mat4RotY(headRelYaw));
        headMat = mat4Multiply(headMat, mat4RotX(headPitch));

        const bodyMat = mat4Multiply(waistMat, mat4Translate(pivots.body[0], pivots.body[1], pivots.body[2]));

        let rightArmMat = mat4Multiply(waistMat, mat4Translate(pivots.right_arm[0], pivots.right_arm[1], pivots.right_arm[2]));
        rightArmMat = mat4Multiply(rightArmMat, mat4RotZ(rightArmRoll));
        rightArmMat = mat4Multiply(rightArmMat, mat4RotX(rightArmPitch));

        let leftArmMat = mat4Multiply(waistMat, mat4Translate(pivots.left_arm[0], pivots.left_arm[1], pivots.left_arm[2]));
        leftArmMat = mat4Multiply(leftArmMat, mat4RotZ(leftArmRoll));
        leftArmMat = mat4Multiply(leftArmMat, mat4RotX(leftArmPitch));

        let rightLegMat = mat4Multiply(rootMat, mat4Translate(pivots.right_leg[0], pivots.right_leg[1], pivots.right_leg[2]));
        rightLegMat = mat4Multiply(rightLegMat, mat4RotZ(rightLegRoll));
        rightLegMat = mat4Multiply(rightLegMat, mat4RotX(rightLegPitch));

        let leftLegMat = mat4Multiply(rootMat, mat4Translate(pivots.left_leg[0], pivots.left_leg[1], pivots.left_leg[2]));
        leftLegMat = mat4Multiply(leftLegMat, mat4RotZ(leftLegRoll));
        leftLegMat = mat4Multiply(leftLegMat, mat4RotX(leftLegPitch));

        const partModels = [headMat, bodyMat, rightArmMat, leftArmMat, rightLegMat, leftLegMat];
        const underCam = cam.y < WATER_Y ? 1.0 : 0.0;

        for (let i = 0; i < PART_KEYS.length; i++) {
            partUniformData.set(viewProj, 0);
            partUniformData.set(partModels[i], 16);
            partUniformData[32] = cam.x; partUniformData[33] = cam.y; partUniformData[34] = cam.z; partUniformData[35] = 0;
            partUniformData[36] = -0.24; partUniformData[37] = 0.54; partUniformData[38] = -0.806; partUniformData[39] = 0;
            partUniformData[40] = rainAmount; partUniformData[41] = unifiedFill; partUniformData[42] = flash; partUniformData[43] = bolt;
            partUniformData[44] = WATER_Y; partUniformData[45] = wetness; partUniformData[46] = stormDark; partUniformData[47] = underCam;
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

        for (let i = 0; i < PART_KEYS.length; i++) {
            const pb = partBuffers[PART_KEYS[i]];
            const bg = bindGroups[i];
            if (!pb?.buffer || pb.count === 0 || !bg) continue;
            pass.setBindGroup(0, bg);
            pass.setVertexBuffer(0, pb.buffer);
            pass.draw(pb.count);
        }
        pass.end();
    }

    function getState() {
        return {
            px, py, pz, playerYaw, walkPhase, walkSpeed, headPitch,
            headRelYaw: Math.max(-0.88, Math.min(0.88, wrapAngle(headYaw - playerYaw))),
            meshReady,
            hideWgslSteve: meshReady && Boolean(steveTexView)
        };
    }

    return { update, getState, applyBoardResult, resetHeadFacingUser, computeCameraState, renderRasterPass };
}
