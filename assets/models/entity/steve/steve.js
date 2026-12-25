// @ts-nocheck
// assets/models/entity/steve/steve.js — 2048x2048 steve.png + webgpu_mesh_v1 (steve_mesh.json) rasterizer, physics & zero-lag water SFX

import { wrapAngle, withTimeout } from "../../../../world.js";

export const STEVE_RENDER_MODES = Object.freeze({
    NORMAL: 0,
    SUNLIGHT: 1,
    MINECRAFT_WORLD: 2,
    AMBIENT_POM: 3
});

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
        let texCol = sampleTexRGBA(sh.uv, aL, sh.dist, 1.5).rgb;
        alb = srgbToLinear(texCol);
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
    modeInfo: vec4<f32>,  // x=renderMode, y=ambientBoost, z=pomStrength, w=keyBlack
};

@group(0) @binding(0) var<uniform> sp: StevePassUniforms;
@group(0) @binding(1) var steveSampler: sampler;
@group(0) @binding(2) var steveTex: texture_2d<f32>;

struct VSIn {
    @location(0) pos: vec3<f32>,
    @location(1) normal: vec3<f32>,
    @location(2) uv: vec2<f32>,
    @location(3) tangent: vec3<f32>,
    @location(4) uvBounds: vec4<f32>,
};

struct VSOut {
    @builtin(position) position: vec4<f32>,
    @location(0) worldPos: vec3<f32>,
    @location(1) normal: vec3<f32>,
    @location(2) uv: vec2<f32>,
    @location(3) tangent: vec3<f32>,
    @location(4) uvBounds: vec4<f32>,
};

@vertex fn vsSteve(in: VSIn) -> VSOut {
    let worldPos = sp.model * vec4<f32>(in.pos, 1.0);
    var out: VSOut;
    out.position = sp.viewProj * worldPos;
    out.worldPos = worldPos.xyz;
    out.normal = normalize((sp.model * vec4<f32>(in.normal, 0.0)).xyz);
    out.uv = in.uv;
    out.tangent = normalize((sp.model * vec4<f32>(in.tangent, 0.0)).xyz);
    out.uvBounds = in.uvBounds;
    return out;
}

fn evalSteveSkyRefl(dir: vec3<f32>, overcast: f32, flash: f32, mode: i32) -> vec3<f32> {
    let elev = clamp(max(dir.y, 0.0), 0.0, 1.0);
    let horBase = select(vec3<f32>(0.76, 0.87, 0.98), vec3<f32>(0.68, 0.85, 1.00), mode == 2);
    let zenBase = select(vec3<f32>(0.20, 0.48, 0.88), vec3<f32>(0.22, 0.54, 0.96), mode == 2);
    let hor = mix(horBase, vec3<f32>(0.50, 0.56, 0.64), overcast);
    let zen = mix(zenBase, vec3<f32>(0.23, 0.28, 0.36), overcast);
    return mix(hor, zen, pow(elev, 0.52)) + vec3<f32>(0.28, 0.31, 0.42) * flash * 0.78;
}

fn skinHeight(uv: vec2<f32>, bounds: vec4<f32>) -> f32 {
    let c = clamp(uv, bounds.xy, bounds.zw);
    let t = textureSampleLevel(steveTex, steveSampler, c, 0.0);
    let luma = dot(t.rgb, vec3<f32>(0.299, 0.587, 0.114));
    return clamp(luma * 0.82 + t.a * 0.18, 0.0, 1.0);
}

fn pomIslandUV(uv: vec2<f32>, viewTS: vec3<f32>, bounds: vec4<f32>, depthScale: f32, outDepth: ptr<function, f32>) -> vec2<f32> {
    let span = max(bounds.zw - bounds.xy, vec2<f32>(0.001));
    let layers = 8.0;
    let layerDepth = 1.0 / layers;
    var curDepth = 0.0;
    // Scale POM step relative to the UV island span so 2048x2048 tiles never drift out of bounds
    let p = (viewTS.xy / max(viewTS.z, 0.45)) * depthScale * min(span, vec2<f32>(0.125));
    let dUV = p / layers;

    var curUV = uv;
    var curH = 1.0 - skinHeight(curUV, bounds);
    for (var i = 0; i < 8; i++) {
        if (curDepth >= curH) { break; }
        curUV = clamp(curUV - dUV, bounds.xy, bounds.zw);
        curH = 1.0 - skinHeight(curUV, bounds);
        curDepth += layerDepth;
    }
    let prevUV = clamp(curUV + dUV, bounds.xy, bounds.zw);
    let afterD = curH - curDepth;
    let beforeD = (1.0 - skinHeight(prevUV, bounds)) - (curDepth - layerDepth);
    let w = clamp(afterD / max(afterD - beforeD, 0.0001), 0.0, 1.0);
    *outDepth = mix(curDepth, curDepth - layerDepth, w);
    return clamp(mix(curUV, prevUV, w), bounds.xy, bounds.zw);
}

