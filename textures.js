// textures.js — Loads and mipmaps all PBR block & Steve texture maps into a 33-layer 2D texture array

import { withTimeout } from "./world.js";

function smoothHeightField(src, size, rad) {
    const tmp = new Float32Array(size * size);
    const dst = new Float32Array(size * size);
    const inv = 1 / (rad * 2 + 1);

    for (let y = 0; y < size; y++) {
        const r = y * size;
        let a = 0;
        for (let dx = -rad; dx <= rad; dx++) a += src[r + ((dx + size) % size)];
        for (let x = 0; x < size; x++) {
            tmp[r + x] = a * inv;
            a += src[r + ((x + rad + 1) % size)] - src[r + ((x - rad + size) % size)];
        }
    }

    for (let x = 0; x < size; x++) {
        let a = 0;
        for (let dy = -rad; dy <= rad; dy++) a += tmp[((dy + size) % size) * size + x];
        for (let y = 0; y < size; y++) {
            dst[y * size + x] = a * inv;
            a += tmp[((y + rad + 1) % size) * size + x] - tmp[((y - rad + size) % size) * size + x];
        }
    }

    return dst;
}

async function fetchBitmap(paths) {
    for (const p of paths) {
        try {
            const r = await withTimeout(fetch(p), 2000, null);
            if (!r || !r.ok) continue;
            return await withTimeout(createImageBitmap(await r.blob()), 2000, null);
        } catch {}
    }
    return null;
}

function blockPaths(names) {
    const out = [];
    for (const n of names) {
        out.push(
            `./assets/textures/block/${n}`,
            `assets/textures/block/${n}`,
            `./${n}`,
            n
        );
    }
    return out;
}

function stevePaths(names) {
    const out = [];
    for (const n of names) {
        out.push(
            `./assets/textures/entity/steve/${n}`,
            `assets/textures/entity/steve/${n}`,
            `./${n}`,
            n
        );
    }
    return out;
}

function drawFallbackSteveFace(c, s) {
    const u = s / 8;
    c.fillStyle = "#c78f6b"; c.fillRect(0, 0, s, s);
    c.fillStyle = "#2e1c10"; c.fillRect(0, 0, s, u * 2); c.fillRect(0, u * 2, u, u); c.fillRect(u * 7, u * 2, u, u);
    c.fillStyle = "#f5f5fa"; c.fillRect(u, u * 4, u, u); c.fillRect(u * 6, u * 4, u, u);
    c.fillStyle = "#3d3385"; c.fillRect(u * 2, u * 4, u, u); c.fillRect(u * 5, u * 4, u, u);
    c.fillStyle = "#9c6449"; c.fillRect(u * 3, u * 5, u * 2, u);
    c.fillStyle = "#5c3824"; c.fillRect(u * 2, u * 6, u * 4, u * 2);
}

function drawFallbackSteveSide(c, s) {
    const u = s / 8;
    c.fillStyle = "#c78f6b"; c.fillRect(0, 0, s, s);
    c.fillStyle = "#2e1c10"; c.fillRect(0, 0, s, u * 3); c.fillRect(0, u * 3, u * 6, u * 2);
}

function drawFallbackSteveTop(c, s) {
    c.fillStyle = "#2e1c10"; c.fillRect(0, 0, s, s);
}

function drawFallbackSteveBody(c, s) {
    c.fillStyle = "#0a8f9e"; c.fillRect(0, 0, s, s);
    c.fillStyle = "#c78f6b"; c.fillRect(s * 0.35, 0, s * 0.3, s * 0.14);
}

function drawFallbackSteveBodyBack(c, s) {
    c.fillStyle = "#0a8f9e"; c.fillRect(0, 0, s, s);
}

