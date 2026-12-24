// assets/models/entity/steve/steve.js — Steve physics, solid boat collision, WGSL raytracing/first-person hands & WebGPU PBR rasterizer for steve_mesh.json

import { wrapAngle } from "../../../../world.js";

export const STEVE_WGSL_CODE = /* wgsl */ `
const STEVE_POM_DEPTH: f32 = 0.0;
const STEVE_NORMAL_STRENGTH: f32 = 0.20;
const STEVE_BUMP_STRENGTH: f32 = 0.45;
const STEVE_AO_INTENSITY: f32 = 1.30;
const STEVE_AMBIENT_LIGHT: f32 = 0.58;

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

fn traceFirstPersonHands(roWorld: vec3<f32>, rdWorld: vec3<f32>, yaw: f32, pitch: f32) -> SteveHit {
    var best: SteveHit;
    best.hit = false;
    best.dist = 1e6;
    best.normal = vec3<f32>(0.0, 1.0, 0.0);
    best.color = vec3<f32>(0.78, 0.56, 0.42);
    best.hitPos = roWorld;
    best.matId = 0u;
    best.uv = vec2<f32>(0.5);

    let fwd = normalize(vec3<f32>(-sin(yaw) * cos(pitch), -sin(pitch), -cos(yaw) * cos(pitch)));
    let right = normalize(cross(fwd, vec3<f32>(0.0, 1.0, 0.0)));
    let up = cross(right, fwd);

    let relO = roWorld - u.camPos.xyz;
    let roV = vec3<f32>(dot(relO, right), dot(relO, up), -dot(relO, fwd));
    let rdV = vec3<f32>(dot(rdWorld, right), dot(rdWorld, up), -dot(rdWorld, fwd));

    let walkBob = sin(u.playerAnim.x) * min(u.playerAnim.y, 1.0) * 0.032;
    let inBoat = u.boatState.x > 0.5;
    let rowLift = select(0.0, (u.boatRow.x + u.boatRow.y) * 0.045, inBoat);

    let rCenter = vec3<f32>(0.34, -0.26 + walkBob + rowLift, -0.52);
    let rHit = intersectBox(rotX(roV - rCenter, -0.52), rotX(rdV, -0.52), vec3<f32>(-0.075, -0.22, -0.075), vec3<f32>(0.075, 0.14, 0.075));
    if (rHit.x > 0.0 && rHit.x < best.dist) {
        best.hit = true;
        best.dist = rHit.x;
        let nV = rotX(rHit.yzw, 0.52);
        best.normal = normalize(right * nV.x + up * nV.y - fwd * nV.z);
        best.color = vec3<f32>(0.78, 0.56, 0.42);
        best.uv = vec2<f32>(0.58, 0.90);
        best.hitPos = roWorld + rdWorld * best.dist;
    }

    let lCenter = vec3<f32>(-0.42, -0.34 - walkBob * 0.7 + rowLift * 0.8, -0.60);
    let lHit = intersectBox(rotX(roV - lCenter, -0.46), rotX(rdV, -0.46), vec3<f32>(-0.068, -0.20, -0.068), vec3<f32>(0.068, 0.12, 0.068));
    if (lHit.x > 0.0 && lHit.x < best.dist) {
        best.hit = true;
        best.dist = lHit.x;
        let nV = rotX(lHit.yzw, 0.46);
        best.normal = normalize(right * nV.x + up * nV.y - fwd * nV.z);
        best.color = vec3<f32>(0.76, 0.54, 0.40);
        best.uv = vec2<f32>(0.58, 0.90);
        best.hitPos = roWorld + rdWorld * best.dist;
    }

    return best;
}

fn shadeSteve(sh: SteveHit, rd: vec3<f32>) -> vec3<f32> {
    let sunDir = normalize(SUN_DIR);
    let overcast = max(u.boltData.z, u.weather.x * 0.85);
    let flash = u.weather.z;
    let wet = u.wetData.x;

    var alb = srgbToLinear(sh.color);
    var n = sh.normal;
    var ao = 1.0;
    var rough = 0.78;
    var met = 0.0;

    if (sh.matId != 0u) {
        let inB = u.boatState.x > 0.5;
        let bYaw = select(u.playerPos.w, u.boatPos.w, inB);
        let hYaw = bYaw + u.playerAnim.z;
        let hP = u.playerAnim.w;

        var aL = 13; var nL = 14; var pL = 15;
        if (sh.matId == 2u || sh.matId == 3u) { aL = 16; nL = 17; pL = 18; }
        else if (sh.matId == 4u) { aL = 19; nL = 20; pL = 21; }
        else if (sh.matId == 5u) { aL = 22; nL = 23; pL = 24; }
        else if (sh.matId == 6u) { aL = 25; nL = 26; pL = 27; }
        else if (sh.matId == 7u || sh.matId == 8u) { aL = 28; nL = 29; pL = 30; }

        var uv = sh.uv;
        let pb = sampleTexRGBA(uv, pL, sh.dist, 1.5);
        let heightVal = pb.a;
        let bumpFactor = (heightVal - 0.5) * STEVE_BUMP_STRENGTH * 0.04;
        if (STEVE_POM_DEPTH > 0.0001) {
            uv = uv - rd.xz * (STEVE_POM_DEPTH * (1.0 - heightVal));
        }

        alb = srgbToLinear(sampleTexRGBA(uv, aL, sh.dist, 1.5).rgb);
        let nM = sampleTexRGBA(uv, nL, sh.dist, 1.5).rgb;
        ao = clamp(pow(max(mix(0.45, 1.0, pb.r), 0.001), STEVE_AO_INTENSITY), 0.15, 1.0);
        rough = clamp(pb.g, 0.12, 0.96);
        met = pb.b;

        let nStr = STEVE_NORMAL_STRENGTH + abs(bumpFactor) * 4.0;
        let tn = (nM * 2.0 - 1.0) * vec3<f32>(nStr, nStr, 1.0);
        if (sh.matId == 1u)      { n = rotY(rotX(normalize(vec3<f32>(-tn.x, tn.y, -tn.z)), hP), hYaw); }
        else if (sh.matId == 2u) { n = rotY(rotX(normalize(vec3<f32>(-tn.z, tn.y, -tn.x)), hP), hYaw); }
        else if (sh.matId == 3u) { n = rotY(rotX(normalize(vec3<f32>(tn.z, tn.y, -tn.x)), hP), hYaw); }
        else if (sh.matId == 4u) { n = rotY(rotX(normalize(vec3<f32>(-tn.x, tn.z, tn.y)), hP), hYaw); }
        else if (sh.matId == 5u) { n = rotY(normalize(vec3<f32>(-tn.x, tn.y, -tn.z)), bYaw); }
        else if (sh.matId == 6u) { n = rotY(normalize(vec3<f32>(tn.x, tn.y, tn.z)), bYaw); }
        else if (sh.matId == 7u) { n = rotY(normalize(vec3<f32>(-tn.z, tn.y, -tn.x)), bYaw); }
        else                     { n = rotY(normalize(vec3<f32>(tn.z, tn.y, -tn.x)), bYaw); }
    }

    alb = mix(alb, pow(max(alb, vec3<f32>(0.001)), vec3<f32>(1.12)) * 0.72, wet * 0.65);
    rough = mix(rough, 0.22, wet * 0.7);

    let ndl = max(dot(n, sunDir), 0.0);
    let shd = select(1.0, traceShadow(sh.hitPos + sh.normal * 0.02, sunDir, false), ndl > 0.01 && overcast < 0.88);
    let V = -rd;
    let H = normalize(sunDir + V);
    let ndv = max(dot(n, V), 0.001);
    let ndh = max(dot(n, H), 0.0);
    let hdv = max(dot(H, V), 0.0);

    let F0 = mix(vec3<f32>(0.04), alb, met);
    let F = F0 + (1.0 - F0) * pow(1.0 - hdv, 5.0);
    let a2 = pow(rough, 4.0);
    let D = a2 / max(3.14159 * pow(ndh * ndh * (a2 - 1.0) + 1.0, 2.0), 0.0001);
    let k = pow(rough + 1.0, 2.0) / 8.0;
    let G = (ndv / (ndv * (1.0 - k) + k)) * (ndl / (ndl * (1.0 - k) + k));

    let skyAmb = mix(vec3<f32>(0.24, 0.30, 0.38), vec3<f32>(0.54, 0.66, 0.82), n.y * 0.5 + 0.5)
               * (STEVE_AMBIENT_LIGHT / 0.58) * mix(0.64, 0.94, overcast);

    var col = ((1.0 - F) * (1.0 - met) * alb + (D * G * F) / max(4.0 * ndv * ndl, 0.001))
            * vec3<f32>(1.72, 1.54, 1.30) * ndl * shd * (1.0 - overcast * 0.82)
            + alb * skyAmb * ao;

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
};

@group(0) @binding(0) var<uniform> sp: StevePassUniforms;
@group(0) @binding(1) var steveSampler: sampler;
@group(0) @binding(2) var steveAlbedoTex: texture_2d<f32>;
@group(0) @binding(3) var steveNormalTex: texture_2d<f32>;
@group(0) @binding(4) var stevePbrTex: texture_2d<f32>;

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

const POM_DEPTH: f32 = 0.0;
const NORMAL_STRENGTH: f32 = 0.20;
const BUMP_STRENGTH: f32 = 0.45;
const AO_INTENSITY: f32 = 1.30;
const AMBIENT_LIGHT: f32 = 0.58;

@vertex fn vsSteve(in: VSIn) -> VSOut {
    let worldPos = sp.model * vec4<f32>(in.pos, 1.0);
    var out: VSOut;
    out.position = sp.viewProj * worldPos;
    out.worldPos = worldPos.xyz;
    out.normal = normalize((sp.model * vec4<f32>(in.normal, 0.0)).xyz);
    out.uv = in.uv;
    return out;
}

fn srgbToLinear(c: vec3<f32>) -> vec3<f32> {
    return pow(max(c, vec3<f32>(0.0001)), vec3<f32>(2.2));
}

fn evalSkyRefl(dir: vec3<f32>, overcast: f32, flash: f32) -> vec3<f32> {
    let elev = clamp(max(dir.y, 0.0), 0.0, 1.0);
    let hor = mix(vec3<f32>(0.76, 0.87, 0.98), vec3<f32>(0.50, 0.56, 0.64), overcast);
    let zen = mix(vec3<f32>(0.20, 0.48, 0.88), vec3<f32>(0.23, 0.28, 0.36), overcast);
    return mix(hor, zen, pow(elev, 0.52)) + vec3<f32>(0.28, 0.31, 0.42) * flash * 0.78;
}

@fragment fn fsSteve(in: VSOut) -> @location(0) vec4<f32> {
    let baseTex = textureSample(steveAlbedoTex, steveSampler, in.uv);
    if (baseTex.a < 0.05) {
        discard;
    }

    let toCam = sp.camPos.xyz - in.worldPos;
    let dist = length(toCam);
    let V = toCam / max(dist, 0.0001);

    var geoN = normalize(in.normal);
    if (dot(geoN, V) < 0.0) {
        geoN = -geoN;
    }

    let nSample = textureSample(steveNormalTex, steveSampler, in.uv).rgb;
    let pbr = textureSample(stevePbrTex, steveSampler, in.uv);

    let bakedAO = clamp(pbr.r, 0.0, 1.0);
    var rough = clamp(pbr.g, 0.12, 0.96);
    let met = clamp(pbr.b, 0.0, 1.0);
    let heightVal = clamp(pbr.a, 0.0, 1.0);

    var uv = in.uv;
    if (POM_DEPTH > 0.0001) {
        uv = clamp(uv - V.xz * (POM_DEPTH * (1.0 - heightVal)), vec2<f32>(0.0), vec2<f32>(1.0));
    }

    let texel = textureSample(steveAlbedoTex, steveSampler, uv);
    if (texel.a < 0.05) {
        discard;
    }

    let bumpDelta = (heightVal - 0.5) * BUMP_STRENGTH * 0.35;
    let nStr = NORMAL_STRENGTH + abs(bumpDelta);
    let tn = (nSample * 2.0 - 1.0) * vec3<f32>(nStr, nStr, 1.0);
    let upRef = select(vec3<f32>(0.0, 1.0, 0.0), vec3<f32>(1.0, 0.0, 0.0), abs(geoN.y) > 0.92);
    let T = normalize(cross(upRef, geoN));
    let B = cross(geoN, T);
    let n = normalize(T * tn.x + B * tn.y + geoN * (tn.z + bumpDelta * 0.25));

    let ao = clamp(pow(max(mix(0.45, 1.0, bakedAO), 0.001), AO_INTENSITY), 0.15, 1.0);

    let sunDir = normalize(sp.sunDir.xyz);
    let overcast = max(sp.waterInfo.z, sp.weather.x * 0.85);
    let flash = sp.weather.z;
    let wet = sp.waterInfo.y;
    let waterY = sp.waterInfo.x;

    var alb = srgbToLinear(texel.rgb);
    let soak = 1.0 - smoothstep(waterY - 0.04, waterY + 0.35, in.worldPos.y);
    let wMix = clamp(max(wet * 0.65, soak * 0.85), 0.0, 1.0);
    if (wMix > 0.01) {
        alb = mix(alb, pow(max(alb, vec3<f32>(0.001)), vec3<f32>(1.12)) * 0.72, wMix);
        rough = mix(rough, 0.22, wMix * 0.7);
    }

    let ndl = max(dot(n, sunDir), 0.0);
    let ndv = max(dot(n, V), 0.001);
    let H = normalize(sunDir + V);
    let ndh = max(dot(n, H), 0.0);
    let hdv = max(dot(H, V), 0.0);

    let F0 = mix(vec3<f32>(0.04), alb, met);
    let F = F0 + (1.0 - F0) * pow(1.0 - hdv, 5.0);
    let a2 = pow(rough, 4.0);
    let D = a2 / max(3.14159265 * pow(ndh * ndh * (a2 - 1.0) + 1.0, 2.0), 0.0001);
    let k = pow(rough + 1.0, 2.0) / 8.0;
    let G = (ndv / (ndv * (1.0 - k) + k)) * (ndl / (ndl * (1.0 - k) + k));
    let spec = (D * G * F) / max(4.0 * ndv * ndl, 0.001);
    let diff = (1.0 - F) * (1.0 - met) * alb;

    let skyAmb = mix(vec3<f32>(0.24, 0.30, 0.38), vec3<f32>(0.54, 0.66, 0.82), n.y * 0.5 + 0.5)
               * (AMBIENT_LIGHT / 0.58) * mix(0.64, 0.94, overcast);

    var col = (diff + spec) * vec3<f32>(1.72, 1.54, 1.30) * ndl * (1.0 - overcast * 0.82)
            + alb * skyAmb * ao;

    if (flash > 0.002) {
        let boltDir = normalize(vec3<f32>(0.35, 0.68, -0.64));
        col = col + alb * vec3<f32>(0.85, 0.88, 1.15) * max(dot(n, boltDir), 0.15) * flash * 1.45 * ao;
    }

    if (in.worldPos.y < waterY) {
        let travel = max(0.0, waterY - in.worldPos.y) * 1.45 + dist * 0.12;
        let ab = exp(-vec3<f32>(0.24, 0.072, 0.042) * travel);
        col = col * ab + mix(vec3<f32>(0.015, 0.14, 0.22), vec3<f32>(0.010, 0.075, 0.125), overcast) * (1.0 - ab);
    }

    if (sp.waterInfo.w < 0.5) {
        let fogCol = evalSkyRefl(vec3<f32>(-V.x, max(-V.y, 0.0), -V.z), overcast, flash);
        col = mix(col, fogCol, clamp(1.0 - exp(-dist * dist * mix(0.000036, 0.00010, overcast)), 0.0, 0.78));
    }

    let mapped = clamp((col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14), vec3<f32>(0.0), vec3<f32>(1.0));
    return vec4<f32>(pow(max(mapped, vec3<f32>(0.0)), vec3<f32>(1.0 / 2.2)), 1.0);
}
`;