@fragment fn fsSteve(in: VSOut) -> @location(0) vec4<f32> {
    let toCam = sp.camPos.xyz - in.worldPos;
    let dist = length(toCam);
    let V = toCam / max(dist, 0.0001);

    var n0 = normalize(in.normal);
    if (dot(n0, V) < 0.0) { n0 = -n0; }
    var t = normalize(in.tangent - dot(in.tangent, n0) * n0);
    if (length(t) < 0.001) {
        let upRef = select(vec3<f32>(0.0, 1.0, 0.0), vec3<f32>(1.0, 0.0, 0.0), abs(n0.y) > 0.92);
        t = normalize(cross(upRef, n0));
    }
    let bUp = normalize(cross(n0, t));
    let bV = -bUp;

    let mode = i32(round(sp.modeInfo.x));
    let ambBoost = max(sp.modeInfo.y, 0.1);
    let pomStr = max(sp.modeInfo.z, 0.0);
    let keyBlack = sp.modeInfo.w > 0.5;

    var uv = clamp(in.uv, in.uvBounds.xy, in.uvBounds.zw);
    var pomDepth = 0.0;
    if (mode == 3 && pomStr > 0.0001) {
        let viewTS = vec3<f32>(dot(V, t), dot(V, bV), dot(V, n0));
        uv = pomIslandUV(uv, viewTS, in.uvBounds, 0.12 * pomStr, &pomDepth);
    }

    let texel = textureSample(steveTex, steveSampler, uv);
    if (texel.a < 0.05) { discard; }
    if (keyBlack && max(texel.r, max(texel.g, texel.b)) < 0.015) { discard; }

    var alb = pow(max(texel.rgb, vec3<f32>(0.001)), vec3<f32>(2.2));
    var n = n0;

    if (mode == 3 && pomStr > 0.0001) {
        let dims = vec2<f32>(textureDimensions(steveTex, 0));
        let tx = 1.0 / max(dims.x, 1.0);
        let ty = 1.0 / max(dims.y, 1.0);
        let hL = skinHeight(uv - vec2<f32>(tx, 0.0), in.uvBounds);
        let hR = skinHeight(uv + vec2<f32>(tx, 0.0), in.uvBounds);
        let hU = skinHeight(uv - vec2<f32>(0.0, ty), in.uvBounds);
        let hD = skinHeight(uv + vec2<f32>(0.0, ty), in.uvBounds);
        n = normalize(n0 + t * ((hL - hR) * 1.4 * pomStr) + bUp * ((hD - hU) * 1.4 * pomStr));
    }

    let sunDir = normalize(sp.sunDir.xyz);
    let ndotl = max(dot(n, sunDir), 0.0);
    let rain = sp.weather.x;
    let flash = sp.weather.z;
    let waterY = sp.waterInfo.x;
    let wet = sp.waterInfo.y;
    let overcast = max(sp.waterInfo.z, rain * 0.85);

    let waterSoak = 1.0 - smoothstep(waterY - 0.04, waterY + 0.28, in.worldPos.y);
    let wMix = clamp(max(waterSoak, wet * 0.68), 0.0, 1.0);
    var rough = mix(0.84, 0.22, wMix);
    if (wMix > 0.01) {
        alb = mix(alb, pow(max(alb, vec3<f32>(0.001)), vec3<f32>(1.12)) * 0.70, wMix);
    }

    let H = normalize(sunDir + V);
    let ndv = max(dot(n, V), 0.001);
    let specPow = mix(16.0, 96.0, 1.0 - rough);
    let spec = pow(max(dot(n, H), 0.0), specPow) * (1.0 - rough) * 0.45 * (1.0 - overcast * 0.82);

    let skyAmb = mix(vec3<f32>(0.24, 0.30, 0.38), vec3<f32>(0.54, 0.66, 0.82), n.y * 0.5 + 0.5)
               * mix(0.64, 0.94, overcast) * ambBoost;
    let aoFac = mix(1.0, 1.0 - pomDepth * 0.35, select(0.0, 1.0, mode == 3));

    var col = alb * (
        vec3<f32>(1.78, 1.58, 1.32) * ndotl * (1.0 - overcast * 0.82) +
        skyAmb * 0.86 * aoFac +
        vec3<f32>(0.82, 0.86, 1.15) * flash * 1.10
    ) + vec3<f32>(1.0, 0.97, 0.90) * spec;

    if (wMix > 0.05) {
        let fres = 0.03 + 0.45 * pow(max(1.0 - ndv, 0.0), 4.5);
        col = mix(col, evalSteveSkyRefl(reflect(-V, n), overcast, flash, mode) * 0.85, fres * wMix * 0.45);
    }

    if (in.worldPos.y < waterY) {
        let travel = max(0.0, waterY - in.worldPos.y) * 1.35 + dist * 0.14;
        let ab = exp(-vec3<f32>(0.24, 0.072, 0.042) * travel);
        col = col * ab + mix(vec3<f32>(0.016, 0.16, 0.24), vec3<f32>(0.010, 0.08, 0.13), overcast) * (1.0 - ab);
    }

    if (sp.waterInfo.w < 0.5) {
        let fogCol = evalSteveSkyRefl(vec3<f32>(-V.x, max(-V.y, 0.0), -V.z), overcast, flash, mode);
        col = mix(col, fogCol, clamp(1.0 - exp(-dist * dist * mix(0.000036, 0.00010, overcast)), 0.0, 0.78));
    }

    let mapped = clamp((col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14), vec3<f32>(0.0), vec3<f32>(1.0));
    return vec4<f32>(pow(max(mapped, vec3<f32>(0.0)), vec3<f32>(1.0 / 2.2)), 1.0);
}
`;

function boxTrisExport(minPt, maxPt, uvOrigin, sizePx, atlas = 64) {
    const [x0, y0, z0] = minPt, [x1, y1, z1] = maxPt;
    const [u0, v0] = uvOrigin, [w, h, d] = sizePx;
    const eps = 0.015625;
    const rect = (px0, py0, px1, py1) => [
        (px0 + eps) / atlas, (py0 + eps) / atlas,
        (px1 - eps) / atlas, (py1 - eps) / atlas
    ];
    const uvTop    = rect(u0 + d,         v0,     u0 + d + w,         v0 + d);
    const uvBottom = rect(u0 + d + w,     v0,     u0 + d + 2 * w,     v0 + d);
    const uvRight  = rect(u0,             v0 + d, u0 + d,             v0 + d + h);
    const uvFront  = rect(u0 + d,         v0 + d, u0 + d + w,         v0 + d + h);
    const uvLeft   = rect(u0 + d + w,     v0 + d, u0 + 2 * d + w,     v0 + d + h);
    const uvBack   = rect(u0 + 2 * d + w, v0 + d, u0 + 2 * d + 2 * w, v0 + d + h);

    const faces = [
        { p: [[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]], n: [0,0,1],  uv: uvFront  },
        { p: [[x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0]], n: [0,0,-1], uv: uvBack   },
        { p: [[x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0]], n: [-1,0,0], uv: uvRight  },
        { p: [[x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1]], n: [1,0,0],  uv: uvLeft   },
        { p: [[x0,y1,z1],[x1,y1,z1],[x1,y1,z0],[x0,y1,z0]], n: [0,1,0],  uv: uvTop    },
        { p: [[x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1]], n: [0,-1,0], uv: uvBottom }
    ];
    const verts = [];
    for (const f of faces) {
        const [ua, va, ub, vb] = f.uv;
        const tris = [[f.p[0], ua, vb], [f.p[1], ub, vb], [f.p[2], ub, va], [f.p[0], ua, vb], [f.p[2], ub, va], [f.p[3], ua, va]];
        for (const [p, u, v] of tris) verts.push(p[0], p[1], p[2], f.n[0], f.n[1], f.n[2], u, v);
    }
    return verts;
}

const FALLBACK_STEVE_GROUPS = {
    head:            { part: "head", layer: false, pivot: [0, 1.5, 0],        vertices: boxTrisExport([-0.25, 1.5, -0.25], [0.25, 2.0, 0.25], [0, 0], [8, 8, 8]) },
    hat_layer:       { part: "head", layer: true,  pivot: [0, 1.5, 0],        vertices: boxTrisExport([-0.28125, 1.46875, -0.28125], [0.28125, 2.03125, 0.28125], [32, 0], [8, 8, 8]) },
    body:            { part: "body", layer: false, pivot: [0, 1.5, 0],        vertices: boxTrisExport([-0.25, 0.75, -0.125], [0.25, 1.5, 0.125], [16, 16], [8, 12, 4]) },
    body_layer:      { part: "body", layer: true,  pivot: [0, 1.5, 0],        vertices: boxTrisExport([-0.265625, 0.734375, -0.140625], [0.265625, 1.515625, 0.140625], [16, 32], [8, 12, 4]) },
    right_arm:       { part: "rArm", layer: false, pivot: [0.3125, 1.375, 0], vertices: boxTrisExport([0.25, 0.75, -0.125], [0.5, 1.5, 0.125], [40, 16], [4, 12, 4]) },
    right_arm_layer: { part: "rArm", layer: true,  pivot: [0.3125, 1.375, 0], vertices: boxTrisExport([0.234375, 0.734375, -0.140625], [0.515625, 1.515625, 0.140625], [40, 32], [4, 12, 4]) },
    left_arm:        { part: "lArm", layer: false, pivot: [-0.3125, 1.375, 0],vertices: boxTrisExport([-0.5, 0.75, -0.125], [-0.25, 1.5, 0.125], [32, 48], [4, 12, 4]) },
    left_arm_layer:  { part: "lArm", layer: true,  pivot: [-0.3125, 1.375, 0],vertices: boxTrisExport([-0.515625, 0.734375, -0.140625], [-0.234375, 1.515625, 0.140625], [48, 48], [4, 12, 4]) },
    right_leg:       { part: "rLeg", layer: false, pivot: [0.11875, 0.75, 0], vertices: boxTrisExport([-0.00625, 0.0, -0.125], [0.24375, 0.75, 0.125], [0, 16], [4, 12, 4]) },
    right_leg_layer: { part: "rLeg", layer: true,  pivot: [0.11875, 0.75, 0], vertices: boxTrisExport([-0.021875, -0.015625, -0.140625], [0.259375, 0.765625, 0.140625], [0, 32], [4, 12, 4]) },
    left_leg:        { part: "lLeg", layer: false, pivot: [-0.11875, 0.75, 0],vertices: boxTrisExport([-0.24375, 0.0, -0.125], [0.00625, 0.75, 0.125], [16, 48], [4, 12, 4]) },
    left_leg_layer:  { part: "lLeg", layer: true,  pivot: [-0.11875, 0.75, 0],vertices: boxTrisExport([-0.259375, -0.015625, -0.140625], [0.021875, 0.765625, 0.140625], [0, 48], [4, 12, 4]) }
};

function groupMeta(key) {
    if (key === "head" || key === "hat_layer")            return { part: "head", layer: key.endsWith("_layer"), pivot: [0, 1.5, 0] };
    if (key === "body" || key === "body_layer")           return { part: "body", layer: key.endsWith("_layer"), pivot: [0, 1.5, 0] };
    if (key === "right_arm" || key === "right_arm_layer") return { part: "rArm", layer: key.endsWith("_layer"), pivot: [0.3125, 1.375, 0] };
    if (key === "left_arm" || key === "left_arm_layer")   return { part: "lArm", layer: key.endsWith("_layer"), pivot: [-0.3125, 1.375, 0] };
    if (key === "right_leg" || key === "right_leg_layer") return { part: "rLeg", layer: key.endsWith("_layer"), pivot: [0.11875, 0.75, 0] };
    if (key === "left_leg" || key === "left_leg_layer")   return { part: "lLeg", layer: key.endsWith("_layer"), pivot: [-0.11875, 0.75, 0] };
    return null;
}

function expandWithTangentsAndBounds(verts, stride = 8) {
    const out = [];
    for (let i = 0; i + stride * 3 - 1 < verts.length; i += stride * 3) {
        const tri = [];
        let minU = Infinity, minV = Infinity, maxU = -Infinity, maxV = -Infinity;
        for (let k = 0; k < 3; k++) {
            const o = i + k * stride;
            const px = verts[o], py = verts[o + 1], pz = verts[o + 2];
            const nx = verts[o + 3], ny = verts[o + 4], nz = verts[o + 5];
            const u = verts[o + 6], v = verts[o + 7];
            if (u < minU) minU = u; if (u > maxU) maxU = u;
            if (v < minV) minV = v; if (v > maxV) maxV = v;
            tri.push([px, py, pz, nx, ny, nz, u, v]);
        }
        const [p0, p1, p2] = tri;
        const e1x = p1[0] - p0[0], e1y = p1[1] - p0[1], e1z = p1[2] - p0[2];
        const e2x = p2[0] - p0[0], e2y = p2[1] - p0[1], e2z = p2[2] - p0[2];
        const du1 = p1[6] - p0[6], dv1 = p1[7] - p0[7];
        const du2 = p2[6] - p0[6], dv2 = p2[7] - p0[7];
        const det = du1 * dv2 - du2 * dv1;
        let tx = 1, ty = 0, tz = 0;
        if (Math.abs(det) > 1e-7) {
            const inv = 1 / det;
            tx = (dv2 * e1x - dv1 * e2x) * inv;
            ty = (dv2 * e1y - dv1 * e2y) * inv;
            tz = (dv2 * e1z - dv1 * e2z) * inv;
            const tl = Math.hypot(tx, ty, tz) || 1;
            tx /= tl; ty /= tl; tz /= tl;
        }
        for (const v of tri) {
            out.push(v[0], v[1], v[2], v[3], v[4], v[5], v[6], v[7], tx, ty, tz, minU, minV, maxU, maxV);
        }
    }
    return new Float32Array(out);
}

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

export function createSteveSystem({
    device, format,
    WATER_Y, WX, WZ,
    startX = 72.2, startY = 8.5, startZ = 69.5, startYaw = 1.55,
    initialRenderMode = STEVE_RENDER_MODES.NORMAL,
    collidesPlayer, isSolidAt, resolveBoatCollision, spawnRipple, stormAudio
}) {
    let px = startX, py = startY, pz = startZ, vy = 0;
    let onGround = false, wasTouchingWater = false;
    let playerYaw = startYaw, headYaw = startYaw, headPitch = -0.25;
    let headFacingUser = false;
    let walkPhase = 0, walkSpeed = 0, stepSide = 1;
    let lastWakeTime = 0, lastStepSfxTime = 0, lastStrokeSfxTime = 0;

    let renderMode = Number.isFinite(initialRenderMode)
        ? Math.max(0, Math.min(3, Math.floor(initialRenderMode)))
        : STEVE_RENDER_MODES.NORMAL;
    let ambientBoost = 1.0;
    let pomStrength = 1.0;
    let keyBlack = false;

    function setRenderMode(mode, opts = {}) {
        if (typeof mode === "string") {
            const map = { normal: 0, sunlight: 1, sun: 1, minecraft: 2, world: 2, minecraft_world: 2, ambient_pom: 3, pom: 3, ambient: 3 };
            mode = map[mode.toLowerCase()] ?? 0;
        }
        renderMode = Math.max(0, Math.min(3, Math.floor(Number(mode) || 0)));
        if (typeof opts.ambientBoost === "number") ambientBoost = Math.max(0.1, opts.ambientBoost);
        if (typeof opts.pomStrength === "number") pomStrength = Math.max(0, opts.pomStrength);
        if (typeof opts.keyBlack === "boolean") keyBlack = opts.keyBlack;
    }
    if (typeof window !== "undefined") window.__setSteveRenderMode = (m, opts) => setRenderMode(m, opts);

    const steveScale = 0.94;
    let meshReady = false;
    let steveTexLoaded = false;
    let bindGroupLayout = null, pipeline = null, sampler = null, steveTexView = null;
    let fallbackDepthTex = null, fallbackDepthView = null, fallbackDepthW = 0, fallbackDepthH = 0;

    const groupEntries = [];
    const uniformStride = 256;
    let partUniformBuffer = null;
    const partUniformData = new Float32Array(64);
    let bindGroups = [];

    function createFallbackSkinView() {
        const tex = device.createTexture({
            label: "steve_fallback_1x1",
            size: [1, 1, 1],
            format: "rgba8unorm",
            usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST
        });
        device.queue.writeTexture({ texture: tex }, new Uint8Array([199, 143, 107, 255]), { bytesPerRow: 4 }, [1, 1]);
        return tex.createView();
    }

    function rebuildBindGroups() {
        if (!device || !bindGroupLayout || !sampler || !steveTexView || !partUniformBuffer || groupEntries.length === 0) return;
        bindGroups = groupEntries.map((_, i) => device.createBindGroup({
            layout: bindGroupLayout,
            entries: [
                { binding: 0, resource: { buffer: partUniformBuffer, offset: i * uniformStride, size: uniformStride } },
                { binding: 1, resource: sampler },
                { binding: 2, resource: steveTexView }
            ]
        }));
    }

    function installGroups(groupsObj, stride = 8) {
        groupEntries.length = 0;
        for (const [key, g] of Object.entries(groupsObj)) {
            const meta = groupMeta(key);
            if (!meta || !Array.isArray(g?.vertices) || g.vertices.length < stride * 3) continue;
            const expanded = expandWithTangentsAndBounds(g.vertices, stride);
            const buf = device.createBuffer({
                label: `steve_${key}_vb`,
                size: expanded.byteLength,
                usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST
            });
            device.queue.writeBuffer(buf, 0, expanded);
            groupEntries.push({
                key,
                part: meta.part,
                layer: meta.layer,
                pivot: Array.isArray(g.pivot) && g.pivot.length === 3 ? g.pivot : meta.pivot,
                buffer: buf,
                count: expanded.length / 15
            });
        }
        if (groupEntries.length > 0) {
            if (partUniformBuffer) partUniformBuffer.destroy();
            partUniformBuffer = device.createBuffer({
                label: "Steve Part Uniforms",
                size: uniformStride * groupEntries.length,
                usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
            });
            if (!steveTexView) steveTexView = createFallbackSkinView();
            rebuildBindGroups();
            meshReady = true;
        }
    }

    async function uploadSteveTexture(bmp, label) {
        const maxDim = Math.min(device.limits.maxTextureDimension2D || 2048, 2048);
        const w = Math.min(bmp.width, maxDim);
        const h = Math.min(bmp.height, maxDim);
        const cv = document.createElement("canvas");
        cv.width = w;
        cv.height = h;
        const ctx = cv.getContext("2d");
        ctx.imageSmoothingEnabled = false;
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(bmp, 0, 0, w, h);

        const tex = device.createTexture({
            label,
            size: [w, h, 1],
            format: "rgba8unorm",
            usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT
        });
        device.queue.copyExternalImageToTexture({ source: cv }, { texture: tex }, [w, h]);
        cv.width = 1; cv.height = 1;
        steveTexView = tex.createView();
        steveTexLoaded = true;
        rebuildBindGroups();
    }

    (async () => {
        if (!device || !format || typeof GPUBufferUsage === "undefined") return;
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

            const mod = device.createShaderModule({ label: "Steve webgpu_mesh_v1 Shader", code: STEVE_RASTER_WGSL });
            pipeline = await device.createRenderPipelineAsync({
                label: "Steve webgpu_mesh_v1 Pipeline",
                layout: device.createPipelineLayout({ bindGroupLayouts: [bindGroupLayout] }),
                vertex: {
                    module: mod,
                    entryPoint: "vsSteve",
                    buffers: [{
                        arrayStride: 15 * 4,
                        attributes: [
                            { shaderLocation: 0, offset: 0, format: "float32x3" },
                            { shaderLocation: 1, offset: 12, format: "float32x3" },
                            { shaderLocation: 2, offset: 24, format: "float32x2" },
                            { shaderLocation: 3, offset: 32, format: "float32x3" },
                            { shaderLocation: 4, offset: 44, format: "float32x4" }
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

        const meshPromise = (async () => {
            const candidates = [
                "./assets/models/entity/steve/steve_mesh.json",
                "assets/models/entity/steve/steve_mesh.json",
                "./steve_mesh.json"
            ];
            for (const p of candidates) {
                try {
                    const res = await withTimeout(fetch(p, { cache: "no-store" }), 4000, null);
                    if (!res || !res.ok) continue;
                    const data = await res.json();
                    if (data?.groups && (data.format === "webgpu_mesh_v1" || data.groups.head || data.groups.body)) {
                        installGroups(data.groups, data.stride || 8);
                        if (meshReady) {
                            window.__logLoad?.(`Loaded steve_mesh.json (${groupEntries.length} groups)`, "ok");
                            return;
                        }
                    }
                } catch {}
            }
            installGroups(FALLBACK_STEVE_GROUPS, 8);
            window.__logLoad?.("Using built-in steveDefs mesh fallback", "warn");
        })();

        const texPromise = (async () => {
            const candidates = [
                "./assets/textures/entity/steve/steve.png",
                "./assets/textures/entity/steve/Steve.png",
                "assets/textures/entity/steve/steve.png",
                "./steve.png"
            ];
            for (const p of candidates) {
                try {
                    const res = await withTimeout(fetch(p, { cache: "no-store" }), 4500, null);
                    if (!res || !res.ok) continue;
                    const bmp = await createImageBitmap(await res.blob());
                    await uploadSteveTexture(bmp, "steve.png");
                    bmp.close();
                    window.__logLoad?.(`Loaded steve.png (${bmp.width}x${bmp.height}) from ${p}`, "ok");
                    return;
                } catch {}
            }
            window.__logLoad?.("steve.png failed to load — using fallback skin", "warn");
        })();

        await Promise.all([meshPromise, texPromise]);
        rebuildBindGroups();
    })();

    function ensureFallbackDepthTexture(w, h) {
        if (!device || w <= 0 || h <= 0) return null;
        if (fallbackDepthTex && fallbackDepthW === w && fallbackDepthH === h) return fallbackDepthView;
        if (fallbackDepthTex) fallbackDepthTex.destroy();
        fallbackDepthW = w; fallbackDepthH = h;
        fallbackDepthTex = device.createTexture({
            label: "Steve Fallback Depth Buffer",
            size: [w, h, 1], format: "depth24plus", usage: GPUTextureUsage.RENDER_ATTACHMENT
        });
        fallbackDepthView = fallbackDepthTex.createView();
        return fallbackDepthView;
    }

    function resetHeadFacingUser() { headFacingUser = false; }

    function applyBoardResult(r) {
        if (!r) return;
        px = r.px; py = r.py; pz = r.pz; vy = r.vy;
        playerYaw = r.playerYaw;
        if (r.boarded) headFacingUser = false;
    }

    function computeCameraState({ camYaw, camPitch, viewMode, inBoat }) {
        const eyeY = inBoat ? py + 1.48 : py + 1.6;
        if (viewMode === 2) return { x: px, y: eyeY, z: pz, lookYaw: camYaw, lookPitch: camPitch };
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
        let touchingWater = false, headUnderwater = false, camYawDelta = 0;

        if (boatInfo.inBoat) {
            px = boatInfo.seatX; py = boatInfo.seatY; pz = boatInfo.seatZ;
            vy = 0; onGround = false; playerYaw = boatInfo.boatYaw;
            walkSpeed = 0; touchingWater = true;
            if (!lookActive && Math.abs(boatInfo.turnDelta) > 0.0001) camYawDelta = boatInfo.turnDelta * 0.85;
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
                if (vy < -1.8 || wDep > 0.55) stormAudio?.playSwimThrough?.(headUnderwater, 1.15);
                else stormAudio?.playWadingStep?.(headUnderwater, 1.0);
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
                    if (wDep < 1.38 && hitW) { vy = 7.6; stormAudio?.playSwimThrough?.(false, 0.95); }
                    else vy += 12.2 * dt;
                } else if (wantDive) vy -= 11.2 * dt;
                else vy -= 3.2 * dt;
                vy *= Math.exp(-5 * dt);
                onGround = false;
            } else {
                if (wantJump && onGround) {
                    vy = 8.1; onGround = false;
                    if (shW) { spawnRipple(px, pz, 1.25); stormAudio?.playSwimThrough?.(false, 0.85); }
                }
                vy -= 20 * dt;
            }

            if (!collidesPlayer(px, py + vy * dt, pz)) { py += vy * dt; onGround = false; }
            else { if (vy < 0) onGround = true; vy = 0; }

            if (resolveBoatCollision) {
                const bc = resolveBoatCollision(px, py, pz, 0.28);
                if (bc.collided) {
                    px = bc.x; pz = bc.z;
                    if (bc.onDeck) { py = bc.y; if (vy < 0) vy = 0; onGround = true; }
                    else hitW = true;
                }
            }

            const hSpd = Math.hypot(vx, vz);
            let dHY = camYaw, dHP = Math.max(-1, Math.min(1, -camPitch));
            if (hSpd > 0.15) {
                const mYaw = Math.atan2(-vx, -vz);
                playerYaw += wrapAngle(mYaw - playerYaw) * (1 - Math.exp(-12 * dt));
                walkPhase += dt * (dpS ? 7.5 : 10);
                walkSpeed = Math.min(1, hSpd / spd);
                if (Math.abs(wrapAngle(mYaw - camYaw)) > 1.22) {
                    headFacingUser = true;
                    dHY = playerYaw + Math.max(-0.55, Math.min(0.55, wrapAngle(camYaw + Math.PI - playerYaw)));
                    dHP = Math.max(-0.55, Math.min(0.55, camPitch * 0.65));
                } else headFacingUser = false;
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
                        spawnRipple(px + Math.cos(playerYaw) * 0.18 * stepSide, pz - Math.sin(playerYaw) * 0.18 * stepSide, Math.min(1.1, 0.32 + totM * 0.16));
                    }
                    lastWakeTime = currentTime;
                }
                if (headUnderwater) {
                    if (totM > 3.2 && currentTime - lastStrokeSfxTime >= 0.46) { stormAudio?.playSwimThrough?.(true, 0.9); lastStrokeSfxTime = currentTime; }
                    else if (currentTime - lastStrokeSfxTime >= 0.42) { stormAudio?.playUnderwaterWander?.(Math.min(1.1, 0.55 + totM * 0.16)); lastStrokeSfxTime = currentTime; }
                } else if (shW && onGround) {
                    if (currentTime - lastStepSfxTime >= 0.32) { stormAudio?.playWadingStep?.(false, Math.min(1.15, 0.65 + hSpd * 0.12)); lastStepSfxTime = currentTime; }
                } else if (dpS && currentTime - lastStrokeSfxTime >= 0.46) {
                    stormAudio?.playSwimThrough?.(false, 0.92); lastStrokeSfxTime = currentTime;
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
        cam, viewMode, boatInfo, rainAmount, unifiedFill, flash, bolt, stormDark, wetness, depthView,
        renderMode: passMode, sunDir, ambientBoost: passAmb, pomStrength: passPom
    }) {
        if (viewMode === 2) return;
        if (!meshReady || !pipeline || !partUniformBuffer || !steveTexView || bindGroups.length !== groupEntries.length) return;
        const dView = depthView || ensureFallbackDepthTexture(width, height);
        if (!dView) return;

        const activeMode = (typeof passMode === "number") ? Math.max(0, Math.min(3, Math.floor(passMode))) : renderMode;
        const activeAmb = (typeof passAmb === "number") ? passAmb : ambientBoost;
        const activePom = (typeof passPom === "number") ? passPom : pomStrength;

        const sx = sunDir?.[0] ?? -0.24, sy = sunDir?.[1] ?? 0.54, sz = sunDir?.[2] ?? -0.806;
        const aspect = width / Math.max(1, height);
        const fov = 2 * Math.atan(1.0 / 1.15);
        const proj = mat4Perspective(fov, aspect, 0.1, 240.0);
        const fx = -Math.sin(cam.lookYaw) * Math.cos(cam.lookPitch);
        const fy = -Math.sin(cam.lookPitch);
        const fz = -Math.cos(cam.lookYaw) * Math.cos(cam.lookPitch);
        const viewProj = mat4Multiply(proj, mat4LookAt(cam.x, cam.y, cam.z, cam.x + fx, cam.y + fy, cam.z + fz));

        const inBoat = Boolean(boatInfo.inBoat);
        const bodyYaw = inBoat ? boatInfo.boatYaw : playerYaw;
        const bPitch = inBoat ? (boatInfo.pitch || 0) : 0;
        const bRoll = inBoat ? (boatInfo.roll || 0) : 0;
        const bLean = inBoat ? (boatInfo.bodyLean || 0) : 0;
        const eq = boatInfo.paddleEquip || 0;
        const gr = boatInfo.grabReach || 0;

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

        const poseRots = {
            head: [headPitch, headRelYaw, 0],
            body: [bLean, 0, 0],
            rArm: inBoat ? [-(0.58 + eq * 0.42 + gr * 0.32 - (boatInfo.rightSweep || 0) * 0.85), 0, 0.22 + eq * 0.16] : [-sw, 0, 0.04],
            lArm: inBoat ? [-(0.58 + eq * 0.42 + gr * 0.32 - (boatInfo.leftSweep || 0) * 0.85), 0, -(0.22 + eq * 0.16)] : [sw, 0, -0.04],
            rLeg: inBoat ? [-1.38, 0, 0.14] : [sw, 0, 0],
            lLeg: inBoat ? [-1.38, 0, -0.14] : [-sw, 0, 0]
        };

        const underCam = cam.y < WATER_Y ? 1.0 : 0.0;
        const activeList = [];

        for (let i = 0; i < groupEntries.length; i++) {
            const g = groupEntries[i];
            const rot = poseRots[g.part] || [0, 0, 0];
            const [pvx, pvy, pvz] = g.pivot;
            let model = mat4Multiply(rootMat, mat4Translate(pvx, pvy, pvz));
            if (rot[1]) model = mat4Multiply(model, mat4RotY(rot[1]));
            if (rot[0]) model = mat4Multiply(model, mat4RotX(rot[0]));
            if (rot[2]) model = mat4Multiply(model, mat4RotZ(rot[2]));
            model = mat4Multiply(model, mat4Translate(-pvx, -pvy, -pvz));

            partUniformData.set(viewProj, 0);
            partUniformData.set(model, 16);
            partUniformData[32] = cam.x; partUniformData[33] = cam.y; partUniformData[34] = cam.z; partUniformData[35] = 0;
            partUniformData[36] = sx; partUniformData[37] = sy; partUniformData[38] = sz; partUniformData[39] = 0;
            partUniformData[40] = rainAmount; partUniformData[41] = unifiedFill; partUniformData[42] = flash; partUniformData[43] = bolt;
            partUniformData[44] = WATER_Y; partUniformData[45] = wetness; partUniformData[46] = stormDark; partUniformData[47] = underCam;
            partUniformData[48] = activeMode; partUniformData[49] = activeAmb; partUniformData[50] = activePom; partUniformData[51] = keyBlack ? 1.0 : 0.0;
            device.queue.writeBuffer(partUniformBuffer, i * uniformStride, partUniformData);
            activeList.push({ g, bg: bindGroups[i] });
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
        for (const { g, bg } of activeList) {
            if (!g.buffer || g.count === 0 || !bg) continue;
            pass.setBindGroup(0, bg);
            pass.setVertexBuffer(0, g.buffer);
            pass.draw(g.count);
        }
        pass.end();
    }

    function getState() {
        return {
            px, py, pz, playerYaw, walkPhase, walkSpeed, headPitch,
            headRelYaw: Math.max(-0.88, Math.min(0.88, wrapAngle(headYaw - playerYaw))),
            meshReady,
            steveTexLoaded,
            hideWgslSteve: meshReady && steveTexLoaded,
            renderMode, ambientBoost, pomStrength, keyBlack
        };
    }

    return {
        update, getState, setRenderMode, getRenderMode: () => renderMode,
        applyBoardResult, resetHeadFacingUser, computeCameraState, renderRasterPass
    };
}
