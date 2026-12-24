// assets/models/entity/boat/boat.js — Full PBR + POM + AO boat shader using 1000216806_* maps, wave-synced buoyancy, solid hull collision & inner-boat stow/grab animation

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
    camPos: vec4<f32>,
    sunDir: vec4<f32>,
    weather: vec4<f32>,
    waterInfo: vec4<f32>,
};

@group(0) @binding(0) var<uniform> bp: BoatPassUniforms;
@group(0) @binding(1) var boatSampler: sampler;
@group(0) @binding(2) var boatAlbedoTex: texture_2d<f32>;
@group(0) @binding(3) var boatNormalTex: texture_2d<f32>;
@group(0) @binding(4) var boatPbrTex: texture_2d<f32>;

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

const POM_DEPTH: f32 = 0.022;
const NORMAL_STRENGTH: f32 = 1.15;
const AO_STRENGTH: f32 = 1.25;

@vertex fn vsBoat(in: VSIn) -> VSOut {
    let worldPos = bp.model * vec4<f32>(in.pos, 1.0);
    var out: VSOut;
    out.position = bp.viewProj * worldPos;
    out.worldPos = worldPos.xyz;
    out.normal = normalize((bp.model * vec4<f32>(in.normal, 0.0)).xyz);
    out.uv = in.uv;
    return out;
}

fn srgbToLinear(c: vec3<f32>) -> vec3<f32> {
    return pow(max(c, vec3<f32>(0.0001)), vec3<f32>(2.2));
}

fn evalSkyColor(dir: vec3<f32>, storm: f32, flash: f32) -> vec3<f32> {
    let elev = clamp(max(dir.y, 0.0), 0.0, 1.0);
    let hor = mix(vec3<f32>(0.76, 0.87, 0.98), vec3<f32>(0.50, 0.56, 0.64), storm);
    let zen = mix(vec3<f32>(0.18, 0.45, 0.84), vec3<f32>(0.21, 0.26, 0.34), storm);
    return mix(hor, zen, pow(elev, 0.52)) + vec3<f32>(0.28, 0.31, 0.42) * flash * 0.78;
}

