// terrain.js — Farmland heightfield, ridge normals, self-shadowing & voxel/entity PBR shading

export const TERRAIN_WGSL_CODE = /* wgsl */ `
const FARM_DISP: f32 = 0.24;
const FARM_UV_SCALE: f32 = 0.45;
const FARM_NORM: f32 = 0.85;
const FARM_AO: f32 = 1.25;

fn sampleFarmH(xz: vec2<f32>, dist: f32) -> f32 {
    let ridge = 0.5 + 0.5 * sin(xz.x * 3.14159265 * 1.5);
    let micro = (noise2(xz * 2.4) - 0.5) * 0.16;
    let fade = 1.0 - smoothstep(10.0, 34.0, dist);
    return clamp((ridge * 0.84 + micro) * fade, 0.0, 1.0);
}

fn farmRidgeNormal(xz: vec2<f32>, dist: f32) -> vec3<f32> {
    let e = 0.05;
    let h0 = sampleFarmH(xz, dist) * FARM_DISP;
    let hx = sampleFarmH(xz + vec2<f32>(e, 0.0), dist) * FARM_DISP;
    let hz = sampleFarmH(xz + vec2<f32>(0.0, e), dist) * FARM_DISP;
    return normalize(vec3<f32>(h0 - hx, e, h0 - hz));
}

fn traceFarmSelfShadow(pos: vec3<f32>, baseY: f32, dist: f32, sunDir: vec3<f32>) -> f32 {
    if (sunDir.y <= 0.05) { return 1.0; }
    var shd = 1.0;
    for (var i = 1; i <= 5; i++) {
        let t = f32(i) * 0.14;
        let p = pos + sunDir * t;
        let hSurf = baseY + sampleFarmH(p.xz, dist + t) * FARM_DISP;
        if (p.y < hSurf - 0.015) {
            shd = min(shd, 0.45);
        }
    }
    return shd;
}

fn materialAlbedo(mat: u32, hitPos: vec3<f32>, normal: vec3<f32>, dist: f32) -> vec3<f32> {
    let uv = hitPos.xz * 0.5 + hitPos.y * 0.25;
    if (mat == 2u) {
        let sUV = fract(hitPos.xz * FARM_UV_SCALE);
        return srgbToLinear(sampleTexRGBA(sUV, 2, dist, FARM_UV_SCALE).rgb);
    }
    if (mat == 3u) {
        if (normal.y > 0.5) {
            return srgbToLinear(sampleTexRGBA(uv, 3, dist, 0.5).rgb);
        }
        return srgbToLinear(sampleTexRGBA(uv, 12, dist, 0.5).rgb);
    }
    if (mat == 5u) {
        if (normal.y > 0.5) {
            return srgbToLinear(sampleTexRGBA(uv, 3, dist, 0.5).rgb) * vec3<f32>(0.76, 0.66, 0.56);
        }
        return srgbToLinear(sampleTexRGBA(uv, 4, dist, 0.5).rgb);
    }
    if (mat == 4u) {
        return srgbToLinear(sampleTexRGBA(uv, 1, dist, 0.5).rgb) * vec3<f32>(0.78, 0.62, 0.48);
    }
    return srgbToLinear(sampleTexRGBA(uv, 5, dist, 0.5).rgb);
}

fn shadeSolidFast(hit: HitInfo, rd: vec3<f32>, isReflection: bool) -> vec3<f32> {
    let sunDir = normalize(SUN_DIR);
    let storm = max(u.boltData.z, u.weather.x * 0.85);
    let flash = u.weather.z;
    let wet = clamp(u.wetData.x, 0.0, 1.0);

    var alb = materialAlbedo(hit.mat, hit.hitPos, hit.normal, hit.dist);
    var n = hit.normal;

    if (hit.mat == 2u) {
        let sUV = fract(hit.hitPos.xz * FARM_UV_SCALE);
        let nM = sampleTexRGBA(sUV, 31, hit.dist, FARM_UV_SCALE).rgb;
        let mF = (1.0 - smoothstep(1.5, 20.0, hit.dist)) * FARM_NORM;
        n = normalize(farmRidgeNormal(hit.hitPos.xz, hit.dist) + vec3<f32>((nM.x * 2.0 - 1.0) * mF, 0.0, (nM.y * 2.0 - 1.0) * mF));
    }

    let wetFactor = clamp(wet * 0.72 + (1.0 - smoothstep(WATER_Y - 0.05, WATER_Y + 0.35, hit.hitPos.y)) * 0.45, 0.0, 1.0);
    if (wetFactor > 0.01) {
        alb = mix(alb, pow(max(alb, vec3<f32>(0.001)), vec3<f32>(1.14)) * 0.66, wetFactor);
    }

    let ndl = max(dot(n, sunDir), 0.0);
    var shd = 1.0;
    if (!isReflection && ndl > 0.01 && storm < 0.88) {
        shd = traceShadow(hit.hitPos + n * 0.03, sunDir, true);
    }

    let skyAmb = mix(vec3<f32>(0.22, 0.28, 0.36), vec3<f32>(0.50, 0.62, 0.80), n.y * 0.5 + 0.5)
               * mix(0.64, 0.92, storm);
    let ao = entityContactAO(hit.hitPos);

    var col = alb * (
        vec3<f32>(1.82, 1.60, 1.32) * ndl * shd * (1.0 - storm * 0.82) +
        skyAmb * ao +
        vec3<f32>(0.85, 0.88, 1.15) * flash * 1.15 * ao
    );

    if (hit.hitPos.y < WATER_Y) {
        col = col + computeCaustics(hit.hitPos, hit.dist) * shd;
    }

    let rough = mix(0.86, 0.16, wetFactor);
    let H = normalize(sunDir - rd);
    let ndh = max(dot(n, H), 0.0);
    let specPow = mix(18.0, 220.0, 1.0 - rough);
    col = col + vec3<f32>(1.0, 0.97, 0.90) * pow(ndh, specPow) * (0.08 + wetFactor * 0.65) * shd * (1.0 - storm);
    return col;
}
`;
