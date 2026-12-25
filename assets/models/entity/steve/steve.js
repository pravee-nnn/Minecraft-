// @ts-nocheck
// assets/models/entity/steve/steve.js - Rasterized steve_mesh.json + 1000217732_* PBR + Minecraft 1st-person hands

import { wrapAngle, withTimeout } from "../../../../world.js";

const logLoad = (msg, type = "info") => {
    if (window.__logLoad) window.__logLoad(msg, type);
};

export const STEVE_PBR_PATHS = {
    meshJson: "./assets/models/entity/steve/steve_mesh.json",
    dir: "./assets/textures/entity/steve",
    prefix: "1000217732"
};

export const STEVE_WGSL_CODE = /* wgsl */ `
fn skinRectUV(uLoc: f32, vLoc: f32, px: f32, py: f32, pw: f32, ph: f32) -> vec2<f32> {
    let padU = 0.08 / max(pw, 1.0);
    let padV = 0.08 / max(ph, 1.0);
    let uc = clamp(uLoc, padU, 1.0 - padU);
    let vc = clamp(vLoc, padV, 1.0 - padV);
    return vec2<f32>((px + uc * pw) / 64.0, (py + vc * ph) / 64.0);
}

fn boxSkinUV(hp: vec3<f32>, ln: vec3<f32>, bMin: vec3<f32>, bMax: vec3<f32>, ox: f32, oy: f32, w: f32, h: f32, d: f32) -> vec2<f32> {
    let sz = max(bMax - bMin, vec3<f32>(0.0001));
    let fx = clamp((hp.x - bMin.x) / sz.x, 0.0, 1.0);
    let fy = clamp((bMax.y - hp.y) / sz.y, 0.0, 1.0);
    let fz = clamp((hp.z - bMin.z) / sz.z, 0.0, 1.0);
    if (ln.z < -0.5) { return skinRectUV(1.0 - fx, fy, ox + d, oy + d, w, h); }
    if (ln.z > 0.5)  { return skinRectUV(fx, fy, ox + d + w + d, oy + d, w, h); }
    if (ln.x > 0.5)  { return skinRectUV(1.0 - fz, fy, ox, oy + d, d, h); }
    if (ln.x < -0.5) { return skinRectUV(fz, fy, ox + d + w, oy + d, d, h); }
    if (ln.y > 0.5)  { return skinRectUV(1.0 - fx, 1.0 - fz, ox + d, oy, w, d); }
    return skinRectUV(1.0 - fx, fz, ox + d + w, oy, w, d);
}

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

    let hip = vec3<f32>(0.0, 0.675, 0.0);
    let uRo = rotX(ro - hip, -bLean) + hip;
    let uRd = rotX(rd, -bLean);

    let neck = vec3<f32>(0.0, 1.35, 0.0);
    let hRo = rotX(rotY(uRo - neck, -hYaw), -hPitch);
    let hRd = rotX(rotY(uRd, -hYaw), -hPitch);
    let hMin = vec3<f32>(-0.225, 0.0, -0.225);
    let hMax = vec3<f32>(0.225, 0.45, 0.225);
    let hH = intersectBox(hRo, hRd, hMin, hMax);
    if (hH.x > 0.0 && hH.x < best.dist) {
        best.hit = true;
        best.dist = hH.x;
        let hp = hRo + hRd * hH.x;
        let ln = hH.yzw;
        best.normal = normalize(rotY(rotZ(rotX(rotX(rotY(rotX(ln, hPitch), hYaw), bLean), bPitch), bRoll), bodyYaw));
        best.matId = 1u;
        best.uv = boxSkinUV(hp, ln, hMin, hMax, 0.0, 0.0, 8.0, 8.0, 8.0);
    }

    let tMin = vec3<f32>(-0.225, 0.675, -0.1125);
    let tMax = vec3<f32>(0.225, 1.35, 0.1125);
    let tH = intersectBox(uRo, uRd, tMin, tMax);
    if (tH.x > 0.0 && tH.x < best.dist) {
        best.hit = true;
        best.dist = tH.x;
        let hp = uRo + uRd * tH.x;
        let ln = tH.yzw;
        best.normal = normalize(rotY(rotZ(rotX(rotX(ln, bLean), bPitch), bRoll), bodyYaw));
        best.matId = 1u;
        best.uv = boxSkinUV(hp, ln, tMin, tMax, 16.0, 16.0, 8.0, 12.0, 4.0);
    }

    let aMin = vec3<f32>(-0.1125, -0.5625, -0.1125);
    let aMax = vec3<f32>(0.1125, 0.1125, 0.1125);
    for (var s = 0; s < 2; s++) {
        let side = select(-1.0, 1.0, s == 1);
        let aP = select(lAP, rAP, s == 1);
        let aS = select(lAS, rAS, s == 1);
        let piv = vec3<f32>(side * 0.3375, 1.2375, 0.0);
        let aRo = rotX(rotZ(uRo - piv, -aS), aP);
        let aRd = rotX(rotZ(uRd, -aS), aP);
        let aH = intersectBox(aRo, aRd, aMin, aMax);
        if (aH.x > 0.0 && aH.x < best.dist) {
            best.hit = true;
            best.dist = aH.x;
            let hp = aRo + aRd * aH.x;
            let ln = aH.yzw;
            best.normal = normalize(rotY(rotZ(rotX(rotX(rotZ(rotX(ln, -aP), aS), bLean), bPitch), bRoll), bodyYaw));
            best.matId = 1u;
            best.uv = boxSkinUV(hp, ln, aMin, aMax, select(32.0, 40.0, s == 1), select(48.0, 16.0, s == 1), 4.0, 12.0, 4.0);
        }
    }

    let lMin = vec3<f32>(-0.1125, -0.675, -0.1125);
    let lMax = vec3<f32>(0.1125, 0.0, 0.1125);
    for (var s = 0; s < 2; s++) {
        let side = select(-1.0, 1.0, s == 1);
        let lA = select(select(-sw, sw, s == 1), -1.42, inBoat);
        let piv = vec3<f32>(side * 0.1125, 0.675, 0.0);
        let lRo = rotX(ro - piv, lA);
        let lRd = rotX(rd, lA);
        let lH = intersectBox(lRo, lRd, lMin, lMax);
        if (lH.x > 0.0 && lH.x < best.dist) {
            best.hit = true;
            best.dist = lH.x;
            let hp = lRo + lRd * lH.x;
            let ln = lH.yzw;
            best.normal = normalize(rotY(rotZ(rotX(rotX(ln, -lA), bPitch), bRoll), bodyYaw));
            best.matId = 1u;
            best.uv = boxSkinUV(hp, ln, lMin, lMax, select(16.0, 0.0, s == 1), select(48.0, 16.0, s == 1), 4.0, 12.0, 4.0);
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

    let mip = clamp(log2(max(sh.dist * 0.12, 1.0)), 0.0, 2.0);
    var alb = srgbToLinear(textureSampleLevel(texArray, texSampler, sh.uv, 13, mip).rgb);
    let pb = textureSampleLevel(texArray, texSampler, sh.uv, 15, mip);
    let ao = mix(0.45, 1.0, pb.r);
    let n = normalize(sh.normal);

    alb = mix(alb, pow(max(alb, vec3<f32>(0.001)), vec3<f32>(1.12)) * 0.72, wet * 0.65);

    let ndl = max(dot(n, sunDir), 0.0);
    let shd = select(1.0, traceShadow(sh.hitPos + n * 0.02, sunDir, false), ndl > 0.01 && overcast < 0.88);
    let skyAmb = mix(vec3<f32>(0.24, 0.30, 0.38), vec3<f32>(0.54, 0.66, 0.82), n.y * 0.5 + 0.5)
               * mix(0.64, 0.94, overcast);

    var col = alb * (vec3<f32>(1.72, 1.54, 1.30) * ndl * shd * (1.0 - overcast * 0.82) + skyAmb * ao);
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
    waterInfo: vec4<f32>,
    partInfo: vec4<f32>,
};

@group(0) @binding(0) var<uniform> sp: StevePassUniforms;
@group(0) @binding(1) var steveSampler: sampler;
@group(0) @binding(2) var baseTex: texture_2d<f32>;
@group(0) @binding(3) var normTex: texture_2d<f32>;
@group(0) @binding(4) var pbrTex: texture_2d<f32>;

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
    return mix(hor, zen, pow(max(elev, 0.0001), 0.52)) + vec3<f32>(0.28, 0.31, 0.42) * flash * 0.55;
}

@fragment fn fsSteve(in: VSOut) -> @location(0) vec4<f32> {
    let texel = textureSample(baseTex, steveSampler, in.uv);
    let normSample = textureSample(normTex, steveSampler, in.uv);
    let pbrSample = textureSample(pbrTex, steveSampler, in.uv);
    let dPosX = dpdx(in.worldPos);
    let dPosY = dpdy(in.worldPos);
    let dUvX = dpdx(in.uv);
    let dUvY = dpdy(in.uv);

    if (texel.a < 0.05) { discard; }
    if (sp.partInfo.x > 0.5 && max(max(texel.r, texel.g), texel.b) < 0.02) { discard; }

    let toCam = sp.camPos.xyz - in.worldPos;
    let dist = length(toCam);
    let V = toCam / max(dist, 0.0001);

    var geoN = normalize(in.normal);
    if (dot(geoN, V) < 0.0) { geoN = -geoN; }

    var n = geoN;
    if (sp.partInfo.y > 0.5) {
        let det = dUvX.x * dUvY.y - dUvX.y * dUvY.x;
        if (abs(det) > 1e-7) {
            let invDet = 1.0 / det;
            let rawT = (dPosX * dUvY.y - dPosY * dUvX.y) * invDet;
            let rawB = (dPosY * dUvX.x - dPosX * dUvY.x) * invDet;
            let orthoT = rawT - geoN * dot(geoN, rawT);
            let tLen = length(orthoT);
            if (tLen > 1e-5) {
                let T = orthoT / tLen;
                let B = normalize(cross(geoN, T)) * select(1.0, -1.0, dot(cross(geoN, T), rawB) < 0.0);
                let nStr = mix(0.28, 0.78, 1.0 - smoothstep(1.0, 14.0, dist));
                let tn = (normSample.rgb * 2.0 - 1.0) * vec3<f32>(nStr, nStr, 1.0);
                n = normalize(T * tn.x + B * tn.y + geoN * max(tn.z, 0.1));
            }
        }
    }

    let sunDir = normalize(sp.sunDir.xyz);
    let rain = sp.weather.x;
    let flash = sp.weather.z;
    let waterY = sp.waterInfo.x;
    let wet = sp.waterInfo.y;
    let overcast = max(sp.waterInfo.z, rain * 0.85);

    var alb = pow(max(texel.rgb, vec3<f32>(0.001)), vec3<f32>(2.2));
    let ao = select(1.0, mix(0.46, 1.0, pbrSample.r), sp.partInfo.z > 0.5);
    var rough = select(0.74, clamp(pbrSample.g, 0.12, 0.96), sp.partInfo.z > 0.5);
    let met = select(0.0, clamp(pbrSample.b, 0.0, 1.0), sp.partInfo.z > 0.5);

    let waterSoak = 1.0 - smoothstep(waterY - 0.04, waterY + 0.28, in.worldPos.y);
    let wMix = clamp(max(wet * 0.72, waterSoak), 0.0, 1.0);
    alb = mix(alb, pow(max(alb, vec3<f32>(0.0005)), vec3<f32>(1.12)) * 0.68, wMix * 0.65);
    rough = mix(rough, 0.18, wMix * 0.75);

    let ndl = max(dot(n, sunDir), 0.0);
    let H = normalize(sunDir + V);
    let ndv = max(dot(n, V), 0.001);
    let ndh = max(dot(n, H), 0.0);
    let hdv = max(dot(H, V), 0.0);

    let F0 = mix(vec3<f32>(0.04), alb, met);
    let F = F0 + (1.0 - F0) * pow(max(1.0 - hdv, 0.0), 5.0);
    let a2 = pow(rough, 4.0);
    let D = a2 / max(3.14159 * pow(ndh * ndh * (a2 - 1.0) + 1.0, 2.0), 0.0001);
    let k = pow(rough + 1.0, 2.0) / 8.0;
    let G = (ndv / (ndv * (1.0 - k) + k)) * (ndl / (ndl * (1.0 - k) + k));

    let skyAmb = mix(vec3<f32>(0.24, 0.30, 0.38), vec3<f32>(0.56, 0.68, 0.84), n.y * 0.5 + 0.5)
               * mix(0.66, 0.94, overcast);

    var col = ((1.0 - F) * (1.0 - met) * alb + (D * G * F) / max(4.0 * ndv * ndl, 0.001))
            * vec3<f32>(1.78, 1.58, 1.32) * ndl * (1.0 - overcast * 0.82)
            + alb * skyAmb * ao;

    if (wMix > 0.05) {
        let R = reflect(-V, n);
        let skyRefl = evalSteveSkyRefl(R, overcast, flash);
        let fres = 0.02 + 0.55 * pow(max(1.0 - ndv, 0.0), 4.5);
        col = col + skyRefl * fres * wMix * 0.42 * ao;
    }

    if (flash > 0.002) {
        let az = sp.partInfo.w;
        let bDir = normalize(vec3<f32>(-sin(az), 0.55, -cos(az)));
        col = col + alb * vec3<f32>(0.85, 0.88, 1.15) * max(dot(n, bDir), 0.15) * flash * 1.45;
    }

    if (in.worldPos.y < waterY) {
        let travel = max(0.0, waterY - in.worldPos.y) * 1.4 + dist * 0.15;
        let ab = exp(-vec3<f32>(0.24, 0.072, 0.042) * travel);
        col = col * ab + mix(vec3<f32>(0.015, 0.14, 0.22), vec3<f32>(0.010, 0.075, 0.125), overcast) * (1.0 - ab);
    }

    if (sp.waterInfo.w < 0.5) {
        let fogCol = evalSteveSkyRefl(vec3<f32>(-V.x, max(-V.y, 0.0), -V.z), overcast, flash);
        col = mix(col, fogCol, clamp(1.0 - exp(-dist * dist * mix(0.000036, 0.00010, overcast)), 0.0, 0.78));
    }

    let mapped = clamp((col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14), vec3<f32>(0.0), vec3<f32>(1.0));
    return vec4<f32>(pow(max(mapped, vec3<f32>(0.0)), vec3<f32>(1.0 / 2.2)), 1.0);
}
`;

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

