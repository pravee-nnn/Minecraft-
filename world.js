// world.js — World constants, procedural voxel terrain generation, heightmap & collision checks

export const WX = 128;
export const WY = 32;
export const WZ = 128;
export const WATER_Y = 7.940;
export const WATER_BLOCK_Y = 8;
export const MAX_RIPPLES = 24;

export function withTimeout(promise, ms, fallbackValue) {
    return Promise.race([
        promise,
        new Promise((resolve) => setTimeout(() => resolve(fallbackValue), ms))
    ]);
}

export function wrapAngle(a) {
    let r = a;
    while (r > Math.PI) r -= Math.PI * 2;
    while (r < -Math.PI) r += Math.PI * 2;
    return r;
}

export function jsHash(x, z) {
    const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
    return n - Math.floor(n);
}

export function jsNoise(x, z) {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = x - ix, fz = z - iz;
    const sx = fx * fx * (3 - 2 * fx);
    const sz = fz * fz * (3 - 2 * fz);
    const a = jsHash(ix, iz), b = jsHash(ix + 1, iz);
    const c = jsHash(ix, iz + 1), d = jsHash(ix + 1, iz + 1);
    return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sz;
}

export function smoothstep(e0, e1, x) {
    const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
}

export const worldBytes = new Uint8Array(WX * WY * WZ);
export const topYBytes = new Uint8Array(WX * WZ);

export function getBlockCPU(x, y, z) {
    if (x < 0 || x >= WX || y < 0 || y >= WY || z < 0 || z >= WZ) return 0;
    return worldBytes[x + z * WX + y * WX * WZ];
}

export function isSolidAt(x, y, z) {
    return getBlockCPU(Math.floor(x), Math.floor(y), Math.floor(z)) !== 0;
}

export function collidesPlayer(x, y, z) {
    const r = 0.28;
    for (const dy of [0.05, 0.9, 1.65]) {
        if (
            isSolidAt(x - r, y + dy, z - r) ||
            isSolidAt(x + r, y + dy, z - r) ||
            isSolidAt(x - r, y + dy, z + r) ||
            isSolidAt(x + r, y + dy, z + r)
        ) {
            return true;
        }
    }
    return false;
}