@fragment fn fsBoat(in: VSOut) -> @location(0) vec4<f32> {
    let dPosX = dpdx(in.worldPos);
    let dPosY = dpdy(in.worldPos);
    let dUvX = dpdx(in.uv);
    let dUvY = dpdy(in.uv);

    let baseTex = textureSampleGrad(boatAlbedoTex, boatSampler, in.uv, dUvX, dUvY);
    if (baseTex.a < 0.05) {
        discard;
    }

    let toCam = bp.camPos.xyz - in.worldPos;
    let dist = length(toCam);
    let V = toCam / max(dist, 0.0001);

    var geoN = normalize(in.normal);
    if (dot(geoN, V) < 0.0) {
        geoN = -geoN;
    }

    let det = dUvX.x * dUvY.y - dUvX.y * dUvY.x;
    var T = vec3<f32>(1.0, 0.0, 0.0);
    var B = vec3<f32>(0.0, 0.0, 1.0);
    if (abs(det) > 1e-7) {
        let invDet = 1.0 / det;
        let rawT = (dPosX * dUvY.y - dPosY * dUvX.y) * invDet;
        let rawB = (dPosY * dUvX.x - dPosX * dUvY.x) * invDet;
        let orthoT = rawT - geoN * dot(geoN, rawT);
        let lenT = length(orthoT);
        if (lenT > 1e-5) {
            T = orthoT / lenT;
            let crossNT = cross(geoN, T);
            let handed = select(-1.0, 1.0, dot(crossNT, rawB) >= 0.0);
            B = crossNT * handed;
        } else {
            let upRef = select(vec3<f32>(0.0, 1.0, 0.0), vec3<f32>(1.0, 0.0, 0.0), abs(geoN.y) > 0.92);
            T = normalize(cross(upRef, geoN));
            B = cross(geoN, T);
        }
    } else {
        let upRef = select(vec3<f32>(0.0, 1.0, 0.0), vec3<f32>(1.0, 0.0, 0.0), abs(geoN.y) > 0.92);
        T = normalize(cross(upRef, geoN));
        B = cross(geoN, T);
    }

    var uv = in.uv;
    let pomFade = smoothstep(14.0, 2.2, dist);
    let vTS = vec3<f32>(dot(V, T), dot(V, B), max(dot(V, geoN), 0.25));
    var pomHeight = textureSampleGrad(boatPbrTex, boatSampler, uv, dUvX, dUvY).a;

    if (pomFade > 0.02) {
        let numLayers = mix(4.0, 10.0, clamp(1.0 - vTS.z, 0.0, 1.0));
        let steps = i32(numLayers);
        let layerStep = 1.0 / f32(steps);
        let maxShift = -(vTS.xy / max(vTS.z, 0.35)) * (POM_DEPTH * pomFade);
        let deltaUV = maxShift * layerStep;

        var curUV = in.uv;
        var curLayerDepth = 0.0;
        var curMapDepth = 1.0 - pomHeight;
        var prevUV = curUV;
        var prevLayerDepth = 0.0;
        var prevMapDepth = curMapDepth;

        for (var i = 0; i < 10; i++) {
            if (i >= steps || curLayerDepth >= curMapDepth) {
                break;
            }
            prevUV = curUV;
            prevLayerDepth = curLayerDepth;
            prevMapDepth = curMapDepth;

            curUV = curUV + deltaUV;
            curLayerDepth = curLayerDepth + layerStep;
            curMapDepth = 1.0 - textureSampleGrad(boatPbrTex, boatSampler, curUV, dUvX, dUvY).a;
        }

        let afterD = curMapDepth - curLayerDepth;
        let beforeD = prevMapDepth - prevLayerDepth;
        let denom = afterD - beforeD;
        let weight = clamp(select(0.0, afterD / denom, abs(denom) > 1e-5), 0.0, 1.0);
        let candUV = mix(curUV, prevUV, weight);

        let candAlpha = textureSampleGrad(boatAlbedoTex, boatSampler, candUV, dUvX, dUvY).a;
        if (candAlpha >= 0.05) {
            uv = candUV;
            pomHeight = textureSampleGrad(boatPbrTex, boatSampler, uv, dUvX, dUvY).a;
        }
    }

    let texel = textureSampleGrad(boatAlbedoTex, boatSampler, uv, dUvX, dUvY);
    let nSample = textureSampleGrad(boatNormalTex, boatSampler, uv, dUvX, dUvY).rgb;
    let pbr = textureSampleGrad(boatPbrTex, boatSampler, uv, dUvX, dUvY);

    let bakedAO = pbr.r;
    var rough = clamp(pbr.g, 0.08, 0.96);
    let met = clamp(pbr.b, 0.0, 1.0);
    let heightVal = pbr.a;

    let nFade = mix(0.45, 1.0, smoothstep(24.0, 2.0, dist)) * NORMAL_STRENGTH;
    let tn = vec3<f32>((nSample.xy * 2.0 - 1.0) * nFade, max(nSample.z * 2.0 - 1.0, 0.05));
    let n = normalize(T * tn.x + B * tn.y + geoN * tn.z);

    let cavityAO = mix(0.68, 1.0, smoothstep(0.08, 0.72, heightVal));
    let ao = clamp(pow(mix(0.28, 1.0, bakedAO) * cavityAO, AO_STRENGTH), 0.14, 1.0);

    let sunDir = normalize(bp.sunDir.xyz);
    let overcast = max(bp.waterInfo.z, bp.weather.x * 0.85);
    let flash = bp.weather.z;
    let wet = bp.waterInfo.y;
    let waterY = bp.waterInfo.x;

    let sunTS = vec3<f32>(dot(sunDir, T), dot(sunDir, B), dot(sunDir, geoN));
    var pomShadow = 1.0;
    if (pomFade > 0.05 && sunTS.z > 0.08 && overcast < 0.85) {
        let sStep = (sunTS.xy / max(sunTS.z, 0.35)) * (POM_DEPTH * pomFade * 0.45);
        let h1 = textureSampleGrad(boatPbrTex, boatSampler, uv + sStep * 0.45, dUvX, dUvY).a;
        let h2 = textureSampleGrad(boatPbrTex, boatSampler, uv + sStep * 0.95, dUvX, dUvY).a;
        let occ = max(max(0.0, h1 - heightVal - 0.05) * 1.6, max(0.0, h2 - heightVal - 0.11) * 1.3);
        pomShadow = clamp(1.0 - occ * pomFade * (1.0 - overcast), 0.35, 1.0);
    }

    var alb = srgbToLinear(texel.rgb);
    let waterlineWet = 1.0 - smoothstep(waterY - 0.04, waterY + 0.32, in.worldPos.y);
    let rainWet = wet * mix(0.45, 0.92, clamp(n.y * 0.5 + 0.5, 0.0, 1.0));
    let wMix = clamp(max(waterlineWet, rainWet), 0.0, 1.0);
    if (wMix > 0.01) {
        alb = mix(alb, pow(max(alb, vec3<f32>(0.0005)), vec3<f32>(1.15)) * 0.54, wMix);
        rough = mix(rough, 0.10, wMix * 0.84);
    }

    let ndl = max(dot(n, sunDir), 0.0);
    let ndv = max(dot(n, V), 0.001);
    let H = normalize(sunDir + V);
    let ndh = max(dot(n, H), 0.0);
    let hdv = max(dot(H, V), 0.0);

    let F0 = mix(vec3<f32>(0.04), alb, met);
    let F = F0 + (1.0 - F0) * pow(1.0 - hdv, 5.0);
    let a = rough * rough;
    let a2 = max(a * a, 0.0004);
    let denomD = ndh * ndh * (a2 - 1.0) + 1.0;
    let D = a2 / max(3.14159265 * denomD * denomD, 0.0001);
    let k = (rough + 1.0) * (rough + 1.0) * 0.125;
    let G = (ndv / (ndv * (1.0 - k) + k)) * (ndl / (ndl * (1.0 - k) + k));

    let spec = (D * G * F) / max(4.0 * ndv * ndl, 0.001);
    let diff = (1.0 - F) * (1.0 - met) * alb;
    let sunLight = vec3<f32>(1.88, 1.66, 1.38) * (1.0 - overcast * 0.82) * pomShadow;

    let skyAmb = mix(vec3<f32>(0.22, 0.28, 0.36), vec3<f32>(0.52, 0.62, 0.78), n.y * 0.5 + 0.5)
               * mix(0.64, 0.92, overcast);
    let specAO = clamp(mix(ao, 1.0, 0.25), 0.0, 1.0);

    var col = (diff + spec * specAO) * sunLight * ndl + alb * skyAmb * ao;

    let R = reflect(-V, n);
    let envCol = evalSkyColor(R, overcast, flash);
    let fresnelEnv = F0 + (max(vec3<f32>(1.0 - rough), F0) - F0) * pow(1.0 - ndv, 5.0);
    let envStr = mix(0.24, 0.88, max(met, wMix * 0.78)) * (1.0 - rough * 0.70);
    col = col + envCol * fresnelEnv * envStr * specAO;

    if (flash > 0.002) {
        let boltDir = normalize(vec3<f32>(0.35, 0.68, -0.64));
        let bH = normalize(boltDir + V);
        let bSpec = pow(max(dot(n, bH), 0.0), mix(12.0, 96.0, 1.0 - rough)) * (1.0 - rough) * 0.75;
        col = col + (alb * max(dot(n, boltDir), 0.14) + vec3<f32>(bSpec)) * vec3<f32>(0.78, 0.84, 1.15) * flash * 1.15 * ao;
    }

    if (in.worldPos.y < waterY) {
        let travel = max(0.0, waterY - in.worldPos.y) * 1.45 + dist * 0.12;
        let ab = exp(-vec3<f32>(0.24, 0.072, 0.042) * travel);
        col = col * ab + mix(vec3<f32>(0.015, 0.14, 0.22), vec3<f32>(0.010, 0.075, 0.125), overcast) * (1.0 - ab);
    }

    if (bp.waterInfo.w < 0.5) {
        let fogCol = evalSkyColor(vec3<f32>(-V.x, max(-V.y, 0.0), -V.z), overcast, flash);
        col = mix(col, fogCol, clamp(1.0 - exp(-dist * dist * mix(0.000036, 0.00010, overcast)), 0.0, 0.78));
    }

    let mapped = clamp((col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14), vec3<f32>(0.0), vec3<f32>(1.0));
    return vec4<f32>(pow(max(mapped, vec3<f32>(0.0)), vec3<f32>(1.0 / 2.2)), 1.0);
}
`;

function withTimeout(promise, ms, fallbackValue) {
    return Promise.race([
        promise,
        new Promise((resolve) => setTimeout(() => resolve(fallbackValue), ms))
    ]);
}

function candidatePaths(names) {
    const out = [];
    for (const n of names) {
        out.push(
            `./assets/textures/entity/boat/${n}`,
            `assets/textures/entity/boat/${n}`,
            `./boat/${n}`,
            `./programme/${n}`,
            `./${n}`,
            n
        );
    }
    return out;
}

async function fetchBitmap(names) {
    for (const p of candidatePaths(names)) {
        try {
            const r = await withTimeout(fetch(p), 4000, null);
            if (!r || !r.ok) continue;
            const bmp = await withTimeout(createImageBitmap(await r.blob()), 4000, null);
            if (bmp) return bmp;
        } catch {}
    }
    return null;
}

function createMipmappedTexture(device, label, texSize, mipLevels, sourceCanvas) {
    const tex = device.createTexture({
        label,
        size: [texSize, texSize, 1],
        mipLevelCount: mipLevels,
        format: "rgba8unorm",
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT
    });
    const mipCanvas = document.createElement("canvas");
    const mipCtx = mipCanvas.getContext("2d");
    let cur = texSize;
    for (let l = 0; l < mipLevels; l++) {
        mipCanvas.width = cur;
        mipCanvas.height = cur;
        mipCtx.imageSmoothingEnabled = true;
        mipCtx.imageSmoothingQuality = "high";
        mipCtx.clearRect(0, 0, cur, cur);
        mipCtx.drawImage(sourceCanvas, 0, 0, cur, cur);
        device.queue.copyExternalImageToTexture(
            { source: mipCanvas },
            { texture: tex, mipLevel: l },
            [cur, cur]
        );
        cur = Math.max(1, cur >> 1);
    }
    mipCanvas.width = 1;
    mipCanvas.height = 1;
    return tex;
}

async function loadBoatPbrTextures(device) {
    const [baseBmp, normBmp, aoBmp, roughBmp, metBmp, heightBmp, bumpBmp] = await Promise.all([
        fetchBitmap(["1000216806_basecolor.png", "boat.png"]),
        fetchBitmap(["1000216806_normal.png"]),
        fetchBitmap(["1000216806_ao.png"]),
        fetchBitmap(["1000216806_roughness.png"]),
        fetchBitmap(["1000216806_metallic.png"]),
        fetchBitmap(["1000216806_height.png"]),
        fetchBitmap(["1000216806_bump.png"])
    ]);

    let texSize = 1024;
    if (baseBmp && Math.max(baseBmp.width, baseBmp.height) <= 512) texSize = 512;
    const maxDim = device.limits?.maxTextureDimension2D || 2048;
    texSize = Math.min(texSize, maxDim >= 1024 ? 1024 : 512);
    const mipLevels = Math.floor(Math.log2(texSize)) + 1;

    const workCanvas = document.createElement("canvas");
    workCanvas.width = texSize;
    workCanvas.height = texSize;
    const workCtx = workCanvas.getContext("2d", { willReadFrequently: true });
    const pixelCount = texSize * texSize;

    workCtx.clearRect(0, 0, texSize, texSize);
    if (baseBmp) {
        workCtx.drawImage(baseBmp, 0, 0, texSize, texSize);
        baseBmp.close();
    } else {
        workCtx.fillStyle = "#7a4e2a";
        workCtx.fillRect(0, 0, texSize, texSize);
    }
    const albedoTex = createMipmappedTexture(device, "Boat Basecolor PBR", texSize, mipLevels, workCanvas);

    workCtx.clearRect(0, 0, texSize, texSize);
    if (normBmp) {
        workCtx.drawImage(normBmp, 0, 0, texSize, texSize);
        normBmp.close();
    } else {
        workCtx.fillStyle = "rgb(128,128,255)";
        workCtx.fillRect(0, 0, texSize, texSize);
    }
    const normalTex = createMipmappedTexture(device, "Boat Normal PBR", texSize, mipLevels, workCanvas);

    function extractGray(bmp) {
        if (!bmp) return null;
        try {
            workCtx.clearRect(0, 0, texSize, texSize);
            workCtx.drawImage(bmp, 0, 0, texSize, texSize);
            const data = workCtx.getImageData(0, 0, texSize, texSize).data;
            const out = new Uint8Array(pixelCount);
            for (let i = 0; i < pixelCount; i++) out[i] = data[i * 4];
            return out;
        } catch {
            return null;
        } finally {
            bmp.close();
        }
    }

    const aoCh = extractGray(aoBmp);
    const roughCh = extractGray(roughBmp);
    const metCh = extractGray(metBmp);
    const heightCh = extractGray(heightBmp);
    const bumpCh = extractGray(bumpBmp);

    const packedImg = workCtx.createImageData(texSize, texSize);
    const dst = packedImg.data;
    for (let i = 0; i < pixelCount; i++) {
        const o = i * 4;
        dst[o] = aoCh ? aoCh[i] : 255;
        dst[o + 1] = roughCh ? roughCh[i] : 188;
        dst[o + 2] = metCh ? metCh[i] : 0;
        dst[o + 3] = (heightCh && bumpCh)
            ? Math.round(heightCh[i] * 0.72 + bumpCh[i] * 0.28)
            : heightCh ? heightCh[i]
            : bumpCh ? bumpCh[i]
            : 128;
    }
    workCtx.putImageData(packedImg, 0, 0);
    const pbrTex = createMipmappedTexture(device, "Boat Packed AO/Rough/Met/POM", texSize, mipLevels, workCanvas);

    workCanvas.width = 1;
    workCanvas.height = 1;

    return {
        albedoView: albedoTex.createView(),
        normalView: normalTex.createView(),
        pbrView: pbrTex.createView()
    };
}

function pushVertexMirroredX(dst, src, o) {
    dst.push(-src[o], src[o + 1], src[o + 2], -src[o + 3], src[o + 4], src[o + 5], src[o + 6], src[o + 7]);
}

function pushTri(dst, src, i) {
    for (let k = 0; k < 24; k++) dst.push(src[i + k]);
}

function pushTriMirroredX(dst, src, i) {
    pushVertexMirroredX(dst, src, i);
    pushVertexMirroredX(dst, src, i + 16);
    pushVertexMirroredX(dst, src, i + 8);
}

function mirrorAllTrianglesX(src) {
    const out = [];
    for (let i = 0; i + 23 < src.length; i += 24) pushTriMirroredX(out, src, i);
    return out;
}

function mirrorHullFromBestSide(src) {
    const eps = 0.02;
    const leftIdx = [], rightIdx = [], centerIdx = [];
    for (let i = 0; i + 23 < src.length; i += 24) {
        const x0 = src[i], x1 = src[i + 8], x2 = src[i + 16];
        const minX = Math.min(x0, x1, x2), maxX = Math.max(x0, x1, x2);
        if (maxX <= eps && minX < -eps) leftIdx.push(i);
        else if (minX >= -eps && maxX > eps) rightIdx.push(i);
        else centerIdx.push(i);
    }
    const masterIdx = leftIdx.length >= rightIdx.length ? leftIdx : rightIdx;
    if (masterIdx.length === 0) return Array.from(src);
    const out = [];
    for (const i of centerIdx) pushTri(out, src, i);
    for (const i of masterIdx) {
        pushTri(out, src, i);
        pushTriMirroredX(out, src, i);
    }
    return out;
}

function shiftVerticesZ(verts, dz) {
    if (!verts || Math.abs(dz) < 1e-5) return verts;
    const out = Array.from(verts);
    for (let i = 2; i < out.length; i += 8) out[i] += dz;
    return out;
}

function avgVertexX(verts) {
    if (!verts || verts.length < 8) return 0;
    let sum = 0, count = 0;
    for (let i = 0; i < verts.length; i += 8) { sum += verts[i]; count++; }
    return count > 0 ? sum / count : 0;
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
    let bx = startX, by = WATER_Y - 0.08, bz = startZ, boatYaw = startYaw;
    let speed = 0.0, turnVel = 0.0, inBoat = false, canBoard = false, meshReady = false;
    let paddleEquip = 0.0, grabReach = 0.0, rowPhase = 0.0, driveHoldTimer = 0.0;
    let leftSweep = 0.0, rightSweep = 0.0, leftDip = 0.0, rightDip = 0.0, bodyLean = 0.0;
    let hopVel = 0.0, hopOffset = 0.0;
    let lastWakeT = 0.0, prevLeftDipSign = 1, prevRightDipSign = 1, lastOarSplashT = 0.0;

    let bobY = 0.0, bobVel = 0.0;
    let pitch = 0.0, pitchVel = 0.0;
    let roll = 0.0, rollVel = 0.0;

    const boatScale = 1.05;
    const BOAT_WATER_Y_OFFSET = -0.075;
    const seatOffset = [0.0, -0.45, 0.14];
    let hullMinY = 0.0;
    const SOLID_HALF_W = 0.66;
    const SOLID_HALF_L = 0.88;
    const SOLID_DECK_H = 0.52;

    let groupsData = {
        hull: { pivot: [0, 0, 0], buffer: null, count: 0, stowRot: [0, 0, 0], stowOffset: [0, 0, 0] },
        paddle_left: { pivot: [-0.5625, 0.6875, -0.1875], buffer: null, count: 0, stowRot: [0, 1.35, -0.45], stowOffset: [0.24, -0.22, 0.0] },
        paddle_right: { pivot: [0.5625, 0.6875, -0.1875], buffer: null, count: 0, stowRot: [0, -1.35, 0.45], stowOffset: [-0.24, -0.22, 0.0] },
    };

    let bindGroupLayout = null, pipeline = null, sampler = null, boatViews = null;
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
        if (!device || !bindGroupLayout || !sampler || !boatViews || !partUniformBuffer) return;
        const { albedoView, normalView, pbrView } = boatViews;
        if (!albedoView || !normalView || !pbrView) return;
        bindGroups = [0, 1, 2].map((i) => device.createBindGroup({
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

    function uploadVertexGroup(key, verticesArray, pivot, stowData = null) {
        if (!verticesArray || verticesArray.length === 0) return;
        const arr = new Float32Array(verticesArray);
        const buf = device.createBuffer({
            label: `boat_${key}_vb`,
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
                magFilter: "linear",
                minFilter: "linear",
                mipmapFilter: "linear",
                addressModeU: "repeat",
                addressModeV: "repeat",
                maxAnisotropy: 4
            });

            bindGroupLayout = device.createBindGroupLayout({
                label: "Boat PBR BindGroupLayout",
                entries: [
                    { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: "uniform" } },
                    { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: { type: "filtering" } },
                    { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "float" } },
                    { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "float" } },
                    { binding: 4, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "float" } }
                ]
            });

            const mod = device.createShaderModule({ label: "Boat PBR+POM+AO Shader", code: BOAT_RASTER_WGSL });
            const info = await mod.getCompilationInfo();
            const errs = info.messages.filter((m) => m.type === "error");
            if (errs.length) {
                console.error("Boat WGSL error:", errs.map((m) => `Line ${m.lineNum}: ${m.message}`).join("\n"));
                return;
            }

            pipeline = await device.createRenderPipelineAsync({
                label: "Boat PBR+POM+AO Pipeline",
                layout: device.createPipelineLayout({ bindGroupLayouts: [bindGroupLayout] }),
                vertex: {
                    module: mod,
                    entryPoint: "vsBoat",
                    buffers: [{
                        arrayStride: 8 * 4,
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
        } catch (err) {
            console.warn("Boat pipeline init failed:", err);
            return;
        }

        const texPromise = loadBoatPbrTextures(device)
            .then((views) => { boatViews = views; rebuildBindGroups(); })
            .catch((err) => console.warn("Boat PBR textures failed:", err));

        const meshPromise = (async () => {
            for (const url of [
                "./assets/models/entity/boat/boat_mesh.json",
                "assets/models/entity/boat/boat_mesh.json",
                "./boat_mesh.json"
            ]) {
                try {
                    const res = await fetch(url);
                    if (!res.ok) continue;
                    const data = await res.json();
                    if (!data?.groups) continue;

                    let hullCenterZ = 0.0;
                    const hullBounds = { minX: -0.56, maxX: 0.56, minY: 0.0, maxY: 0.55, minZ: -0.85, maxZ: 0.85 };

                    const rawHull = data.groups.hull?.vertices;
                    if (Array.isArray(rawHull) && rawHull.length >= 24) {
                        const mirroredHull = mirrorHullFromBestSide(rawHull);
                        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
                        for (let i = 0; i < mirroredHull.length; i += 8) {
                            const x = mirroredHull[i], y = mirroredHull[i + 1], z = mirroredHull[i + 2];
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
                        uploadVertexGroup("hull", shiftVerticesZ(mirroredHull, -hullCenterZ), [0, 0, 0]);
                    }

                    const leftGrp = data.groups.paddle_left;
                    const rightGrp = data.groups.paddle_right;
                    const leftLen = Array.isArray(leftGrp?.vertices) ? leftGrp.vertices.length : 0;
                    const rightLen = Array.isArray(rightGrp?.vertices) ? rightGrp.vertices.length : 0;

                    if (leftLen > 0 || rightLen > 0) {
                        const srcGrp = leftLen >= rightLen ? leftGrp : rightGrp;
                        const srcVerts = shiftVerticesZ(srcGrp.vertices, -hullCenterZ);
                        const rawPivot = Array.isArray(srcGrp.pivot) && srcGrp.pivot.length === 3
                            ? srcGrp.pivot
                            : (leftLen >= rightLen ? [-0.5625, 0.6875, -0.1875] : [0.5625, 0.6875, -0.1875]);
                        const srcPivot = [rawPivot[0], rawPivot[1], rawPivot[2] - hullCenterZ];
                        const mirroredVerts = mirrorAllTrianglesX(srcVerts);
                        const mirroredPivot = [-srcPivot[0], srcPivot[1], srcPivot[2]];
                        const srcIsLeft = avgVertexX(srcVerts) <= 0;

                        uploadVertexGroup(
                            "paddle_left",
                            srcIsLeft ? srcVerts : mirroredVerts,
                            srcIsLeft ? srcPivot : mirroredPivot,
                            computeStowTransform(srcIsLeft ? srcVerts : mirroredVerts, srcIsLeft ? srcPivot : mirroredPivot, hullBounds, -1)
                        );
                        uploadVertexGroup(
                            "paddle_right",
                            srcIsLeft ? mirroredVerts : srcVerts,
                            srcIsLeft ? mirroredPivot : srcPivot,
                            computeStowTransform(srcIsLeft ? mirroredVerts : srcVerts, srcIsLeft ? mirroredPivot : srcPivot, hullBounds, 1)
                        );
                    }

                    meshReady = Boolean(groupsData.hull.buffer);
                    return;
                } catch {}
            }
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
        for (const [ox, oz] of [[0,0],[.76,0],[-.76,0],[0,.76],[0,-.76],[.56,.56],[-.56,.56],[.56,-.56],[-.56,-.56]]) {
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
        if (ox < oz) {
            nlx = (lx >= 0 ? 1 : -1) * hw;
        } else {
            nlz = (lz >= 0 ? 1 : -1) * hl;
        }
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

        const loadSink = inBoat ? -0.025 : 0.0;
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
            meshReady,
            seatX: seat.seatX, seatY: seat.seatY, seatZ: seat.seatZ,
            turnDelta: boatYaw - prevYaw, speed
        };
    }

    function renderRasterPass(encoder, colorView, width, height, {
        cam, boatInfo, rainAmount, unifiedFill, flash, bolt, stormDark, wetness, depthView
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
        getRenderState: () => ({ bx, by, bz, boatYaw, pitch, roll, speed, inBoat, canBoard, paddleEquip, hideWgslBoat: meshReady ? 1 : 0, meshReady }),
        resize
    };
}