const STEVE_GROUP_NAMES = [
    "head", "hat_layer",
    "body", "body_layer",
    "right_arm", "right_arm_layer",
    "left_arm", "left_arm_layer",
    "right_leg", "right_leg_layer",
    "left_leg", "left_leg_layer"
];

function withTimeout(promise, ms, fallbackValue) {
    return Promise.race([
        promise,
        new Promise((resolve) => setTimeout(() => resolve(fallbackValue), ms))
    ]);
}

function steveCandidatePaths(names) {
    const out = [];
    for (const n of names) {
        out.push(
            `./assets/textures/entity/steve/${n}`,
            `assets/textures/entity/steve/${n}`,
            `./steve/${n}`,
            `./${n}`,
            n
        );
    }
    return out;
}

async function fetchSteveBitmap(names) {
    for (const p of steveCandidatePaths(names)) {
        try {
            const r = await withTimeout(fetch(p), 4000, null);
            if (!r || !r.ok) continue;
            const bmp = await withTimeout(createImageBitmap(await r.blob()), 4000, null);
            if (bmp) return bmp;
        } catch {}
    }
    return null;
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
function mat4Translate(tx, ty, tz) { return new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, tx,ty,tz,1]); }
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

function buildPivotModel(parentMat, pivot, rx, ry, rz) {
    const [px, py, pz] = pivot;
    let m = mat4Multiply(parentMat, mat4Translate(px, py, pz));
    if (ry) m = mat4Multiply(m, mat4RotY(ry));
    if (rx) m = mat4Multiply(m, mat4RotX(rx));
    if (rz) m = mat4Multiply(m, mat4RotZ(rz));
    return mat4Multiply(m, mat4Translate(-px, -py, -pz));
}