function makeSolidTexView(device, rgba, label) {
    const tex = device.createTexture({
        label,
        size: [1, 1, 1],
        format: "rgba8unorm",
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST
    });
    device.queue.writeTexture({ texture: tex }, new Uint8Array(rgba), { bytesPerRow: 4 }, [1, 1, 1]);
    return tex.createView();
}

const STEVE_PARTS = [
    { key: "head", outer: 0, fallbackPivot: [0.0, 1.5, 0.0] },
    { key: "hat_layer", outer: 1, fallbackPivot: [0.0, 1.5, 0.0] },
    { key: "body", outer: 0, fallbackPivot: [0.0, 1.5, 0.0] },
    { key: "body_layer", outer: 1, fallbackPivot: [0.0, 1.5, 0.0] },
    { key: "right_arm", outer: 0, fallbackPivot: [0.3125, 1.375, 0.0] },
    { key: "right_arm_layer", outer: 1, fallbackPivot: [0.3125, 1.375, 0.0] },
    { key: "left_arm", outer: 0, fallbackPivot: [-0.3125, 1.375, 0.0] },
    { key: "left_arm_layer", outer: 1, fallbackPivot: [-0.3125, 1.375, 0.0] },
    { key: "right_leg", outer: 0, fallbackPivot: [0.11875, 0.75, 0.0] },
    { key: "right_leg_layer", outer: 1, fallbackPivot: [0.11875, 0.75, 0.0] },
    { key: "left_leg", outer: 0, fallbackPivot: [-0.11875, 0.75, 0.0] },
    { key: "left_leg_layer", outer: 1, fallbackPivot: [-0.11875, 0.75, 0.0] }
];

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

    let meshReady = false;
    let texturesReady = false;
    let hasNormalMap = 0;
    let hasPbrMap = 0;
    let pipeline = null, bindGroupLayout = null, sampler = null;
    let baseTexView = null, normTexView = null, pbrTexView = null;
    const partBuffers = {};
    const uniformStride = 256;
    const partUniformBuffer = (device && typeof GPUBufferUsage !== "undefined")
        ? device.createBuffer({
            label: "Steve Part Uniforms",
            size: uniformStride * STEVE_PARTS.length,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        })
        : null;
    const partUniformData = new Float32Array(64);
    let bindGroups = [];

    function rebuildBindGroups() {
        if (!device || !bindGroupLayout || !sampler || !baseTexView || !normTexView || !pbrTexView || !partUniformBuffer) return;
        bindGroups = STEVE_PARTS.map((_, i) => device.createBindGroup({
            layout: bindGroupLayout,
            entries: [
                { binding: 0, resource: { buffer: partUniformBuffer, offset: i * uniformStride, size: uniformStride } },
                { binding: 1, resource: sampler },
                { binding: 2, resource: baseTexView },
                { binding: 3, resource: normTexView },
                { binding: 4, resource: pbrTexView }
            ]
        }));
    }

    async function fetchAnyBitmap(urls) {
        for (const url of urls) {
            try {
                const res = await withTimeout(fetch(url), 2500, null);
                if (!res || !res.ok) continue;
                const blob = await withTimeout(res.blob(), 2500, null);
                if (!blob) continue;
                const bmp = await withTimeout(createImageBitmap(blob), 2500, null);
                if (bmp) return bmp;
            } catch {}
        }
        return null;
    }

    (async () => {
        if (!device || !format || !partUniformBuffer) return;
        try {
            sampler = device.createSampler({
                magFilter: "linear",
                minFilter: "linear",
                mipmapFilter: "linear",
                addressModeU: "clamp-to-edge",
                addressModeV: "clamp-to-edge"
            });

            baseTexView = makeSolidTexView(device, [199, 143, 107, 255], "steve_base_fb");
            normTexView = makeSolidTexView(device, [128, 128, 255, 255], "steve_norm_fb");
            pbrTexView = makeSolidTexView(device, [255, 190, 0, 128], "steve_pbr_fb");

            bindGroupLayout = device.createBindGroupLayout({
                label: "Steve BindGroupLayout",
                entries: [
                    { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: "uniform" } },
                    { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: { type: "filtering" } },
                    { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "float" } },
                    { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "float" } },
                    { binding: 4, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "float" } }
                ]
            });

            const mod = device.createShaderModule({ label: "Steve Mesh PBR Shader", code: STEVE_RASTER_WGSL });
            const comp = await mod.getCompilationInfo();
            const errs = comp.messages.filter((m) => m.type === "error");
            if (errs.length) {
                logLoad("Steve shader error: " + errs.map((m) => "L" + m.lineNum + ": " + m.message).join(" | "), "err");
                return;
            }

            pipeline = await device.createRenderPipelineAsync({
                label: "Steve Mesh PBR Pipeline",
                layout: device.createPipelineLayout({ bindGroupLayouts: [bindGroupLayout] }),
                vertex: {
                    module: mod,
                    entryPoint: "vsSteve",
                    buffers: [{
                        arrayStride: 32,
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
            rebuildBindGroups();
        } catch (err) {
            logLoad("Steve pipeline init failed: " + err.message, "err");
            return;
        }

        const pbrPromise = (async () => {
            const { dir, prefix } = STEVE_PBR_PATHS;
            const keys = ["basecolor", "normal", "ao", "roughness", "metallic", "height", "bump"];
            const bmps = await Promise.all(keys.map((k) => fetchAnyBitmap([
                new URL("../../../textures/entity/steve/" + prefix + "_" + k + ".png", import.meta.url).href,
                dir + "/" + prefix + "_" + k + ".png",
                "assets/textures/entity/steve/" + prefix + "_" + k + ".png",
                "./" + prefix + "_" + k + ".png"
            ])));

            const [bBase, bNorm, bAo, bRough, bMet, bHeight, bBump] = bmps;
            const countOk = bmps.filter(Boolean).length;

            if (bBase) {
                const tex = device.createTexture({
                    label: "steve_basecolor",
                    size: [bBase.width, bBase.height, 1],
                    format: "rgba8unorm",
                    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT
                });
                device.queue.copyExternalImageToTexture({ source: bBase }, { texture: tex }, [bBase.width, bBase.height]);
                baseTexView = tex.createView();
                texturesReady = true;
            }

            if (bNorm) {
                const tex = device.createTexture({
                    label: "steve_normal",
                    size: [bNorm.width, bNorm.height, 1],
                    format: "rgba8unorm",
                    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT
                });
                device.queue.copyExternalImageToTexture({ source: bNorm }, { texture: tex }, [bNorm.width, bNorm.height]);
                normTexView = tex.createView();
                hasNormalMap = 1;
            }

            if (bAo || bRough || bMet || bHeight || bBump) {
                const refBmp = bAo || bRough || bMet || bHeight || bBump;
                const sz = Math.min(1024, refBmp.width || 512);
                const c = document.createElement("canvas");
                c.width = sz;
                c.height = sz;
                const ctx = c.getContext("2d", { willReadFrequently: true });
                const readCh = (bmp) => {
                    if (!bmp) return null;
                    ctx.clearRect(0, 0, sz, sz);
                    ctx.drawImage(bmp, 0, 0, sz, sz);
                    const d = ctx.getImageData(0, 0, sz, sz).data;
                    const out = new Uint8Array(sz * sz);
                    for (let i = 0; i < sz * sz; i++) out[i] = d[i * 4];
                    return out;
                };
                const aC = readCh(bAo), rC = readCh(bRough), mC = readCh(bMet);
                const hC = readCh(bHeight), buC = readCh(bBump);
                const packed = new Uint8Array(sz * sz * 4);
                for (let i = 0; i < sz * sz; i++) {
                    const o = i * 4;
                    packed[o] = aC ? aC[i] : 255;
                    packed[o + 1] = rC ? rC[i] : 190;
                    packed[o + 2] = mC ? mC[i] : 0;
                    packed[o + 3] = hC && buC ? Math.round(hC[i] * 0.65 + buC[i] * 0.35) : hC ? hC[i] : buC ? buC[i] : 128;
                }
                const tex = device.createTexture({
                    label: "steve_pbr_packed",
                    size: [sz, sz, 1],
                    format: "rgba8unorm",
                    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST
                });
                device.queue.writeTexture({ texture: tex }, packed, { bytesPerRow: sz * 4 }, [sz, sz, 1]);
                pbrTexView = tex.createView();
                hasPbrMap = 1;
                c.width = 1;
                c.height = 1;
            }

            for (const b of bmps) {
                if (b) b.close();
            }
            rebuildBindGroups();
            logLoad("Steve mesh PBR maps loaded: " + countOk + "/7", countOk > 0 ? "ok" : "warn");
        })();

        const meshPromise = (async () => {
            const candidates = [
                new URL("./steve_mesh.json", import.meta.url).href,
                "./assets/models/entity/steve/steve_mesh.json",
                "assets/models/entity/steve/steve_mesh.json",
                "./steve_mesh.json"
            ];
            for (const url of candidates) {
                try {
                    const res = await withTimeout(fetch(url), 3000, null);
                    if (!res || !res.ok) continue;
                    const data = await res.json();
                    if (!data || !data.groups) continue;

                    let loadedGroups = 0;
                    for (const part of STEVE_PARTS) {
                        const g = data.groups[part.key];
                        if (!g || !Array.isArray(g.vertices) || g.vertices.length < 24) continue;
                        const arr = new Float32Array(g.vertices);
                        const buf = device.createBuffer({
                            label: "steve_" + part.key + "_vb",
                            size: arr.byteLength,
                            usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST
                        });
                        device.queue.writeBuffer(buf, 0, arr);
                        partBuffers[part.key] = {
                            buffer: buf,
                            count: arr.length / 8,
                            pivot: Array.isArray(g.pivot) && g.pivot.length === 3 ? g.pivot : part.fallbackPivot
                        };
                        loadedGroups++;
                    }
                    if (loadedGroups > 0) {
                        meshReady = true;
                        logLoad("Loaded Steve mesh: " + url + " (" + loadedGroups + " parts)", "ok");
                        return;
                    }
                } catch (err) {
                    logLoad("steve_mesh.json error (" + url + "): " + err.message, "warn");
                }
            }
            logLoad("steve_mesh.json not found (using raymarch fallback)", "warn");
        })();

        await Promise.all([pbrPromise, meshPromise]);
    })();

    function resetHeadFacingUser() {
        headFacingUser = false;
    }

    function applyBoardResult(r) {
        if (!r) return;
        px = r.px;
        py = r.py;
        pz = r.pz;
        vy = r.vy;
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
            px = boatInfo.seatX;
            py = boatInfo.seatY;
            pz = boatInfo.seatZ;
            vy = 0;
            onGround = false;
            playerYaw = boatInfo.boatYaw;
            walkSpeed = 0;
            touchingWater = true;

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
                stormAudio.playSwimThrough(headUnderwater, 1.15);
                lastWakeTime = lastStrokeSfxTime = currentTime;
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
                    if (wDep < 1.38 && hitW) { vy = 7.6; stormAudio.playSwimThrough(false, 0.95); }
                    else { vy += 12.2 * dt; }
                } else if (wantDive) {
                    vy -= 11.2 * dt;
                } else {
                    vy -= 3.2 * dt;
                }
                vy *= Math.exp(-5 * dt);
                onGround = false;
            } else {
                if (wantJump && onGround) {
                    vy = 8.1;
                    onGround = false;
                    if (shW) { spawnRipple(px, pz, 1.25); stormAudio.playWadingStep(false); }
                }
                vy -= 20 * dt;
            }

            if (!collidesPlayer(px, py + vy * dt, pz)) {
                py += vy * dt;
                onGround = false;
            } else {
                if (vy < 0) onGround = true;
                vy = 0;
            }

            if (resolveBoatCollision) {
                const bc = resolveBoatCollision(px, py, pz, 0.28);
                if (bc.collided) {
                    px = bc.x;
                    pz = bc.z;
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
                    if (Math.abs(nOff) > 0.78) {
                        playerYaw += (nOff - Math.sign(nOff) * 0.78) * (1 - Math.exp(-14 * dt));
                    }
                }
            }

            headYaw += wrapAngle(dHY - headYaw) * (1 - Math.exp(-16 * dt));
            headPitch += (dHP - headPitch) * (1 - Math.exp(-16 * dt));

            if (viewMode === 2) {
                playerYaw = camYaw;
                headYaw = camYaw;
                headFacingUser = false;
            }

            const totM = Math.hypot(hSpd, vy * 0.7);
            if (touchingWater && totM > 0.25) {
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
                    if (currentTime - lastStrokeSfxTime >= 0.48) {
                        stormAudio.playUnderwaterWander();
                        lastStrokeSfxTime = currentTime;
                    }
                } else if (shW && onGround) {
                    if (currentTime - lastStepSfxTime >= 0.38) {
                        stormAudio.playWadingStep(false);
                        lastStepSfxTime = currentTime;
                    }
                } else if (dpS && currentTime - lastStrokeSfxTime >= 0.52) {
                    stormAudio.playSwimThrough(false, 0.85);
                    lastStrokeSfxTime = currentTime;
                }
            }
        }

        const headRelYaw = Math.max(-0.88, Math.min(0.88, wrapAngle(headYaw - playerYaw)));
        return { touchingWater, headUnderwater, headRelYaw, camYawDelta };
    }

    function renderRasterPass(encoder, colorView, width, height, {
        cam, boatInfo, viewMode, rainAmount, unifiedFill, flash, bolt, boltAzimuth, stormDark, wetness, depthView
    }) {
        if (!meshReady || !pipeline || !partUniformBuffer || bindGroups.length === 0 || !depthView) return;

        const aspect = width / Math.max(1, height);
        const fov = 2 * Math.atan(1.0 / 1.15);
        const proj = mat4Perspective(fov, aspect, 0.1, 240.0);
        const fx = -Math.sin(cam.lookYaw) * Math.cos(cam.lookPitch);
        const fy = -Math.sin(cam.lookPitch);
        const fz = -Math.cos(cam.lookYaw) * Math.cos(cam.lookPitch);
        const view = mat4LookAt(cam.x, cam.y, cam.z, cam.x + fx, cam.y + fy, cam.z + fz);
        const viewProj = mat4Multiply(proj, view);
        const inBoat = Boolean(boatInfo && boatInfo.inBoat);
        const underCam = cam.y < WATER_Y ? 1.0 : 0.0;

        // First-person Minecraft hands
        if (viewMode === 2) {
            let camMat = mat4Identity();
            camMat = mat4Multiply(camMat, mat4Translate(cam.x, cam.y, cam.z));
            camMat = mat4Multiply(camMat, mat4RotY(cam.lookYaw));
            camMat = mat4Multiply(camMat, mat4RotX(cam.lookPitch));

            const bobX = Math.cos(walkPhase) * walkSpeed * 0.035;
            const bobY = Math.abs(Math.sin(walkPhase)) * walkSpeed * 0.04;
            const fpParts = inBoat
                ? ["right_arm", "right_arm_layer", "left_arm", "left_arm_layer"]
                : ["right_arm", "right_arm_layer"];

            const pass = encoder.beginRenderPass({
                colorAttachments: [{ view: colorView, loadOp: "load", storeOp: "store" }],
                depthStencilAttachment: { view: depthView, depthLoadOp: "load", depthStoreOp: "store" }
            });
            pass.setPipeline(pipeline);

            for (let i = 0; i < STEVE_PARTS.length; i++) {
                const p = STEVE_PARTS[i];
                if (!fpParts.includes(p.key)) continue;
                const pb = partBuffers[p.key];
                if (!pb || pb.count === 0 || !bindGroups[i]) continue;

                const isRight = p.key.startsWith("right_arm");
                const side = isRight ? 1 : -1;
                const rowOff = inBoat
                    ? (isRight ? (boatInfo.rightSweep || 0) : (boatInfo.leftSweep || 0)) * 0.16
                    : 0;

                let handMat = mat4Multiply(camMat, mat4Translate(side * 0.44 + bobX * side, -0.46 - bobY, -0.62 - rowOff));
                handMat = mat4Multiply(handMat, mat4RotX(-0.95 + (inBoat ? rowOff * 1.4 : 0)));
                handMat = mat4Multiply(handMat, mat4RotY(side * 0.25));
                handMat = mat4Multiply(handMat, mat4Scale(0.75, 0.75, 0.75));
                handMat = mat4Multiply(handMat, mat4Translate(-pb.pivot[0], -pb.pivot[1], -pb.pivot[2]));

                partUniformData.set(viewProj, 0);
                partUniformData.set(handMat, 16);
                partUniformData[32] = cam.x;
                partUniformData[33] = cam.y;
                partUniformData[34] = cam.z;
                partUniformData[35] = 0;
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
                partUniformData[48] = p.outer;
                partUniformData[49] = hasNormalMap;
                partUniformData[50] = hasPbrMap;
                partUniformData[51] = boltAzimuth || 0;
                device.queue.writeBuffer(partUniformBuffer, i * uniformStride, partUniformData);

                pass.setBindGroup(0, bindGroups[i]);
                pass.setVertexBuffer(0, pb.buffer);
                pass.draw(pb.count);
            }
            pass.end();
            return;
        }

        const bodyYaw = inBoat ? boatInfo.boatYaw : playerYaw;
        const bPitch = inBoat ? (boatInfo.pitch || 0) : 0;
        const bRoll = inBoat ? (boatInfo.roll || 0) : 0;
        const bLean = inBoat ? (boatInfo.bodyLean || 0) : 0;
        const eq = (boatInfo && boatInfo.paddleEquip) || 0;
        const gr = (boatInfo && boatInfo.grabReach) || 0;

        let rootMat = mat4Identity();
        rootMat = mat4Multiply(rootMat, mat4Translate(px, py, pz));
        rootMat = mat4Multiply(rootMat, mat4RotY(bodyYaw));
        if (inBoat) {
            rootMat = mat4Multiply(rootMat, mat4Translate(0, 0.55, 0));
            rootMat = mat4Multiply(rootMat, mat4RotZ(bRoll));
            rootMat = mat4Multiply(rootMat, mat4RotX(bPitch));
            rootMat = mat4Multiply(rootMat, mat4Translate(0, -0.55, 0));
        }
        rootMat = mat4Multiply(rootMat, mat4RotY(Math.PI));
        rootMat = mat4Multiply(rootMat, mat4Scale(0.90, 0.90, 0.90));

        let upperMat = mat4Multiply(rootMat, mat4Translate(0, 0.75, 0));
        upperMat = mat4Multiply(upperMat, mat4RotX(-bLean));
        upperMat = mat4Multiply(upperMat, mat4Translate(0, -0.75, 0));

        const sw = Math.sin(walkPhase) * Math.min(walkSpeed, 1.0) * 0.65;
        const headRelYaw = Math.max(-0.88, Math.min(0.88, wrapAngle(headYaw - playerYaw)));

        const rArmPitch = inBoat ? (-0.58 - eq * 0.42 - gr * 0.32 + (boatInfo.rightSweep || 0) * 0.85) : -sw;
        const lArmPitch = inBoat ? (-0.58 - eq * 0.42 - gr * 0.32 + (boatInfo.leftSweep || 0) * 0.85) : sw;
        const rArmSplay = inBoat ? (0.20 + eq * 0.16) : 0.0;
        const lArmSplay = inBoat ? (-0.20 - eq * 0.16) : 0.0;
        const rLegPitch = inBoat ? -1.42 : sw;
        const lLegPitch = inBoat ? -1.42 : -sw;

        const pivotRot = (parent, pv, rx, ry, rz) => {
            let m = mat4Multiply(parent, mat4Translate(pv[0], pv[1], pv[2]));
            if (ry) m = mat4Multiply(m, mat4RotY(ry));
            if (rz) m = mat4Multiply(m, mat4RotZ(rz));
            if (rx) m = mat4Multiply(m, mat4RotX(rx));
            return mat4Multiply(m, mat4Translate(-pv[0], -pv[1], -pv[2]));
        };

        const headPv = (partBuffers.head && partBuffers.head.pivot) || [0, 1.5, 0];
        const rArmPv = (partBuffers.right_arm && partBuffers.right_arm.pivot) || [0.3125, 1.375, 0];
        const lArmPv = (partBuffers.left_arm && partBuffers.left_arm.pivot) || [-0.3125, 1.375, 0];
        const rLegPv = (partBuffers.right_leg && partBuffers.right_leg.pivot) || [0.11875, 0.75, 0];
        const lLegPv = (partBuffers.left_leg && partBuffers.left_leg.pivot) || [-0.11875, 0.75, 0];

        const headMat = pivotRot(upperMat, headPv, -headPitch, headRelYaw, 0);
        const bodyMat = upperMat;
        const rArmMat = pivotRot(upperMat, rArmPv, rArmPitch, 0, rArmSplay);
        const lArmMat = pivotRot(upperMat, lArmPv, lArmPitch, 0, lArmSplay);
        const rLegMat = pivotRot(rootMat, rLegPv, rLegPitch, 0, 0);
        const lLegMat = pivotRot(rootMat, lLegPv, lLegPitch, 0, 0);

        const partMats = {
            head: headMat, hat_layer: headMat,
            body: bodyMat, body_layer: bodyMat,
            right_arm: rArmMat, right_arm_layer: rArmMat,
            left_arm: lArmMat, left_arm_layer: lArmMat,
            right_leg: rLegMat, right_leg_layer: rLegMat,
            left_leg: lLegMat, left_leg_layer: lLegMat
        };

        for (let i = 0; i < STEVE_PARTS.length; i++) {
            const p = STEVE_PARTS[i];
            if (!partBuffers[p.key]) continue;
            partUniformData.set(viewProj, 0);
            partUniformData.set(partMats[p.key], 16);
            partUniformData[32] = cam.x;
            partUniformData[33] = cam.y;
            partUniformData[34] = cam.z;
            partUniformData[35] = 0;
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
            partUniformData[48] = p.outer;
            partUniformData[49] = hasNormalMap;
            partUniformData[50] = hasPbrMap;
            partUniformData[51] = boltAzimuth || 0;
            device.queue.writeBuffer(partUniformBuffer, i * uniformStride, partUniformData);
        }

        const pass = encoder.beginRenderPass({
            colorAttachments: [{ view: colorView, loadOp: "load", storeOp: "store" }],
            depthStencilAttachment: { view: depthView, depthLoadOp: "load", depthStoreOp: "store" }
        });
        pass.setPipeline(pipeline);

        for (let i = 0; i < STEVE_PARTS.length; i++) {
            const p = STEVE_PARTS[i];
            const pb = partBuffers[p.key];
            if (!pb || pb.count === 0 || !bindGroups[i]) continue;
            pass.setBindGroup(0, bindGroups[i]);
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
            pbrMapsLoaded: texturesReady
        };
    }

    return { update, getState, applyBoardResult, resetHeadFacingUser, computeCameraState, renderRasterPass };
}
