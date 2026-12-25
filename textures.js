// @ts-nocheck
// textures.js - Concurrency-limited PBR texture array loader (4 workers, prefix caching, 10s timeout)

import { withTimeout } from "./world.js";

const logLoad = (msg, type = "info") => {
    if (window.__logLoad) window.__logLoad(msg, type);
};

async function mapWithConcurrency(items, limit, fn) {
    const results = new Array(items.length);
    let nextIdx = 0;
    const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
        while (nextIdx < items.length) {
            const i = nextIdx++;
            results[i] = await fn(items[i], i);
        }
    });
    await Promise.all(workers);
    return results;
}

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

const BLOCK_PREFIXES = [
    new URL("./assets/textures/block/", import.meta.url).href,
    new URL("./assets/textures/blocks/", import.meta.url).href,
    new URL("./", import.meta.url).href
];

const STEVE_PREFIXES = [
    new URL("./assets/textures/entity/steve/", import.meta.url).href,
    new URL("./assets/textures/entities/steve/", import.meta.url).href,
    new URL("./", import.meta.url).href
];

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

const nextFrameYield = () => new Promise((r) => setTimeout(r, 0));

export async function buildTextureArray(device, onStatus) {
    const setStatus = (msg) => {
        if (onStatus) onStatus(msg);
    };

    const layerCount = 33;
    const isMobile = (navigator.maxTouchPoints > 0) || Math.min(window.innerWidth, window.innerHeight) < 820;
    let texSize = isMobile ? 512 : 1024;
    let mipLevels = Math.floor(Math.log2(texSize)) + 1;
    let texArray = null;

    try {
        texArray = device.createTexture({
            label: "OG PBR Array (" + texSize + ")",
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
    logLoad("Allocated " + texSize + "x" + texSize + "x" + layerCount + " PBR texture array", "ok");

    let loggedFirstError = false;
    let cachedBlockPrefix = null;
    let cachedStevePrefix = null;

    async function fetchBitmapFromGroup(names, prefixes, isSteve, label) {
        const cached = isSteve ? cachedStevePrefix : cachedBlockPrefix;
        const orderedPrefixes = cached
            ? [cached, ...prefixes.filter((p) => p !== cached)]
            : prefixes;

        let lastErr = "no response";
        for (const prefix of orderedPrefixes) {
            for (const name of names) {
                const url = prefix + name;
                try {
                    const r = await withTimeout(fetch(url), 10000, null);
                    if (!r) { lastErr = "timeout on " + url; continue; }
                    if (!r.ok) { lastErr = "HTTP " + r.status + " on " + url; continue; }
                    const blob = await withTimeout(r.blob(), 10000, null);
                    if (!blob) { lastErr = "blob timeout on " + url; continue; }
                    const bmp = await withTimeout(createImageBitmap(blob), 10000, null);
                    if (bmp) {
                        if (isSteve) cachedStevePrefix = prefix;
                        else cachedBlockPrefix = prefix;
                        return bmp;
                    }
                    lastErr = "decode failed on " + url;
                } catch (e) {
                    lastErr = (e.message || e) + " on " + url;
                }
            }
        }
        if (!loggedFirstError) {
            loggedFirstError = true;
            logLoad("First texture error (" + label + "): " + lastErr, "err");
        }
        return null;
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
            mipCtx.imageSmoothingQuality = "medium";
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

    function uploadSolidFallback(layer, rgba) {
        const fill = "rgba(" + rgba[0] + "," + rgba[1] + "," + rgba[2] + "," + (rgba[3] / 255) + ")";
        let cur = texSize;
        for (let l = 0; l < mipLevels; l++) {
            mipCanvas.width = cur;
            mipCanvas.height = cur;
            mipCtx.fillStyle = fill;
            mipCtx.fillRect(0, 0, cur, cur);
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

    // 1. Base block textures (4 concurrent workers)
    setStatus("Loading base block textures...");
    const baseDefs = [
        { layer: 0,  names: ["seasoiltop.png"],                              fb: [155, 145, 118, 255], label: "seasoiltop.png" },
        { layer: 1,  names: ["seasoilside.png"],                             fb: [120, 108, 86, 255],  label: "seasoilside.png" },
        { layer: 2,  names: ["1000201365_basecolor.png", "farmlandtop.png"], fb: [102, 72, 48, 255],   label: "1000201365_basecolor.png" },
        { layer: 3,  names: ["farmlandside.png"],                            fb: [118, 86, 58, 255],   label: "farmlandside.png" },
        { layer: 4,  names: ["Podzoltop.png", "podzoltop.png"],              fb: [112, 82, 46, 255],   label: "Podzoltop.png" },
        { layer: 5,  names: ["Podzolside.png", "podzolside.png"],            fb: [104, 76, 50, 255],   label: "Podzolside.png" },
        { layer: 6,  names: ["1000200237_basecolor.png"],                    fb: [74, 134, 46, 255],   label: "1000200237_basecolor.png" },
        { layer: 7,  names: ["1000200237_normal.png"],                       fb: [128, 128, 255, 255], label: "1000200237_normal.png" },
        { layer: 9,  names: ["1000200235_basecolor.png"],                    fb: [96, 118, 64, 255],   label: "1000200235_basecolor.png" },
        { layer: 12, names: ["bottomgrass.png"],                             fb: [110, 82, 56, 255],   label: "bottomgrass.png" }
    ];

    totalFiles += baseDefs.length;
    const baseBitmaps = await mapWithConcurrency(baseDefs, 4, (d) =>
        fetchBitmapFromGroup(d.names, BLOCK_PREFIXES, false, d.label)
    );

    const farmLum = new Uint8Array(pixelCount);
    farmLum.fill(80);
    let baseOk = 0;

    for (let idx = 0; idx < baseDefs.length; idx++) {
        const def = baseDefs[idx];
        const bmp = baseBitmaps[idx];
        if (bmp) {
            baseOk++;
            loadedFiles++;
            workCtx.clearRect(0, 0, texSize, texSize);
            workCtx.drawImage(bmp, 0, 0, texSize, texSize);
            if (def.layer === 2) {
                const fd = workCtx.getImageData(0, 0, texSize, texSize).data;
                for (let i = 0; i < pixelCount; i++) {
                    farmLum[i] = Math.round(fd[i * 4] * 0.3 + fd[i * 4 + 1] * 0.59 + fd[i * 4 + 2] * 0.11);
                }
            }
            uploadMipmapped(def.layer);
            if (def.layer === 7) uploadMipmapped(10);
            bmp.close();
        } else {
            logLoad("Missing texture (fallback): " + def.label, "warn");
            uploadSolidFallback(def.layer, def.fb);
            if (def.layer === 7) uploadSolidFallback(10, def.fb);
        }
    }
    logLoad("Base block textures uploaded (" + baseOk + "/" + baseDefs.length + ")", baseOk > 0 ? "ok" : "warn");
    await nextFrameYield();

    // 2. Grass PBR maps (4 concurrent workers)
    setStatus("Loading Grass PBR maps...");
    totalFiles += 5;
    const grassNames = [
        "1000200237_ao.png",
        "1000200237_roughness.png",
        "1000200237_metallic.png",
        "1000200237_height.png",
        "1000200237_bump.png"
    ];
    const grassBmps = await mapWithConcurrency(grassNames, 4, (n) =>
        fetchBitmapFromGroup([n], BLOCK_PREFIXES, false, n)
    );
    const [gAo, gR, gM, gH, gB] = grassBmps.map(bitmapToGray);
    const grassOk = [gAo, gR, gM, gH, gB].filter(Boolean).length;
    loadedFiles += grassOk;

    const pImg = workCtx.createImageData(texSize, texSize);
    const dst = pImg.data;
    if (grassOk > 0) {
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
    } else {
        uploadSolidFallback(8, [255, 205, 0, 128]);
        uploadSolidFallback(11, [255, 205, 0, 128]);
    }
    logLoad("Grass PBR maps loaded: " + grassOk + "/5", grassOk > 0 ? "ok" : "warn");
    await nextFrameYield();

    // 3. Farmland Normal & Packed PBR (4 concurrent workers)
    setStatus("Loading Farmland PBR maps...");
    totalFiles += 6;
    const farmNames = [
        "1000201365_normal.png",
        "1000201365_ao.png",
        "1000201365_roughness.png",
        "1000201365_metallic.png",
        "1000201365_height.png",
        "1000201365_bump.png"
    ];
    const [fNormBmp, ...farmPbrBmps] = await mapWithConcurrency(farmNames, 4, (n) =>
        fetchBitmapFromGroup([n], BLOCK_PREFIXES, false, n)
    );
    if (fNormBmp) {
        loadedFiles++;
        workCtx.clearRect(0, 0, texSize, texSize);
        workCtx.drawImage(fNormBmp, 0, 0, texSize, texSize);
        uploadMipmapped(31);
        fNormBmp.close();
    } else {
        uploadSolidFallback(31, [128, 128, 255, 255]);
    }

    const [fAo, fR, fM, fH, fB] = farmPbrBmps.map(bitmapToGray);
    const farmPbrOk = [fAo, fR, fM, fH, fB].filter(Boolean).length;
    loadedFiles += farmPbrOk;

    if (farmPbrOk > 0 || baseBitmaps[2]) {
        const rawH = new Float32Array(pixelCount);
        for (let i = 0; i < pixelCount; i++) rawH[i] = fH ? fH[i] : fB ? fB[i] : farmLum[i];
        const smH = smoothHeightField(rawH, texSize, texSize >= 1024 ? 4 : 2);
        const hist = new Uint32Array(256);
        for (let i = 0; i < pixelCount; i++) hist[Math.max(0, Math.min(255, Math.round(smH[i])))]++;

        let aL = 0, pL = 0;
        for (let b = 0; b < 256; b++) { aL += hist[b]; if (aL >= pixelCount * 0.02) { pL = b; break; } }
        let aH = 0, pH = 255;
        for (let b = 0; b < 256; b++) { aH += hist[b]; if (aH >= pixelCount * 0.98) { pH = b; break; } }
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
    } else {
        uploadSolidFallback(32, [200, 215, 0, 128]);
    }
    logLoad("Farmland PBR maps loaded: " + ((fNormBmp ? 1 : 0) + farmPbrOk) + "/6", (fNormBmp || farmPbrOk > 0) ? "ok" : "warn");
    await nextFrameYield();

    // 4. Steve PBR atlas set (4 concurrent workers)
    setStatus("Loading Steve 1000217732 PBR...");
    totalFiles += 7;
    const steveNames = [
        "1000217732_basecolor.png",
        "1000217732_normal.png",
        "1000217732_ao.png",
        "1000217732_roughness.png",
        "1000217732_metallic.png",
        "1000217732_height.png",
        "1000217732_bump.png"
    ];
    const [sBase, sNorm, ...steveGrayBmps] = await mapWithConcurrency(steveNames, 4, (n) =>
        fetchBitmapFromGroup([n], STEVE_PREFIXES, true, n)
    );
    const [sAo, sR, sM, sH, sB] = steveGrayBmps.map(bitmapToGray);
    const sOk = [sBase, sNorm, sAo, sR, sM, sH, sB].filter(Boolean).length;
    loadedFiles += sOk;

    const hasStevePbr = Boolean(sAo || sR || sM || sH || sB);
    if (hasStevePbr) {
        for (let i = 0; i < pixelCount; i++) {
            const o = i * 4;
            dst[o]     = sAo ? sAo[i] : 255;
            dst[o + 1] = sR ? sR[i] : 185;
            dst[o + 2] = sM ? sM[i] : 0;
            dst[o + 3] = sH && sB ? Math.round(sH[i] * 0.65 + sB[i] * 0.35) : sH ? sH[i] : sB ? sB[i] : 128;
        }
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

        if (sNorm) {
            workCtx.clearRect(0, 0, texSize, texSize);
            workCtx.drawImage(sNorm, 0, 0, texSize, texSize);
            uploadMipmapped(slot.n);
        } else {
            uploadSolidFallback(slot.n, [128, 128, 255, 255]);
        }

        if (hasStevePbr) {
            workCtx.putImageData(pImg, 0, 0);
            uploadMipmapped(slot.p);
        } else {
            uploadSolidFallback(slot.p, [255, 185, 0, 128]);
        }
    }

    if (sBase) sBase.close();
    if (sNorm) sNorm.close();
    logLoad("Steve PBR loaded: " + sOk + "/7", sOk > 0 ? "ok" : "warn");

    workCanvas.width = 1;
    workCanvas.height = 1;
    mipCanvas.width = 1;
    mipCanvas.height = 1;

    return { texArray, loadedFiles, totalFiles, texSize };
}
