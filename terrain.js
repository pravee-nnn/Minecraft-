// terrain.js — Voxel DDA raymarching, real-time zero-noise shadows (terrain + Steve + boat), farmland displacement & wet-soil PBR

export const TERRAIN_WGSL_CODE = /* wgsl */ `
fn sampleFarmH(xz: vec2<f32>, dist: f32) -> f32 {
    let m = clamp(log2(max(dist * 0.45, 1.0)) + FARM_MIP + u.wetData.w, 0.0, 6.5);
    return pow(clamp(textureSampleLevel(texArray, texSampler, fract(xz * FARM_UV_SCALE), 32u, m).a, 0.0001, 1.0), FARM_POW);
}

fn farmRidgeNormal(xz: vec2<f32>, dist: f32) -> vec3<f32> {
    let e = mix(0.01, 0.024, smoothstep(2.0, 16.0, dist)) / FARM_UV_SCALE;
    let hC = sampleFarmH(xz, dist);
    let hR = sampleFarmH(xz + vec2<f32>(e, 0.0), dist);
    let hU = sampleFarmH(xz + vec2<f32>(0.0, e), dist);
    return normalize(vec3<f32>((hC - hR) * FARM_DISP / e, 1.0, (hC - hU) * FARM_DISP / e));
}

fn traceVoxelsFast(roIn: vec3<f32>, rd: vec3<f32>, maxSteps: i32) -> HitInfo {
    var info: HitInfo;
    info.hit = false;
    info.dist = 1e6;
    info.blockPos = vec3<i32>(0);
    info.normal = vec3<f32>(0.0, 1.0, 0.0);
    info.blockId = 0u;
    info.hitPos = roIn;
    info.isDisp = false;
    info.isPuddle = false;
    info.puddleT = 1e6;
    info.flowDir = vec2<f32>(0.0);

    var ro = roIn;
    var tOff = 0.0;
    if (ro.y > f32(WY) - 0.01) {
        if (rd.y >= 0.0) { return info; }
        let sk = (f32(WY) - 0.01 - ro.y) / rd.y;
        ro = ro + rd * sk;
        tOff = tOff + sk;
    }

    var mp = vec3<i32>(floor(ro));
    let sRd = select(rd, vec3<f32>(1e-6), abs(rd) < vec3<f32>(1e-6));
    let inv = 1.0 / sRd;
    let dD = abs(inv);
    let rS = vec3<i32>(sign(sRd));
    var sD = (select(vec3<f32>(mp) - ro, vec3<f32>(mp) + 1.0 - ro, sRd > vec3<f32>(0.0))) * inv;
    var mask = vec3<f32>(0.0, 1.0, 0.0);
    var dist = 0.0;

    for (var i = 0; i < maxSteps; i++) {
        if (
            (mp.y >= WY && rS.y > 0) || (mp.y < 0 && rS.y < 0) ||
            (mp.x >= WX && rS.x > 0) || (mp.x < 0 && rS.x < 0) ||
            (mp.z >= WZ && rS.z > 0) || (mp.z < 0 && rS.z < 0)
        ) {
            break;
        }
        let bid = getBlock(mp);
        if (bid != 0u) {
            info.hit = true;
            info.dist = dist + tOff;
            info.blockPos = mp;
            info.normal = -mask * vec3<f32>(rS);
            info.blockId = bid;
            info.hitPos = roIn + rd * info.dist;
            return info;
        }
        if (sD.x < sD.y) {
            if (sD.x < sD.z) {
                dist = sD.x; sD.x = sD.x + dD.x; mp.x = mp.x + rS.x; mask = vec3<f32>(1.0, 0.0, 0.0);
            } else {
                dist = sD.z; sD.z = sD.z + dD.z; mp.z = mp.z + rS.z; mask = vec3<f32>(0.0, 0.0, 1.0);
            }
        } else {
            if (sD.y < sD.z) {
                dist = sD.y; sD.y = sD.y + dD.y; mp.y = mp.y + rS.y; mask = vec3<f32>(0.0, 1.0, 0.0);
            } else {
                dist = sD.z; sD.z = sD.z + dD.z; mp.z = mp.z + rS.z; mask = vec3<f32>(0.0, 0.0, 1.0);
            }
        }
    }
    return info;
}

fn traceVoxelsPrimary(roIn: vec3<f32>, rd: vec3<f32>, maxSteps: i32) -> HitInfo {
    var info: HitInfo;
    info.hit = false;
    info.dist = 1e6;
    info.blockPos = vec3<i32>(0);
    info.normal = vec3<f32>(0.0, 1.0, 0.0);
    info.blockId = 0u;
    info.hitPos = roIn;
    info.isDisp = false;
    info.isPuddle = false;
    info.puddleT = 1e6;
    info.flowDir = vec2<f32>(0.0);

    var ro = roIn;
    var tOff = 0.0;
    if (ro.y > f32(WY) - 0.01) {
        if (rd.y >= 0.0) { return info; }
        let sk = (f32(WY) - 0.01 - ro.y) / rd.y;
        ro = ro + rd * sk;
        tOff = tOff + sk;
    }

    var mp = vec3<i32>(floor(ro));
    let sRd = select(rd, vec3<f32>(1e-6), abs(rd) < vec3<f32>(1e-6));
    let inv = 1.0 / sRd;
    let dD = abs(inv);
    let rS = vec3<i32>(sign(sRd));
    var sD = (select(vec3<f32>(mp) - ro, vec3<f32>(mp) + 1.0 - ro, sRd > vec3<f32>(0.0))) * inv;
    var mask = vec3<f32>(0.0, 1.0, 0.0);
    var dist = 0.0;

    let qL = u.camAngles.z;
    let maxDD = select(14.0, select(20.0, 26.0, qL > 1.5), qL > 0.5);

    for (var i = 0; i < maxSteps; i++) {
        if (
            (mp.y >= WY && rS.y > 0) || (mp.y < 0 && rS.y < 0) ||
            (mp.x >= WX && rS.x > 0) || (mp.x < 0 && rS.x < 0) ||
            (mp.z >= WZ && rS.z > 0) || (mp.z < 0 && rS.z < 0)
        ) {
            break;
        }

        let bid = getBlock(mp);
        if (bid != 0u) {
            let eN = -mask * vec3<f32>(rS);
            let tEx = min(sD.x, min(sD.y, sD.z));
            let totD = dist + tOff;

            if (bid == 2u && totD < maxDD && getBlock(mp + vec3<i32>(0, 1, 0)) == 0u) {
                let topY = f32(mp.y) + 1.0;
                let baseY = topY - FARM_DISP;
                let p0 = ro + rd * dist;

                if (p0.y <= baseY) {
                    info.hit = true;
                    info.dist = totD;
                    info.blockPos = mp;
                    info.normal = eN;
                    info.blockId = bid;
                    info.hitPos = roIn + rd * info.dist;
                    return info;
                }

                var lpY = baseY - 1.0;
                var fDir = vec2<f32>(0.0);
                let uF = u.weather.y;
                if (uF > 0.01 && topY > WATER_Y + 0.08 && mp.y >= getTopY(mp.x, mp.z)) {
                    lpY = baseY + uF * FARM_DISP * 0.62;
                    let oN = getBlock(mp + vec3<i32>(-1, 0, 0)) == 0u;
                    let oP = getBlock(mp + vec3<i32>(1, 0, 0)) == 0u;
                    let oA = getBlock(mp + vec3<i32>(0, 0, -1)) == 0u;
                    let oB = getBlock(mp + vec3<i32>(0, 0, 1)) == 0u;
                    if (oN || oP || oA || oB) {
                        let fv = vec2<f32>(
                            select(0.0, 1.0, oP) - select(0.0, 1.0, oN),
                            select(0.0, 1.0, oB) - select(0.0, 1.0, oA)
                        );
                        let fl = length(fv);
                        fDir = select(vec2<f32>(0.0), fv / max(fl, 0.001), fl > 0.01);
                    }
                }

                if (p0.y <= baseY + sampleFarmH(p0.xz, totD) * FARM_DISP) {
                    info.hit = true;
                    info.dist = totD;
                    info.blockPos = mp;
                    info.blockId = bid;
                    info.hitPos = roIn + rd * info.dist;
                    if (dist > 0.0001 && eN.y < 0.5 && getBlock(mp + vec3<i32>(eN)) == 0u) {
                        info.normal = eN;
                        info.isDisp = false;
                    } else {
                        info.normal = farmRidgeNormal(p0.xz, totD);
                        info.isDisp = true;
                    }
                    return info;
                }

                var tEnd = tEx;
                var hFloor = false;
                if (rd.y < -0.0001) {
                    let tB = (baseY - ro.y) / rd.y;
                    if (tB < tEnd) {
                        tEnd = tB;
                        hFloor = true;
                    }
                }

                let stp = select(7, select(10, 14, qL > 1.5), qL > 0.5);
                let dt = max(0.0001, (tEnd - dist) / f32(stp));
                var pT = dist;
                var cT = dist;
                var hS = false;

                for (var s = 1; s <= 14; s++) {
                    if (s > stp) { break; }
                    cT = dist + dt * f32(s);
                    let p = ro + rd * cT;
                    if (p.y <= baseY + sampleFarmH(p.xz, cT + tOff) * FARM_DISP) {
                        hS = true;
                        break;
                    }
                    pT = cT;
                }

                var fT = -1.0;
                if (hS) {
                    var lo = pT;
                    var hi = cT;
                    for (var b = 0; b < 3; b++) {
                        let mT = 0.5 * (lo + hi);
                        let mpT = ro + rd * mT;
                        if (mpT.y > baseY + sampleFarmH(mpT.xz, mT + tOff) * FARM_DISP) {
                            lo = mT;
                        } else {
                            hi = mT;
                        }
                    }
                    fT = 0.5 * (lo + hi);
                } else if (hFloor) {
                    fT = tEnd;
                }

                if (fT >= 0.0) {
                    let hP = ro + rd * fT;
                    info.hit = true;
                    info.dist = fT + tOff;
                    info.blockPos = mp;
                    info.blockId = bid;
                    info.hitPos = roIn + rd * info.dist;
                    info.normal = farmRidgeNormal(hP.xz, info.dist);
                    info.isDisp = true;
                    if (lpY > baseY + 0.003 && hP.y < lpY && rd.y < -0.0001) {
                        let tP = (lpY - ro.y) / rd.y;
                        if (tP >= dist - 0.001 && tP < fT) {
                            info.isPuddle = true;
                            info.puddleT = tP + tOff;
                            info.flowDir = fDir;
                        }
                    }
                    return info;
                }
            } else {
                info.hit = true;
                info.dist = totD;
                info.blockPos = mp;
                info.normal = eN;
                info.blockId = bid;
                info.hitPos = roIn + rd * info.dist;
                info.isDisp = (bid == 2u && eN.y > 0.5);
                return info;
            }
        }

        if (sD.x < sD.y) {
            if (sD.x < sD.z) {
                dist = sD.x; sD.x = sD.x + dD.x; mp.x = mp.x + rS.x; mask = vec3<f32>(1.0, 0.0, 0.0);
            } else {
                dist = sD.z; sD.z = sD.z + dD.z; mp.z = mp.z + rS.z; mask = vec3<f32>(0.0, 0.0, 1.0);
            }
        } else {
            if (sD.y < sD.z) {
                dist = sD.y; sD.y = sD.y + dD.y; mp.y = mp.y + rS.y; mask = vec3<f32>(0.0, 1.0, 0.0);
            } else {
                dist = sD.z; sD.z = sD.z + dD.z; mp.z = mp.z + rS.z; mask = vec3<f32>(0.0, 0.0, 1.0);
            }
        }
    }
    return info;
}

fn faceUV(hit: HitInfo) -> vec2<f32> {
    if (hit.isDisp) { return fract(hit.hitPos.xz * FARM_UV_SCALE); }
    let lp = fract(hit.hitPos + vec3<f32>(0.0002));
    if (abs(hit.normal.x) > 0.5) { return vec2<f32>(lp.z, 1.0 - lp.y); }
    if (abs(hit.normal.z) > 0.5) { return vec2<f32>(lp.x, 1.0 - lp.y); }
    return lp.xz;
}

fn applyTangentNormal(geoN: vec3<f32>, nMap: vec3<f32>, str: f32) -> vec3<f32> {
    let tn = (nMap * 2.0 - 1.0) * vec3<f32>(str, str, 1.0);
    if (geoN.y > 0.5)  { return normalize(vec3<f32>(tn.x, tn.z, tn.y)); }
    if (geoN.y < -0.5) { return normalize(vec3<f32>(tn.x, -tn.z, -tn.y)); }
    if (abs(geoN.x) > 0.5) { return normalize(vec3<f32>(geoN.x * tn.z, tn.y, tn.x)); }
    return normalize(vec3<f32>(tn.x, tn.y, geoN.z * tn.z));
}

fn voxelCornerAO(hit: HitInfo) -> f32 {
    if (hit.normal.y < 0.35) { return 1.0; }
    let bp = hit.blockPos + vec3<i32>(0, 1, 0);
    let lp = fract(hit.hitPos.xz + vec2<f32>(0.0002));
    var o = 0.0;
    if (getBlock(bp + vec3<i32>(-1, 0, 0)) != 0u) { o = o + (1.0 - lp.x) * 0.40; }
    if (getBlock(bp + vec3<i32>(1, 0, 0)) != 0u)  { o = o + lp.x * 0.40; }
    if (getBlock(bp + vec3<i32>(0, 0, -1)) != 0u) { o = o + (1.0 - lp.y) * 0.40; }
    if (getBlock(bp + vec3<i32>(0, 0, 1)) != 0u)  { o = o + lp.y * 0.40; }
    if (getBlock(bp + vec3<i32>(-1, 0, -1)) != 0u) { o = o + (1.0 - lp.x) * (1.0 - lp.y) * 0.24; }
    if (getBlock(bp + vec3<i32>(1, 0, -1)) != 0u)  { o = o + lp.x * (1.0 - lp.y) * 0.24; }
    if (getBlock(bp + vec3<i32>(-1, 0, 1)) != 0u)  { o = o + (1.0 - lp.x) * lp.y * 0.24; }
    if (getBlock(bp + vec3<i32>(1, 0, 1)) != 0u)   { o = o + lp.x * lp.y * 0.24; }
    return clamp(1.0 - o * 0.68, 0.42, 1.0);
}

fn entityContactAO(pos: vec3<f32>) -> f32 {
    var ao = 1.0;

    let dS = pos - u.playerPos.xyz;
    if (dS.y < 0.25 && dS.y > -2.4) {
        let r2 = dot(dS.xz, dS.xz);
        if (r2 < 1.2) {
            let vFade = smoothstep(-2.4, -0.02, dS.y) * smoothstep(0.25, 0.0, dS.y);
            ao = ao * (1.0 - exp(-r2 * 4.5) * vFade * 0.46);
        }
    }

    let bLocal = rotY(pos - u.boatPos.xyz, -u.boatPos.w);
    if (bLocal.y < 0.45 && bLocal.y > -3.5) {
        let bx = abs(bLocal.x) / 0.72;
        let bz = abs(bLocal.z) / 1.05;
        let ell = bx * bx + bz * bz;
        if (ell < 2.2) {
            let vFade = smoothstep(-3.5, -0.05, bLocal.y) * smoothstep(0.45, 0.05, bLocal.y);
            ao = ao * (1.0 - exp(-ell * 1.45) * vFade * 0.56);
        }
    }

    return clamp(ao, 0.35, 1.0);
}

fn traceBoatShadow(origin: vec3<f32>, sunDir: vec3<f32>) -> f32 {
    let rel = origin - u.boatPos.xyz;
    if (dot(rel, rel) > 196.0) { return 1.0; }
    let bRo = rotY(rel, -u.boatPos.w);
    let bRd = rotY(sunDir, -u.boatPos.w);
    let hit = intersectBox(bRo, bRd, vec3<f32>(-0.62, -0.02, -0.92), vec3<f32>(0.62, 0.56, 0.92));
    if (hit.x > 0.002) {
        return mix(0.14, 0.34, smoothstep(0.0, 5.5, hit.x));
    }
    return 1.0;
}

fn traceFarmSelfShadow(pos: vec3<f32>, baseY: f32, dist: f32, sunDir: vec3<f32>) -> f32 {
    if (dist > 18.0 || sunDir.y < 0.08) { return 1.0; }
    let stepXZ = sunDir.xz / max(sunDir.y, 0.22);
    var occ = 0.0;
    let d1 = 0.055;
    let d2 = 0.125;
    let h1 = baseY + sampleFarmH(pos.xz + stepXZ * d1, dist) * FARM_DISP;
    let h2 = baseY + sampleFarmH(pos.xz + stepXZ * d2, dist) * FARM_DISP;
    occ = max(occ, (h1 - (pos.y + d1)) * 18.0);
    occ = max(occ, (h2 - (pos.y + d2)) * 11.0);
    let fade = smoothstep(18.0, 3.0, dist);
    return clamp(1.0 - clamp(occ, 0.0, 1.0) * 0.78 * fade, 0.22, 1.0);
}

fn verticalEdgeRunoff(hit: HitInfo) -> f32 {
    let r = u.wetData.y;
    if (r < 0.02 || hit.dist > 16.0) { return 0.0; }
    let hc = select(hit.hitPos.x, hit.hitPos.z, abs(hit.normal.x) > 0.5);
    let ln = hc * 6.5;
    let id = floor(ln);
    let rnd = hash11(id * 17.3 + f32(hit.blockPos.x + hit.blockPos.z) * 3.1);
    if (rnd < 0.38) { return 0.0; }
    let dx = abs(fract(ln) - (0.25 + 0.5 * fract(rnd * 9.7)));
    if (dx > 0.12) { return 0.0; }
    return smoothstep(0.12, 0.0, dx)
         * (0.45 + 0.55 * sin(hit.hitPos.y * 14.0 + u.time * (5.5 + rnd * 3.5) + rnd * 12.0))
         * r * smoothstep(16.0, 2.0, hit.dist);
}

fn traceShadow(origin: vec3<f32>, sunDir: vec3<f32>, incS: bool) -> f32 {
    var shd = 1.0;

    let maxSteps = select(34, select(42, 50, u.camAngles.z > 1.5), u.camAngles.z > 0.5);
    let vHit = traceVoxelsFast(origin, sunDir, maxSteps);
    if (vHit.hit) {
        let baseDark = select(0.16, 0.23, vHit.blockId == 6u);
        shd = min(shd, mix(baseDark, 0.34, smoothstep(0.4, 18.0, vHit.dist)));
    }

    if (incS && shd > 0.18) {
        let sHit = traceSteve(origin, sunDir);
        if (sHit.hit) {
            shd = min(shd, mix(0.14, 0.30, smoothstep(0.0, 4.5, sHit.dist)));
        }
    }

    if (shd > 0.18) {
        shd = min(shd, traceBoatShadow(origin, sunDir));
    }

    return shd;
}

fn shadeSolidFast(hit: HitInfo, rd: vec3<f32>, applyFog: bool) -> vec3<f32> {
    let sunDir = normalize(SUN_DIR);
    let storm = u.boltData.z;
    let isTop = hit.normal.y > 0.5;
    let uv = faceUV(hit);

    var alb = vec3<f32>(0.28, 0.22, 0.16);
    if (hit.blockId == 1u) {
        alb = srgbToLinear(sampleTexRGBA(uv, select(1, 0, isTop), hit.dist, 1.0).rgb);
    } else if (hit.blockId == 2u) {
        alb = srgbToLinear(sampleTexRGBA(select(uv, fract(hit.hitPos.xz * FARM_UV_SCALE), isTop), select(3, 2, isTop), hit.dist, 1.0).rgb);
    } else if (hit.blockId == 3u) {
        alb = srgbToLinear(sampleTexRGBA(uv, select(5, 4, isTop), hit.dist, 1.0).rgb);
    } else if (hit.blockId == 4u) {
        alb = srgbToLinear(sampleTexRGBA(uv, select(select(9, 12, hit.normal.y < -0.5), 6, isTop), hit.dist, 1.0).rgb);
    } else if (hit.blockId == 5u) {
        alb = srgbToLinear(vec3<f32>(0.28, 0.18, 0.11));
    } else {
        alb = srgbToLinear(vec3<f32>(0.22, 0.42, 0.1));
    }

    if (hit.hitPos.y < WATER_Y + 0.35) {
        let soak = 1.0 - smoothstep(WATER_Y - 0.04, WATER_Y + 0.35, hit.hitPos.y);
        alb = mix(alb, pow(max(alb, vec3<f32>(0.001)), vec3<f32>(1.14)) * 0.48, soak);
    }

    let ndl = max(dot(hit.normal, sunDir), 0.0);
    var shd = 1.0;
    if (ndl > 0.01 && storm < 0.9 && hit.dist < 28.0) {
        shd = traceShadow(hit.hitPos + hit.normal * 0.02, sunDir, true);
    }

    var col = alb * (
        vec3<f32>(1.72, 1.52, 1.26) * ndl * shd * mix(1.0, 0.16, storm) +
        mix(vec3<f32>(0.15, 0.22, 0.32), vec3<f32>(0.36, 0.56, 0.82), hit.normal.y * 0.5 + 0.5) * mix(1.0, 0.56, storm) * 0.56 * entityContactAO(hit.hitPos) +
        vec3<f32>(0.75, 0.78, 1.05) * u.weather.z * 0.85
    );

    if (hit.hitPos.y < WATER_Y) {
        col = col + computeCaustics(hit.hitPos, hit.dist) * max(hit.normal.y * 0.5 + 0.5, 0.25) * shd;
    }
    if (applyFog) {
        col = mix(col, evalFogColor(rd), clamp(1.0 - exp(-hit.dist * hit.dist * mix(0.000036, 0.00012, storm)), 0.0, 0.78));
    }
    return col;
}

fn shadeSolidPrimary(hit: HitInfo, rd: vec3<f32>, applyAirFog: bool) -> vec3<f32> {
    let sunDir = normalize(SUN_DIR);
    let storm = u.boltData.z;
    let flash = u.weather.z;
    let wet = u.wetData.x;

    var uv = faceUV(hit);
    var alb = vec3<f32>(0.4);
    var n = hit.normal;
    var ao = 1.0;
    var rough = 0.85;
    var met = 0.0;
    var farmWaterFilm = 0.0;

    let isTop = hit.normal.y > 0.5;
    let isBot = hit.normal.y < -0.5;
    let isSide = abs(hit.normal.y) < 0.45;
    let topY = getTopY(hit.blockPos.x, hit.blockPos.z);
    let expd = hit.blockPos.y >= topY;

    if (hit.blockId == 1u) {
        alb = srgbToLinear(sampleTexRGBA(uv, select(1, 0, isTop), hit.dist, 1.0).rgb);
    } else if (hit.blockId == 2u) {
        if (hit.isDisp) {
            var sUV = uv;
            if (hit.isPuddle) {
                sUV = fract(uv - (rd.xz * 0.22) * max(0.002, hit.dist - hit.puddleT) * FARM_UV_SCALE);
            }
            alb = srgbToLinear(sampleTexRGBA(sUV, 2, hit.dist, FARM_UV_SCALE).rgb);
            let nM = sampleTexRGBA(sUV, 31, hit.dist, FARM_UV_SCALE).rgb;
            let fp = sampleTexRGBA(sUV, 32, hit.dist, FARM_UV_SCALE);
            let cH = sampleFarmH(hit.hitPos.xz, hit.dist);
            ao = clamp(pow(mix(0.42, 1.0, fp.r) * mix(0.42, 1.0, smoothstep(0.04, 0.82, cH)), FARM_AO), 0.14, 1.0);
            rough = clamp(fp.g, 0.18, 0.96);
            met = fp.b;
            let mF = smoothstep(20.0, 1.5, hit.dist) * FARM_NORM;
            n = normalize(hit.normal + vec3<f32>((nM.x * 2.0 - 1.0) * mF, 0.0, (nM.y * 2.0 - 1.0) * mF));

            let blockTopY = f32(hit.blockPos.y) + 1.0;
            let baseY = blockTopY - FARM_DISP;
            let puddleWaterY = select(WATER_Y, baseY + u.weather.y * FARM_DISP * 0.62, u.weather.y > 0.01 && blockTopY > WATER_Y + 0.08 && expd);
            let hAboveWater = hit.hitPos.y - puddleWaterY;

            if (hit.hitPos.y < WATER_Y || hit.isPuddle) {
                alb = pow(max(alb, vec3<f32>(0.001)), vec3<f32>(1.18)) * 0.36;
                rough = 0.09;
                farmWaterFilm = 0.95;
            } else {
                let satRim = 1.0 - smoothstep(0.0, 0.055, hAboveWater);
                let capReach = mix(0.16, 0.075, cH);
                let dampCap = 1.0 - smoothstep(0.0, capReach, hAboveWater);
                let darkFactor = mix(1.0, 0.56, dampCap) * mix(1.0, 0.68, satRim);
                alb = pow(max(alb, vec3<f32>(0.001)), vec3<f32>(1.0 + dampCap * 0.15)) * darkFactor;
                rough = mix(rough, 0.34, dampCap);
                rough = mix(rough, 0.10, satRim);
                farmWaterFilm = max(satRim * 0.92, dampCap * 0.35);
            }
        } else {
            alb = srgbToLinear(sampleTexRGBA(uv, 3, hit.dist, 1.0).rgb);
            rough = 0.88;
        }
    } else if (hit.blockId == 3u) {
        alb = srgbToLinear(sampleTexRGBA(uv, select(5, 4, isTop), hit.dist, 1.0).rgb);
        rough = 0.86;
    } else if (hit.blockId == 4u) {
        if (isTop) {
            let rF = smoothstep(18.0, 2.0, hit.dist);
            if (rF > 0.01) {
                uv = uv + (rd.xz / max(abs(rd.y), 0.38)) * (0.5 - sampleTexRGBA(uv, 8, hit.dist, 1.0).a) * 0.032 * rF;
            }
            alb = srgbToLinear(sampleTexRGBA(uv, 6, hit.dist, 1.0).rgb);
            let nM = sampleTexRGBA(uv, 7, hit.dist, 1.0).rgb;
            let pb = sampleTexRGBA(uv, 8, hit.dist, 1.0);
            ao = mix(0.45, 1.0, pb.r);
            rough = clamp(pb.g, 0.14, 0.96);
            met = pb.b;
            n = applyTangentNormal(hit.normal, nM, mix(0.35, 0.85, rF));
        } else if (isBot) {
            alb = srgbToLinear(sampleTexRGBA(uv, 12, hit.dist, 1.0).rgb);
            rough = 0.9;
        } else {
            alb = srgbToLinear(sampleTexRGBA(uv, 9, hit.dist, 1.0).rgb);
            let nM = sampleTexRGBA(uv, 10, hit.dist, 1.0).rgb;
            let orm = sampleTexRGBA(uv, 11, hit.dist, 1.0);
            ao = mix(0.55, 1.0, orm.r);
            rough = clamp(orm.g, 0.18, 0.96);
            met = orm.b;
            n = applyTangentNormal(hit.normal, nM, 0.65);
        }
    } else if (hit.blockId == 5u) {
        alb = srgbToLinear(mix(
            vec3<f32>(0.22, 0.14, 0.09),
            vec3<f32>(0.36, 0.24, 0.15),
            noise2(vec2<f32>(uv.x * 12.0, uv.y * 4.0) + vec2<f32>(f32(hit.blockPos.x), f32(hit.blockPos.z)))
        ));
    } else {
        alb = srgbToLinear(mix(
            vec3<f32>(0.13, 0.29, 0.07),
            vec3<f32>(0.33, 0.55, 0.14),
            noise2(uv * 8.0 + vec2<f32>(f32(hit.blockPos.x) * 1.7, f32(hit.blockPos.z) * 2.3))
        ));
    }

    if (hit.blockId <= 4u && !hit.isDisp) {
        let sw = 1.0 - smoothstep(WATER_Y - 0.05, WATER_Y + 0.42, hit.hitPos.y);
        alb = mix(alb, pow(max(alb, vec3<f32>(0.001)), vec3<f32>(1.14)) * 0.48, sw);
        rough = mix(rough, 0.14, sw);
        farmWaterFilm = max(farmWaterFilm, sw * 0.65);
    }

    var sRun = 0.0;
    var wFilm = farmWaterFilm;
    if (wet > 0.01 && hit.hitPos.y > WATER_Y - 0.02) {
        if (expd && hit.normal.y > 0.35) {
            wFilm = max(wFilm, wet);
            alb = mix(alb, pow(max(alb, vec3<f32>(0.001)), vec3<f32>(1.16)) * 0.54, wet);
            rough = mix(rough, 0.12, wet);
        } else if (isSide && hit.blockPos.y >= topY - 2) {
            sRun = verticalEdgeRunoff(hit);
            let ds = wet * 0.62 + sRun * 0.38;
            wFilm = max(wFilm, ds * 0.75);
            alb = mix(alb, pow(max(alb, vec3<f32>(0.001)), vec3<f32>(1.14)) * 0.56, ds);
            rough = mix(rough, 0.1, clamp(wet * 0.55 + sRun * 0.85, 0.0, 1.0));
        }
    }

    let ndl = max(dot(n, sunDir), 0.0);
    var shd = 1.0;
    if (ndl > 0.01 && storm < 0.9) {
        shd = traceShadow(hit.hitPos + hit.normal * 0.018, sunDir, true);
        if (hit.isDisp) {
            let baseY = f32(hit.blockPos.y) + 1.0 - FARM_DISP;
            shd = min(shd, traceFarmSelfShadow(hit.hitPos, baseY, hit.dist, sunDir));
        }
    }

    let cAO = ao * voxelCornerAO(hit) * entityContactAO(hit.hitPos);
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

    let directCol = vec3<f32>(1.92, 1.66, 1.36) * ndl * shd * mix(1.0, 0.16, storm);
    let skyShadowBounce = mix(vec3<f32>(0.14, 0.21, 0.30), vec3<f32>(0.36, 0.56, 0.84), n.y * 0.5 + 0.5)
                        * mix(1.0, 0.54, storm) * mix(0.66, 0.52, shd) * cAO;

    var col = ((1.0 - F) * (1.0 - met) * alb + (D * G * F) / max(4.0 * ndv * ndl, 0.001)) * directCol
            + alb * skyShadowBounce;

    if (wFilm > 0.02 && !hit.isPuddle) {
        let wg = pow(max(dot(n, H), 0.0), 96.0) * 0.42 * shd * (1.0 - storm * 0.85);
        let gf = 0.02 + 0.42 * pow(1.0 - ndv, 5.0);
        let wetRefl = evalReflectSky(reflect(rd, n));
        col = col + (wetRefl * gf * 0.48 * (0.65 + flash * 0.9) + vec3<f32>(1.0, 0.96, 0.90) * wg) * wFilm * cAO;
    }
    if (sRun > 0.02) {
        col = col + evalFogColor(vec3<f32>(hit.normal.x, 0.35, hit.normal.z)) * (0.62 + flash * 1.2) * sRun * 0.26;
    }
    if (flash > 0.002) {
        let az = u.boltData.x;
        let bD = normalize(vec3<f32>(-sin(az), 0.55, -cos(az)));
        let bH = normalize(bD + V);
        col = col + (alb * max(dot(n, bD), 0.08) + vec3<f32>(pow(max(dot(n, bH), 0.0), mix(14.0, 110.0, 1.0 - rough)) * (1.0 - rough) * 0.85))
                  * vec3<f32>(0.85, 0.88, 1.2) * flash * 1.5 * cAO;
    }
    if (hit.hitPos.y < WATER_Y) {
        col = col + computeCaustics(hit.hitPos, hit.dist) * max(n.y * 0.5 + 0.5, 0.25) * shd;
    }
    if (applyAirFog) {
        col = mix(col, evalFogColor(rd), clamp(1.0 - exp(-hit.dist * hit.dist * mix(0.000036, 0.00012, storm)), 0.0, 0.78));
    }
    return col;
}
`;