export function buildVoxelWorld() {
    worldBytes.fill(0);
    topYBytes.fill(0);

    const setBlock = (x, y, z, id) => {
        if (x >= 0 && x < WX && y >= 0 && y < WY && z >= 0 && z < WZ) {
            worldBytes[x + z * WX + y * WX * WZ] = id;
        }
    };

    const heights = new Int32Array(WX * WZ);

    // Terrain heightfield & lake basin
    for (let z = 0; z < WZ; z++) {
        for (let x = 0; x < WX; x++) {
            const fx = x - 64, fz = z - 64;
            const chX = Math.sin(fz * 0.085) * 4 - 2;
            const dCh = Math.abs(fx - chX);
            const bR = Math.hypot((fx - 1) / 18, (fz - 1) / 20);
            const n1 = jsNoise(fx * 0.055 + 10, fz * 0.055 + 10) * 2 - 1;
            const n2 = jsNoise(fx * 0.14 + 31, fz * 0.14 + 17) * 2 - 1;

            let h = WATER_BLOCK_Y - 3.6 + bR * 4.2 + n1 * 1.8 + n2 * 0.6;
            h -= Math.exp(-dCh * dCh * 0.028) * smoothstep(-12, 12, fz) * 3;

            const rSh = smoothstep(5, 16, fx) * smoothstep(-16, 16, fz) * (1 - smoothstep(16, 26, fx));
            h = h * (1 - rSh * 0.7) + (WATER_BLOCK_Y - 1.5 + n2 * 0.4) * (rSh * 0.7);

            const lP = Math.hypot((fx + 14) * 0.11, (fz + 6) * 0.11);
            const mI = Math.hypot((fx - 2) * 0.16, (fz + 15) * 0.16);
            h += Math.exp(-lP * lP) * 3.5 + Math.exp(-mI * mI) * 2.9;
            h += smoothstep(-18, -42, fz) * (jsNoise(fx * 0.06 + 5, fz * 0.06 + 5) * 7.5 + 3.5);
            h += smoothstep(18, 28, fx) * (2 + n1 * 0.9);

            const spF = Math.exp(-((fx - 12) * (fx - 12) + (fz - 6) * (fz - 6)) * 0.04);
            h = h * (1 - spF * 0.85) + (WATER_BLOCK_Y + 0.2) * (spF * 0.85);

            const gh = Math.max(1, Math.min(WY - 10, Math.floor(h)));
            heights[x + z * WX] = gh;

            const mixV = jsNoise(fx * 0.16 + 4.2, fz * 0.16 + 9.8) + jsHash(x * 1.7, z * 2.3) * 0.18;
            let topId = 1;
            if (gh >= WATER_BLOCK_Y - 1) {
                topId = mixV < 0.34 ? 2 : mixV < 0.56 ? 3 : 4;
            }
            for (let y = 0; y <= gh; y++) {
                setBlock(x, y, z, y === gh ? topId : 1);
            }
        }
    }

    // Spawn dock & farmland shoreline terrace
    for (let z = 65; z <= 73; z++) {
        for (let x = 67; x <= 79; x++) {
            for (let y = 6; y < WY; y++) setBlock(x, y, z, 0);
            if (x <= 70 || (x === 73 && z >= 66 && z <= 72)) {
                for (let y = 0; y <= 5; y++) setBlock(x, y, z, 1);
                heights[x + z * WX] = 5;
            } else if (x <= 75) {
                for (let y = 0; y <= 6; y++) setBlock(x, y, z, 1);
                setBlock(x, 7, z, 2);
                heights[x + z * WX] = 7;
            } else {
                for (let y = 0; y <= 7; y++) setBlock(x, y, z, 1);
                setBlock(x, 8, z, 2);
                heights[x + z * WX] = 8;
            }
        }
    }

    // Trees
    for (let cz = 4; cz < WZ - 4; cz += 5) {
        for (let cx = 4; cx < WX - 4; cx += 5) {
            if (jsHash(cx * 1.37, cz * 2.19) < 0.4) continue;
            const tx = cx + Math.floor(jsHash(cx, cz + 7) * 3) - 1;
            const tz = cz + Math.floor(jsHash(cx + 13, cz) * 3) - 1;
            const fx = tx - 64, fz = tz - 64;
            if ((tx >= 65 && tx <= 82 && tz >= 62 && tz <= 76) || (fx > 14 && fz > -16)) continue;

            const gh = heights[tx + tz * WX];
            if (gh < WATER_BLOCK_Y) continue;

            const th = 3 + Math.floor(jsHash(tx * 3.1, tz * 5.7) * 2);
            for (let dy = 1; dy <= th; dy++) setBlock(tx, gh + dy, tz, 5);
            for (let dy = th; dy <= th + 3; dy++) {
                const l = dy - th;
                const rad = l <= 1 ? 2 : 1;
                for (let dz = -rad; dz <= rad; dz++) {
                    for (let dx = -rad; dx <= rad; dx++) {
                        if (l === 3 && Math.abs(dx) + Math.abs(dz) > 1) continue;
                        if (l <= 1 && Math.abs(dx) === 2 && Math.abs(dz) === 2 && jsHash(tx + dx, tz + dz + l) > 0.35) continue;
                        if (dx === 0 && dz === 0 && dy <= th) continue;
                        setBlock(tx + dx, gh + dy, tz + dz, 6);
                    }
                }
            }
        }
    }

    // Column top-Y heightmap for rain occlusion & wetness exposure
    for (let z = 0; z < WZ; z++) {
        for (let x = 0; x < WX; x++) {
            let m = 0;
            for (let y = WY - 1; y >= 0; y--) {
                if (getBlockCPU(x, y, z) !== 0) {
                    m = y;
                    break;
                }
            }
            topYBytes[x + z * WX] = m;
        }
    }

    return {
        worldPacked: new Uint32Array(worldBytes.buffer),
        topYPacked: new Uint32Array(topYBytes.buffer)
    };
}
