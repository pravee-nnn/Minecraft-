// textures.js — Parallel PBR block & Steve texture loader with live diagnostic logging and mipmapped 33-layer 2D texture array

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

async function fetchBitmap(paths, label = "") {
    for (const p of paths) {
        try {
            const r = await withTimeout(fetch(p), 1600, null);
            if (!r || !r.ok) continue;
            const bmp = await withTimeout(createImageBitmap(await r.blob()), 1600, null);
            if (bmp) return { bmp, url: p };
        } catch {}
    }
    if (label) {
        window.__logLoad?.(`Missing texture (using fallback): ${label}`, "warn");
    }
    return { bmp: null, url: null };
}

function blockPaths(names) {
    const out = [];
    for (const n of names) {
        out.push(`./assets/textures/block/${n}`, `./${n}`);
    }
    return out;
}

function stevePaths(names) {
    const out = [];
    for (const n of names) {
        out.push(`./assets/textures/entity/steve/${n}`, `./${n}`);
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

    window.__logLoad?.(`Allocated ${texSize}x${texSize}x${layerCount} PBR texture array`, "ok");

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

    function bitmapToGray(bmp) {
        if (!bmp) return null;
        try {
            workCtx.clearRect(0, 0, texSize, texSize);
            workCtx.drawImage(bmp, 0, 0, texSize, texSize);
            const d = workCtx.getImageData(0, 0, texSize, texSize).data;
            const c = new Uint8Array(pixelCount);
            for (let i = 0; i < pixelCount; i++) c[i] = d[i * 4];
            return c;
        } catch {
            return null;
        } finally {
            bmp.close();
        }
    }

    let loadedFiles = 0;
    let totalFiles = 0;

    function commitBitmapLayer(layer, bmp, fb) {
        workCtx.clearRect(0, 0, texSize, texSize);
        if (bmp) {
            loadedFiles++;
            workCtx.drawImage(bmp, 0, 0, texSize, texSize);
            bmp.close();
        } else {
            workCtx.fillStyle = `rgba(${fb[0]},${fb[1]},${fb[2]},${fb[3] / 255})`;
            workCtx.fillRect(0, 0, texSize, texSize);
        }
        uploadMipmapped(layer);
    }

    // 1. Fetch base block textures in parallel
    setStatus("Loading base block textures...");
    totalFiles += 10;
    const [
        seaTopR, seaSideR, farmBaseR, farmSideR,
        podzTopR, podzSideR, grassBaseR, grassNormR,
        grassSideR, bottomGrassR
    ] = await Promise.all([
        fetchBitmap(blockPaths(["seasoiltop.png"]), "seasoiltop.png"),
        fetchBitmap(blockPaths(["seasoilside.png"]), "seasoilside.png"),
        fetchBitmap(blockPaths(["1000201365_basecolor.png", "farmlandtop.png"]), "1000201365_basecolor.png"),
        fetchBitmap(blockPaths(["farmlandside.png"]), "farmlandside.png"),
        fetchBitmap(blockPaths(["Podzoltop.png", "podzoltop.png"]), "Podzoltop.png"),
        fetchBitmap(blockPaths(["Podzolside.png", "podzolside.png"]), "Podzolside.png"),
        fetchBitmap(blockPaths(["1000200237_basecolor.png"]), "1000200237_basecolor.png"),
        fetchBitmap(blockPaths(["1000200237_normal.png"]), "1000200237_normal.png"),
        fetchBitmap(blockPaths(["1000200235_basecolor.png"]), "1000200235_basecolor.png"),
        fetchBitmap(blockPaths(["bottomgrass.png"]), "bottomgrass.png")
    ]);

    commitBitmapLayer(0, seaTopR.bmp, [155, 145, 118, 255]);
    commitBitmapLayer(1, seaSideR.bmp, [120, 108, 86, 255]);

    // Farmland basecolor + luminance fallback
    workCtx.clearRect(0, 0, texSize, texSize);
    if (farmBaseR.bmp) {
        loadedFiles++;
        workCtx.drawImage(farmBaseR.bmp, 0, 0, texSize, texSize);
        farmBaseR.bmp.close();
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

    commitBitmapLayer(3, farmSideR.bmp, [118, 86, 58, 255]);
    commitBitmapLayer(4, podzTopR.bmp, [112, 82, 46, 255]);
    commitBitmapLayer(5, podzSideR.bmp, [104, 76, 50, 255]);
    commitBitmapLayer(6, grassBaseR.bmp, [74, 134, 46, 255]);

    // Upload grass normal to both layer 7 (top) and layer 10 (side)
    workCtx.clearRect(0, 0, texSize, texSize);
    if (grassNormR.bmp) {
        loadedFiles++;
        workCtx.drawImage(grassNormR.bmp, 0, 0, texSize, texSize);
        grassNormR.bmp.close();
    } else {
        workCtx.fillStyle = "rgb(128,128,255)";
        workCtx.fillRect(0, 0, texSize, texSize);
    }
    uploadMipmapped(7);
    uploadMipmapped(10);

    commitBitmapLayer(9, grassSideR.bmp, [96, 118, 64, 255]);
    commitBitmapLayer(12, bottomGrassR.bmp, [110, 82, 56, 255]);
    window.__logLoad?.(`Base block textures uploaded (${loadedFiles}/${totalFiles})`, "ok");

    // 2. Fetch Grass PBR maps (1000200237_*) in parallel
    setStatus("Loading Grass PBR maps...");
    totalFiles += 5;
    const [gAoR, gRR, gMR, gHR, gBR] = await Promise.all([
        fetchBitmap(blockPaths(["1000200237_ao.png"]), "1000200237_ao.png"),
        fetchBitmap(blockPaths(["1000200237_roughness.png"]), "1000200237_roughness.png"),
        fetchBitmap(blockPaths(["1000200237_metallic.png"]), "1000200237_metallic.png"),
        fetchBitmap(blockPaths(["1000200237_height.png"]), "1000200237_height.png"),
        fetchBitmap(blockPaths(["1000200237_bump.png"]), "1000200237_bump.png")
    ]);

    let gAo = bitmapToGray(gAoR.bmp);
    let gR  = bitmapToGray(gRR.bmp);
    let gM  = bitmapToGray(gMR.bmp);
    let gH  = bitmapToGray(gHR.bmp);
    let gB  = bitmapToGray(gBR.bmp);
    const gOk = [gAo, gR, gM, gH, gB].filter(Boolean).length;
    loadedFiles += gOk;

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
    uploadMipmapped(11);
    gAo = gR = gM = gH = gB = null;
    window.__logLoad?.(`Grass PBR maps loaded: ${gOk}/5`, gOk === 5 ? "ok" : "warn");

    // 3. Fetch Farmland PBR maps (1000201365_*) in parallel
    setStatus("Loading Farmland PBR maps...");
    totalFiles += 6;
    const [fNormR, fAoR, fRR, fMR, fHR, fBR] = await Promise.all([
        fetchBitmap(blockPaths(["1000201365_normal.png"]), "1000201365_normal.png"),
        fetchBitmap(blockPaths(["1000201365_ao.png"]), "1000201365_ao.png"),
        fetchBitmap(blockPaths(["1000201365_roughness.png"]), "1000201365_roughness.png"),
        fetchBitmap(blockPaths(["1000201365_metallic.png"]), "1000201365_metallic.png"),
        fetchBitmap(blockPaths(["1000201365_height.png"]), "1000201365_height.png"),
        fetchBitmap(blockPaths(["1000201365_bump.png"]), "1000201365_bump.png")
    ]);

    commitBitmapLayer(31, fNormR.bmp, [128, 128, 255, 255]);
    let fAo = bitmapToGray(fAoR.bmp);
    let fR  = bitmapToGray(fRR.bmp);
    let fM  = bitmapToGray(fMR.bmp);
    let fH  = bitmapToGray(fHR.bmp);
    let fB  = bitmapToGray(fBR.bmp);
    const fOk = [fAo, fR, fM, fH, fB].filter(Boolean).length;
    loadedFiles += fOk;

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
    window.__logLoad?.(`Farmland PBR maps loaded: ${(fNormR.url ? 1 : 0) + fOk}/6`, ((fNormR.url ? 1 : 0) + fOk) === 6 ? "ok" : "warn");

    // 4. Fetch Steve PBR maps (1000217732_*) in parallel
    setStatus("Loading Steve 1000217732 PBR...");
    totalFiles += 7;
    const [sBaseR, sNormR, sAoR, sRR, sMR, sHR, sBR] = await Promise.all([
        fetchBitmap(stevePaths(["1000217732_basecolor.png"]), "1000217732_basecolor.png"),
        fetchBitmap(stevePaths(["1000217732_normal.png"]), "1000217732_normal.png"),
        fetchBitmap(stevePaths(["1000217732_ao.png"]), "1000217732_ao.png"),
        fetchBitmap(stevePaths(["1000217732_roughness.png"]), "1000217732_roughness.png"),
        fetchBitmap(stevePaths(["1000217732_metallic.png"]), "1000217732_metallic.png"),
        fetchBitmap(stevePaths(["1000217732_height.png"]), "1000217732_height.png"),
        fetchBitmap(stevePaths(["1000217732_bump.png"]), "1000217732_bump.png")
    ]);

    const sBase = sBaseR.bmp;
    const sNorm = sNormR.bmp;
    let sAo = bitmapToGray(sAoR.bmp);
    let sR  = bitmapToGray(sRR.bmp);
    let sM  = bitmapToGray(sMR.bmp);
    let sH  = bitmapToGray(sHR.bmp);
    let sB  = bitmapToGray(sBR.bmp);

    const sOk = [sBase, sNorm, sAo, sR, sM, sH, sB].filter(Boolean).length;
    loadedFiles += sOk;
    window.__logLoad?.(`Steve PBR maps loaded: ${sOk}/7`, sOk === 7 ? "ok" : "warn");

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
    sAo = sR = sM = sH = sB = null;

    workCanvas.width = 1;
    workCanvas.height = 1;
    mipCanvas.width = 1;
    mipCanvas.height = 1;

    window.__logLoad?.(`All texture layers ready: ${loadedFiles}/${totalFiles}`, "ok");
    return { texArray, loadedFiles, totalFiles, texSize };
}