export function createSteveSystem({
    device = null,
    format = null,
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

    const groupsData = Object.fromEntries(
        STEVE_GROUP_NAMES.map((name) => [name, { pivot: [0, 0, 0], buffer: null, count: 0 }])
    );

    let bindGroupLayout = null, pipeline = null, sampler = null, steveViews = null;
    const uniformStride = 256;
    const partUniformBuffer = (device && format && typeof GPUBufferUsage !== "undefined")
        ? device.createBuffer({
            label: "Steve Mesh Uniforms",
            size: uniformStride * STEVE_GROUP_NAMES.length,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        })
        : null;
    const partUniformData = new Float32Array(64);
    let bindGroups = [];

    function rebuildBindGroups() {
        if (!device || !bindGroupLayout || !sampler || !steveViews || !partUniformBuffer) return;
        const { albedoView, normalView, pbrView } = steveViews;
        if (!albedoView || !normalView || !pbrView) return;
        bindGroups = STEVE_GROUP_NAMES.map((_, i) => device.createBindGroup({
            layout: bindGroupLayout,
            entries: [
                { binding: 0, resource: { buffer: partUniformBuffer, offset: i * uniformStride, size: uniformStride } },
                { binding: 1, resource: sampler },
                { binding: 2, resource: albedoView },
                { binding: 3, resource: normalView },
                { binding: 4, resource: pbrView }
            ]
        }));
    }

    async function loadStevePbrTextures() {
        const [baseBmp, normBmp, aoBmp, roughBmp, metBmp, heightBmp, bumpBmp] = await Promise.all([
            fetchSteveBitmap(["1000217732_basecolor.png"]),
            fetchSteveBitmap(["1000217732_normal.png"]),
            fetchSteveBitmap(["1000217732_ao.png"]),
            fetchSteveBitmap(["1000217732_roughness.png"]),
            fetchSteveBitmap(["1000217732_metallic.png"]),
            fetchSteveBitmap(["1000217732_height.png"]),
            fetchSteveBitmap(["1000217732_bump.png"])
        ]);

        const texSize = Math.min(
            device.limits?.maxTextureDimension2D || 2048,
            baseBmp ? Math.max(baseBmp.width, baseBmp.height, 64) : 256
        );
        const pixelCount = texSize * texSize;
        const canvas = document.createElement("canvas");
        canvas.width = texSize;
        canvas.height = texSize;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });

        const makeTex = (label, bmp, fallbackColor) => {
            ctx.clearRect(0, 0, texSize, texSize);
            if (bmp) {
                ctx.drawImage(bmp, 0, 0, texSize, texSize);
                bmp.close();
            } else {
                ctx.fillStyle = fallbackColor;
                ctx.fillRect(0, 0, texSize, texSize);
            }
            const tex = device.createTexture({
                label,
                size: [texSize, texSize, 1],
                format: "rgba8unorm",
                usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT
            });
            device.queue.copyExternalImageToTexture({ source: canvas }, { texture: tex }, [texSize, texSize]);
            return tex.createView();
        };

        const extractGray = (bmp) => {
            if (!bmp) return null;
            try {
                ctx.clearRect(0, 0, texSize, texSize);
                ctx.drawImage(bmp, 0, 0, texSize, texSize);
                const data = ctx.getImageData(0, 0, texSize, texSize).data;
                const out = new Uint8Array(pixelCount);
                for (let i = 0; i < pixelCount; i++) out[i] = data[i * 4];
                return out;
            } catch {
                return null;
            } finally {
                bmp.close();
            }
        };

        const albedoView = makeTex("Steve Basecolor", baseBmp, "#c79a7b");
        const normalView = makeTex("Steve Normal", normBmp, "rgb(128,128,255)");

        const aoCh = extractGray(aoBmp);
        const roughCh = extractGray(roughBmp);
        const metCh = extractGray(metBmp);
        const heightCh = extractGray(heightBmp);
        const bumpCh = extractGray(bumpBmp);

        const packed = ctx.createImageData(texSize, texSize);
        const dst = packed.data;
        for (let i = 0; i < pixelCount; i++) {
            const o = i * 4;
            dst[o] = aoCh ? aoCh[i] : 255;
            dst[o + 1] = roughCh ? roughCh[i] : 198;
            dst[o + 2] = metCh ? metCh[i] : 0;
            const hVal = heightCh ? heightCh[i] : 128;
            const bVal = bumpCh ? bumpCh[i] : 128;
            dst[o + 3] = Math.round(hVal * (1.0 - 0.45 * 0.35) + bVal * (0.45 * 0.35));
        }
        ctx.putImageData(packed, 0, 0);
        const pbrTex = device.createTexture({
            label: "Steve PBR Packed",
            size: [texSize, texSize, 1],
            format: "rgba8unorm",
            usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT
        });
        device.queue.copyExternalImageToTexture({ source: canvas }, { texture: pbrTex }, [texSize, texSize]);

        canvas.width = 1;
        canvas.height = 1;
        return { albedoView, normalView, pbrView: pbrTex.createView() };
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

            bindGroupLayout = device.createBindGroupLayout({
                label: "Steve Mesh BindGroupLayout",
                entries: [
                    { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: "uniform" } },
                    { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: { type: "filtering" } },
                    { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "float" } },
                    { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "float" } },
                    { binding: 4, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "float" } }
                ]
            });

            const mod = device.createShaderModule({ label: "Steve Mesh PBR Shader", code: STEVE_RASTER_WGSL });
            pipeline = await device.createRenderPipelineAsync({
                label: "Steve Mesh PBR Pipeline",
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

            const texPromise = loadStevePbrTextures()
                .then((views) => { steveViews = views; rebuildBindGroups(); })
                .catch((err) => console.warn("Steve PBR textures failed:", err));

            const meshPromise = (async () => {
                for (const url of [
                    "./assets/models/entity/steve/steve_mesh.json",
                    "assets/models/entity/steve/steve_mesh.json",
                    "./steve_mesh.json"
                ]) {
                    try {
                        const res = await fetch(url);
                        if (!res.ok) continue;
                        const data = await res.json();
                        if (!data?.groups) continue;
                        const stride = Number(data.stride || data.strideFloats || 8);

                        for (const key of STEVE_GROUP_NAMES) {
                            const grp = data.groups[key];
                            if (!Array.isArray(grp?.vertices) || grp.vertices.length < stride * 3) continue;
                            const arr = new Float32Array(grp.vertices);
                            const buf = device.createBuffer({
                                label: `steve_${key}_vb`,
                                size: arr.byteLength,
                                usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST
                            });
                            device.queue.writeBuffer(buf, 0, arr);
                            groupsData[key] = {
                                pivot: Array.isArray(grp.pivot) && grp.pivot.length === 3 ? grp.pivot : [0, 0, 0],
                                buffer: buf,
                                count: arr.length / stride
                            };
                        }
                        meshReady = Boolean(groupsData.head.buffer || groupsData.body.buffer);
                        return;
                    } catch {}
                }
            })();

            await Promise.all([texPromise, meshPromise]);
        } catch (err) {
            console.warn("Steve mesh init failed:", err);
        }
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
                    if (wDep < 1.38 && hitW) {
                        vy = 7.6;
                        stormAudio.playSwimThrough(false, 0.95);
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
                    vy = 8.1;
                    onGround = false;
                    if (shW) {
                        spawnRipple(px, pz, 1.25);
                        stormAudio.playWadingStep(false);
                    }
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
                    if (bc.onDeck) {
                        py = bc.y;
                        if (vy < 0) vy = 0;
                        onGround = true;
                    } else {
                        hitW = true;
                    }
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
        cam, boatInfo, viewMode, rainAmount, unifiedFill, flash, bolt, stormDark, wetness, depthView
    }) {
        if (!meshReady || !pipeline || !partUniformBuffer || !depthView || viewMode === 2) return;
        if (bindGroups.length < STEVE_GROUP_NAMES.length) return;

        const aspect = width / Math.max(1, height);
        const fov = 2 * Math.atan(1.0 / 1.15);
        const proj = mat4Perspective(fov, aspect, 0.1, 240.0);
        const fx = -Math.sin(cam.lookYaw) * Math.cos(cam.lookPitch);
        const fy = -Math.sin(cam.lookPitch);
        const fz = -Math.cos(cam.lookYaw) * Math.cos(cam.lookPitch);
        const view = mat4LookAt(cam.x, cam.y, cam.z, cam.x + fx, cam.y + fy, cam.z + fz);
        const viewProj = mat4Multiply(proj, view);

        const inBoat = Boolean(boatInfo?.inBoat);
        const bodyYaw = inBoat ? (boatInfo.boatYaw || 0) : playerYaw;
        let rootMat = mat4Multiply(mat4Translate(px, py, pz), mat4RotY(bodyYaw));
        if (inBoat) {
            rootMat = mat4Multiply(rootMat, mat4RotX(boatInfo.pitch || 0));
            rootMat = mat4Multiply(rootMat, mat4RotZ(boatInfo.roll || 0));
        }

        const sw = Math.sin(walkPhase) * Math.min(walkSpeed, 1.0) * 0.65;
        const headRelYaw = Math.max(-0.88, Math.min(0.88, wrapAngle(headYaw - playerYaw)));
        const bLean = inBoat ? (boatInfo.bodyLean || 0) : 0;
        const eq = boatInfo?.paddleEquip || 0;
        const gr = boatInfo?.grabReach || 0;

        const lArmRx = inBoat ? (-0.58 - eq * 0.42 - gr * 0.32 + (boatInfo.leftSweep || 0) * 0.85) : sw;
        const rArmRx = inBoat ? (-0.58 - eq * 0.42 - gr * 0.32 + (boatInfo.rightSweep || 0) * 0.85) : -sw;
        const lArmRz = inBoat ? (-0.22 - eq * 0.16) : 0;
        const rArmRz = inBoat ? (0.22 + eq * 0.16) : 0;
        const legRx = inBoat ? -1.42 : 0;

        const waistMat = buildPivotModel(rootMat, groupsData.body.pivot, bLean, 0, 0);
        const headMat = buildPivotModel(waistMat, groupsData.head.pivot, headPitch, headRelYaw, 0);
        const rArmMat = buildPivotModel(waistMat, groupsData.right_arm.pivot, rArmRx, 0, rArmRz);
        const lArmMat = buildPivotModel(waistMat, groupsData.left_arm.pivot, lArmRx, 0, lArmRz);
        const rLegMat = buildPivotModel(rootMat, groupsData.right_leg.pivot, inBoat ? legRx : sw, 0, 0);
        const lLegMat = buildPivotModel(rootMat, groupsData.left_leg.pivot, inBoat ? legRx : -sw, 0, 0);

        const groupMatrices = {
            head: headMat,
            hat_layer: headMat,
            body: waistMat,
            body_layer: waistMat,
            right_arm: rArmMat,
            right_arm_layer: rArmMat,
            left_arm: lArmMat,
            left_arm_layer: lArmMat,
            right_leg: rLegMat,
            right_leg_layer: rLegMat,
            left_leg: lLegMat,
            left_leg_layer: lLegMat
        };

        const underCam = cam.y < WATER_Y ? 1.0 : 0.0;
        const pass = encoder.beginRenderPass({
            colorAttachments: [{ view: colorView, loadOp: "load", storeOp: "store" }],
            depthStencilAttachment: {
                view: depthView,
                depthLoadOp: "load",
                depthStoreOp: "store"
            }
        });
        pass.setPipeline(pipeline);

        for (let i = 0; i < STEVE_GROUP_NAMES.length; i++) {
            const key = STEVE_GROUP_NAMES[i];
            const grp = groupsData[key];
            const bg = bindGroups[i];
            if (!grp.buffer || grp.count === 0 || !bg) continue;

            partUniformData.set(viewProj, 0);
            partUniformData.set(groupMatrices[key] || rootMat, 16);
            partUniformData[32] = cam.x; partUniformData[33] = cam.y; partUniformData[34] = cam.z; partUniformData[35] = 0;
            partUniformData[36] = -0.24; partUniformData[37] = 0.54; partUniformData[38] = -0.806; partUniformData[39] = 0;
            partUniformData[40] = rainAmount; partUniformData[41] = unifiedFill; partUniformData[42] = flash; partUniformData[43] = bolt;
            partUniformData[44] = WATER_Y; partUniformData[45] = wetness; partUniformData[46] = stormDark; partUniformData[47] = underCam;
            device.queue.writeBuffer(partUniformBuffer, i * uniformStride, partUniformData);

            pass.setBindGroup(0, bg);
            pass.setVertexBuffer(0, grp.buffer);
            pass.draw(grp.count);
        }
        pass.end();
    }

    function getState() {
        return {
            px, py, pz, playerYaw, walkPhase, walkSpeed, headPitch,
            headRelYaw: Math.max(-0.88, Math.min(0.88, wrapAngle(headYaw - playerYaw))),
            meshReady
        };
    }

    return {
        update,
        getState,
        applyBoardResult,
        resetHeadFacingUser,
        computeCameraState,
        renderRasterPass
    };
}
