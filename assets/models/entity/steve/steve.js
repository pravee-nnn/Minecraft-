// @ts-nocheck
// assets/models/entity/steve/steve.js — Steve physics, raytracer & parallel 1000217732_* PBR loader

import { wrapAngle, withTimeout } from "../../../../world.js";

export const STEVE_PBR_PATHS = {
    meshJson: "./assets/models/entity/steve/steve_mesh.json",
    dir: "./assets/textures/entity/steve",
    prefix: "1000217732"
};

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

        alb = srgbToLinear(sampleTexRGBA(sh.uv, aL, sh.dist, 1.5).rgb);
        let nM = sampleTexRGBA(sh.uv, nL, sh.dist, 1.5).rgb;
        let pb = sampleTexRGBA(sh.uv, pL, sh.dist, 1.5);
        ao = mix(0.45, 1.0, pb.r);
        rough = clamp(pb.g, 0.12, 0.96);
        met = pb.b;

        let nStr = mix(0.35, 0.85, 1.0 - smoothstep(1.0, 12.0, sh.dist));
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
               * mix(0.64, 0.94, overcast);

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

async function loadStevePbrSet(dir = STEVE_PBR_PATHS.dir, prefix = STEVE_PBR_PATHS.prefix) {
    if (typeof fetch !== "function" || typeof createImageBitmap !== "function") return null;
    const suffixes = ["basecolor", "normal", "ao", "roughness", "metallic", "height", "bump"];
    const entries = await Promise.all(suffixes.map(async (key) => {
        const candidates = [
            `${dir}/${prefix}_${key}.png`,
            `./${prefix}_${key}.png`,
            `${prefix}_${key}.png`
        ];
        for (const url of candidates) {
            try {
                const res = await withTimeout(fetch(url), 2000, null);
                if (!res || !res.ok) continue;
                const bitmap = await withTimeout(createImageBitmap(await res.blob()), 2000, null);
                if (bitmap) return [key, bitmap];
            } catch {}
        }
        return [key, null];
    }));
    const maps = Object.fromEntries(entries);
    const loadedCount = Object.values(maps).filter(Boolean).length;
    window.__logLoad?.(`Steve entity PBR cache: ${loadedCount}/7 maps`, loadedCount > 0 ? "ok" : "warn");
    return loadedCount > 0 ? maps : null;
}

export function createSteveSystem({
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

    let pbrMaps = null;
    loadStevePbrSet().then((maps) => {
        pbrMaps = maps;
    }).catch(() => {});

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
                    vy = 8.1; onGround = false;
                    if (shW) { spawnRipple(px, pz, 1.25); stormAudio.playWadingStep(false); }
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
                    if (currentTime - lastStrokeSfxTime >= 0.48) { stormAudio.playUnderwaterWander(); lastStrokeSfxTime = currentTime; }
                } else if (shW && onGround) {
                    if (currentTime - lastStepSfxTime >= 0.38) { stormAudio.playWadingStep(false); lastStepSfxTime = currentTime; }
                } else if (dpS && currentTime - lastStrokeSfxTime >= 0.52) {
                    stormAudio.playSwimThrough(false, 0.85); lastStrokeSfxTime = currentTime;
                }
            }
        }

        const headRelYaw = Math.max(-0.88, Math.min(0.88, wrapAngle(headYaw - playerYaw)));
        return { touchingWater, headUnderwater, headRelYaw, camYawDelta };
    }

    function getState() {
        return {
            px, py, pz, playerYaw, walkPhase, walkSpeed, headPitch,
            headRelYaw: Math.max(-0.88, Math.min(0.88, wrapAngle(headYaw - playerYaw))),
            pbrMapsLoaded: Boolean(pbrMaps)
        };
    }

    return { update, getState, applyBoardResult, resetHeadFacingUser, computeCameraState };
}