export async function buildTextureArray(device, onStatus) {
    const setStatus = (msg) => {
        if (onStatus) onStatus(msg);
    };

    const layerCount = 33;
    let texSize = 1024;
    let mipLevels = Math.floor(Math.log2(texSize)) + 1;
    let texArray = null;

    try {
        texArray = device.createTexture({
            label: "OG PBR Array (1024)",
            size: [texSize, texSize, layerCount],
            mipLevelCount: mipLevels,
            format: "rgba8unorm",
            usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT
        });
    } catch {
        texSize = 512;
        mipLevels = Math.floor(Math.log2(texSize)) + 1;
        texArray = device.createTexture({
            label: "OG PBR Array (512)",
            size: [texSize, texSize, layerCount],
            mipLevelCount: mipLevels,
            format: "rgba8unorm",
            usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT
        });
    }

    const workCanvas = document.createElement("canvas");
    workCanvas.width = texSize;
    workCanvas.height = texSize;
    const workCtx = workCanvas.getContext("2d", { willReadFrequently: true });
    const mipCanvas = document.createElement("canvas");
    const mipCtx = mipCanvas.getContext("2d");
    const pixelCount = texSize * texSize;

    function uploadMipmapped(layer) {
        let cur = texSize;
        for (let l = 0; l < mipLevels; l++) {
            mipCanvas.width = cur;
            mipCanvas.height = cur;
            mipCtx.imageSmoothingEnabled = true;
            mipCtx.imageSmoothingQuality = "high";
            mipCtx.clearRect(0, 0, cur, cur);
            mipCtx.drawImage(workCanvas, 0, 0, cur, cur);
            device.queue.copyExternalImageToTexture(
                { source: mipCanvas },
                { texture: texArray, mipLevel: l, origin: [0, 0, layer] },
                [cur, cur]
            );
            cur = Math.max(1, cur >> 1);
        }
    }

    async function fetchGray(paths) {
        const b = await fetchBitmap(paths);
        if (!b) return null;
        try {
            workCtx.clearRect(0, 0, texSize, texSize);
            workCtx.drawImage(b, 0, 0, texSize, texSize);
            const d = workCtx.getImageData(0, 0, texSize, texSize).data;
            const c = new Uint8Array(pixelCount);
            for (let i = 0; i < pixelCount; i++) c[i] = d[i * 4];
            return c;
        } catch {
            return null;
        } finally {
            b.close();
        }
    }

    let loadedFiles = 0;
    let totalFiles = 0;

    async function loadLayer(layer, paths, fb, label) {
        totalFiles++;
        setStatus(`Loading ${label}...`);
        const b = await fetchBitmap(paths);
        workCtx.clearRect(0, 0, texSize, texSize);
        if (b) {
            loadedFiles++;
            workCtx.drawImage(b, 0, 0, texSize, texSize);
            b.close();
        } else {
            workCtx.fillStyle = `rgba(${fb[0]},${fb[1]},${fb[2]},${fb[3] / 255})`;
            workCtx.fillRect(0, 0, texSize, texSize);
        }
        uploadMipmapped(layer);
        return Boolean(b);
    }

    await loadLayer(0, blockPaths(["seasoiltop.png"]), [155, 145, 118, 255], "seasoiltop.png");
    await loadLayer(1, blockPaths(["seasoilside.png"]), [120, 108, 86, 255], "seasoilside.png");

    // Farmland Basecolor (1000201365_basecolor.png -> fallback farmlandtop.png)
    totalFiles++;
    setStatus("Loading 1000201365_basecolor.png...");
    const fab =
        await fetchBitmap(blockPaths(["1000201365_basecolor.png"])) ||
        await fetchBitmap(blockPaths(["farmlandtop.png"]));

    workCtx.clearRect(0, 0, texSize, texSize);
    if (fab) {
        loadedFiles++;
        workCtx.drawImage(fab, 0, 0, texSize, texSize);
        fab.close();
    } else {
        workCtx.fillStyle = "rgb(102,72,48)";
        workCtx.fillRect(0, 0, texSize, texSize);
    }

    const farmLum = new Uint8Array(pixelCount);
    const farmData = workCtx.getImageData(0, 0, texSize, texSize).data;
    for (let i = 0; i < pixelCount; i++) {
        farmLum[i] = Math.round(farmData[i * 4] * 0.3 + farmData[i * 4 + 1] * 0.59 + farmData[i * 4 + 2] * 0.11);
    }
    uploadMipmapped(2);

    await loadLayer(3, blockPaths(["farmlandside.png"]), [118, 86, 58, 255], "farmlandside.png");
    await loadLayer(4, blockPaths(["Podzoltop.png", "podzoltop.png"]), [112, 82, 46, 255], "Podzoltop.png");
    await loadLayer(5, blockPaths(["Podzolside.png", "podzolside.png"]), [104, 76, 50, 255], "Podzolside.png");

    // Grass Top PBR (1000200237_*)
    await loadLayer(6, blockPaths(["1000200237_basecolor.png"]), [74, 134, 46, 255], "grass basecolor");
    await loadLayer(7, blockPaths(["1000200237_normal.png"]), [128, 128, 255, 255], "grass normal");

    totalFiles += 5;
    let gAo = await fetchGray(blockPaths(["1000200237_ao.png"]));
    let gR  = await fetchGray(blockPaths(["1000200237_roughness.png"]));
    let gM  = await fetchGray(blockPaths(["1000200237_metallic.png"]));
    let gH  = await fetchGray(blockPaths(["1000200237_height.png"]));
    let gB  = await fetchGray(blockPaths(["1000200237_bump.png"]));
    if (gAo) loadedFiles++;
    if (gR) loadedFiles++;
    if (gM) loadedFiles++;
    if (gH) loadedFiles++;
    if (gB) loadedFiles++;

    const pImg = workCtx.createImageData(texSize, texSize);
    const dst = pImg.data;
    for (let i = 0; i < pixelCount; i++) {
        const o = i * 4;
        dst[o]     = gAo ? gAo[i] : 255;
        dst[o + 1] = gR ? gR[i] : 205;
        dst[o + 2] = gM ? gM[i] : 0;
        dst[o + 3] = gH && gB ? Math.round(gH[i] * 0.65 + gB[i] * 0.35) : gH ? gH[i] : gB ? gB[i] : 128;
    }
    workCtx.putImageData(pImg, 0, 0);
    uploadMipmapped(8);
    gAo = gR = gM = gH = gB = null;

    // Grass Side (1000200235_basecolor.png) + shared normal/ORM layers
    await loadLayer(9,  blockPaths(["1000200235_basecolor.png"]), [96, 118, 64, 255], "grass side");
    await loadLayer(10, blockPaths(["1000200237_normal.png"]), [128, 128, 255, 255], "grass side normal");
    workCtx.putImageData(pImg, 0, 0);
    uploadMipmapped(11);
    await loadLayer(12, blockPaths(["bottomgrass.png"]), [110, 82, 56, 255], "bottomgrass.png");

    // Farmland Normal & Packed PBR (1000201365_*)
    await loadLayer(31, blockPaths(["1000201365_normal.png"]), [128, 128, 255, 255], "1000201365_normal.png");

    totalFiles += 5;
    let fAo = await fetchGray(blockPaths(["1000201365_ao.png"]));
    let fR  = await fetchGray(blockPaths(["1000201365_roughness.png"]));
    let fM  = await fetchGray(blockPaths(["1000201365_metallic.png"]));
    let fH  = await fetchGray(blockPaths(["1000201365_height.png"]));
    let fB  = await fetchGray(blockPaths(["1000201365_bump.png"]));
    if (fAo) loadedFiles++;
    if (fR) loadedFiles++;
    if (fM) loadedFiles++;
    if (fH) loadedFiles++;
    if (fB) loadedFiles++;

    const rawH = new Float32Array(pixelCount);
    for (let i = 0; i < pixelCount; i++) rawH[i] = fH ? fH[i] : fB ? fB[i] : farmLum[i];
    const smH = smoothHeightField(rawH, texSize, texSize >= 1024 ? 4 : 2);
    const hist = new Uint32Array(256);
    for (let i = 0; i < pixelCount; i++) hist[Math.max(0, Math.min(255, Math.round(smH[i])))]++;

    let aL = 0, pL = 0;
    for (let b = 0; b < 256; b++) {
        aL += hist[b];
        if (aL >= pixelCount * 0.02) { pL = b; break; }
    }
    let aH = 0, pH = 255;
    for (let b = 0; b < 256; b++) {
        aH += hist[b];
        if (aH >= pixelCount * 0.98) { pH = b; break; }
    }
    const sp = Math.max(12, pH - pL);

    for (let i = 0; i < pixelCount; i++) {
        const o = i * 4;
        const nH = Math.max(0, Math.min(255, Math.round(((smH[i] - pL) / sp) * 255)));
        let ao = fAo ? fAo[i] : Math.round(145 + nH * 0.43);
        if (fB) ao = Math.round(ao * (0.82 + (fB[i] / 255) * 0.18));
        dst[o]     = Math.max(0, Math.min(255, ao));
        dst[o + 1] = fR ? fR[i] : 215;
        dst[o + 2] = fM ? fM[i] : 0;
        dst[o + 3] = nH;
    }
    workCtx.putImageData(pImg, 0, 0);
    uploadMipmapped(32);
    fAo = fR = fM = fH = fB = null;

    // Steve PBR atlas set (assets/textures/entity/steve/1000217732_*)
    totalFiles += 7;
    setStatus("Loading Steve 1000217732 PBR...");
    const sBase = await fetchBitmap(stevePaths(["1000217732_basecolor.png"]));
    const sNorm = await fetchBitmap(stevePaths(["1000217732_normal.png"]));
    const sAo   = await fetchGray(stevePaths(["1000217732_ao.png"]));
    const sR    = await fetchGray(stevePaths(["1000217732_roughness.png"]));
    const sM    = await fetchGray(stevePaths(["1000217732_metallic.png"]));
    const sH    = await fetchGray(stevePaths(["1000217732_height.png"]));
    const sB    = await fetchGray(stevePaths(["1000217732_bump.png"]));
    if (sBase) loadedFiles++;
    if (sNorm) loadedFiles++;
    if (sAo) loadedFiles++;
    if (sR) loadedFiles++;
    if (sM) loadedFiles++;
    if (sH) loadedFiles++;
    if (sB) loadedFiles++;

    for (let i = 0; i < pixelCount; i++) {
        const o = i * 4;
        dst[o]     = sAo ? sAo[i] : 255;
        dst[o + 1] = sR ? sR[i] : 185;
        dst[o + 2] = sM ? sM[i] : 0;
        dst[o + 3] = sH && sB ? Math.round(sH[i] * 0.65 + sB[i] * 0.35) : sH ? sH[i] : sB ? sB[i] : 128;
    }

    const steveSlots = [
        { a: 13, n: 14, p: 15, fb: drawFallbackSteveFace },
        { a: 16, n: 17, p: 18, fb: drawFallbackSteveSide },
        { a: 19, n: 20, p: 21, fb: drawFallbackSteveTop },
        { a: 22, n: 23, p: 24, fb: drawFallbackSteveBody },
        { a: 25, n: 26, p: 27, fb: drawFallbackSteveBodyBack },
        { a: 28, n: 29, p: 30, fb: drawFallbackSteveBodyBack }
    ];

    for (const slot of steveSlots) {
        workCtx.clearRect(0, 0, texSize, texSize);
        if (sBase) workCtx.drawImage(sBase, 0, 0, texSize, texSize);
        else slot.fb(workCtx, texSize);
        uploadMipmapped(slot.a);

        workCtx.clearRect(0, 0, texSize, texSize);
        if (sNorm) workCtx.drawImage(sNorm, 0, 0, texSize, texSize);
        else {
            workCtx.fillStyle = "rgb(128,128,255)";
            workCtx.fillRect(0, 0, texSize, texSize);
        }
        uploadMipmapped(slot.n);

        workCtx.putImageData(pImg, 0, 0);
        uploadMipmapped(slot.p);
    }

    if (sBase) sBase.close();
    if (sNorm) sNorm.close();

    workCanvas.width = 1;
    workCanvas.height = 1;
    mipCanvas.width = 1;
    mipCanvas.height = 1;

    return { texArray, loadedFiles, totalFiles, texSize };
}
