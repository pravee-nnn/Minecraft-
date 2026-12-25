// @ts-nocheck
// textures.js — Abort-safe PBR block texture loader (1000200237_Png_* & 1000201365_*) + steve.png skin slicer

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

const logLoad = (msg, type = "info") => window.__logLoad?.(msg, type);
const yieldFrame = () => new Promise((r) => setTimeout(r, 0));

async function decodeBlobToSource(blob) {
    if (typeof createImageBitmap === "function") {
        try {
            return await createImageBitmap(blob);
        } catch {}
    }
    return await new Promise((resolve, reject) => {
        const url = URL.createObjectURL(blob);
        const img = new Image();
        img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
        img.onerror = (e) => { URL.revokeObjectURL(url); reject(e); };
        img.src = url;
    });
}

function closeSource(src) {
    if (src && typeof src.close === "function") src.close();
}

async function fetchOneImage(url, timeoutMs = 4500) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
        const res = await fetch(url, { signal: ctrl.signal, cache: "no-store" });
        if (!res.ok) return { ok: false, img: null, reason: `HTTP ${res.status}`, url };
        const blob = await res.blob();
        const img = await decodeBlobToSource(blob);
        return { ok: true, img, reason: "OK", url };
    } catch (err) {
        const reason = err && err.name === "AbortError" ? `timeout (${timeoutMs}ms)` : (err?.message || String(err));
        return { ok: false, img: null, reason, url };
    } finally {
        clearTimeout(timer);
    }
}

async function fetchImageCandidates(urls, timeoutMs = 4500) {
    let lastFail = null;
    for (const url of urls) {
        const r = await fetchOneImage(url, timeoutMs);
        if (r.ok && r.img) return r;
        lastFail = r;
    }
    return lastFail || { ok: false, img: null, reason: "no paths", url: urls[0] || "" };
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
    const setStatus = (msg) => { if (onStatus) onStatus(msg); };

    const layerCount = 33;
    const isMobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
    let texSize = isMobile ? 512 : 1024;
    let mipLevels = Math.floor(Math.log2(texSize)) + 1;
    let texArray = null;

    try {
        texArray = device.createTexture({
            label: `OG PBR Array (${texSize})`,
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

    logLoad(`Allocated ${texSize}x${texSize}x${layerCount} texture array`, "ok");

    const workCanvas = document.createElement("canvas");
    workCanvas.width = texSize;
    workCanvas.height = texSize;
    const workCtx = workCanvas.getContext("2d", { willReadFrequently: true });
    const mipCanvas = document.createElement("canvas");
    const mipCtx = mipCanvas.getContext("2d");
    const pixelCount = texSize * texSize;

    function uploadMipmapped(layer, smooth = true) {
        let cur = texSize;
        for (let l = 0; l < mipLevels; l++) {
            mipCanvas.width = cur;
            mipCanvas.height = cur;
            mipCtx.imageSmoothingEnabled = smooth;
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

    setStatus("Probing block texture folder...");
    let blockDir = "./assets/textures/block/";
    let probeRes = await fetchOneImage("./assets/textures/block/seasoiltop.png", 4500);
    if (!probeRes.ok) {
        const rootProbe = await fetchOneImage("./seasoiltop.png", 3500);
        if (rootProbe.ok) {
            blockDir = "./";
            probeRes = rootProbe;
        }
    }
    logLoad(
        probeRes.ok
            ? `Block dir: ${blockDir} (seasoiltop.png OK)`
            : `seasoiltop.png missing (${probeRes.reason} on ${probeRes.url}) — using ${blockDir}`,
        probeRes.ok ? "ok" : "warn"
    );

    const bUrls = (names) => names.map((n) => `${blockDir}${n}`);

    let loadedFiles = 0;
    let totalFiles = 0;

    async function fetchGray(names) {
        totalFiles++;
        const r = await fetchImageCandidates(bUrls(names), 4500);
        if (!r.ok || !r.img) {
            logLoad(`Skip ${names[0]} (${r.reason})`, "warn");
            return null;
        }
        loadedFiles++;
        try {
            workCtx.clearRect(0, 0, texSize, texSize);
            workCtx.drawImage(r.img, 0, 0, texSize, texSize);
            const d = workCtx.getImageData(0, 0, texSize, texSize).data;
            const c = new Uint8Array(pixelCount);
            for (let i = 0; i < pixelCount; i++) c[i] = d[i * 4];
            return c;
        } catch {
            return null;
        } finally {
            closeSource(r.img);
        }
    }

    async function loadLayer(layer, names, fb, label, preloaded = null) {
        totalFiles++;
        setStatus(`Loading ${label}...`);
        const r = preloaded || await fetchImageCandidates(bUrls(names), 4500);
        workCtx.clearRect(0, 0, texSize, texSize);
        if (r.ok && r.img) {
            loadedFiles++;
            workCtx.drawImage(r.img, 0, 0, texSize, texSize);
            closeSource(r.img);
            logLoad(`Loaded ${label}`, "ok");
        } else {
            workCtx.fillStyle = `rgba(${fb[0]},${fb[1]},${fb[2]},${fb[3] / 255})`;
            workCtx.fillRect(0, 0, texSize, texSize);
            logLoad(`Fallback ${label} (${r.reason})`, "warn");
        }
        uploadMipmapped(layer, true);
        await yieldFrame();
        return Boolean(r.ok);
    }

    // 0, 1: Sea soil
    await loadLayer(0, ["seasoiltop.png"], [155, 145, 118, 255], "seasoiltop.png", probeRes);
    await loadLayer(1, ["seasoilside.png"], [120, 108, 86, 255], "seasoilside.png");

    // 2: Farmland basecolor
    totalFiles++;
    setStatus("Loading farmland basecolor...");
    const fabRes = await fetchImageCandidates(bUrls(["1000201365_basecolor.png", "farmlandtop.png"]), 4500);
    workCtx.clearRect(0, 0, texSize, texSize);
    if (fabRes.ok && fabRes.img) {
        loadedFiles++;
        workCtx.drawImage(fabRes.img, 0, 0, texSize, texSize);
        closeSource(fabRes.img);
        logLoad(`Loaded ${fabRes.url.split("/").pop()}`, "ok");
    } else {
        workCtx.fillStyle = "rgb(102,72,48)";
        workCtx.fillRect(0, 0, texSize, texSize);
        logLoad(`Fallback farmland basecolor (${fabRes.reason})`, "warn");
    }
    const farmLum = new Uint8Array(pixelCount);
    const farmData = workCtx.getImageData(0, 0, texSize, texSize).data;
    for (let i = 0; i < pixelCount; i++) {
        farmLum[i] = Math.round(farmData[i * 4] * 0.3 + farmData[i * 4 + 1] * 0.59 + farmData[i * 4 + 2] * 0.11);
    }
    uploadMipmapped(2, true);
    await yieldFrame();

    // 3, 4, 5: Farmland side & Podzol
    await loadLayer(3, ["farmlandside.png"], [118, 86, 58, 255], "farmlandside.png");
    await loadLayer(4, ["Podzoltop.png", "podzoltop.png"], [112, 82, 46, 255], "Podzoltop.png");
    await loadLayer(5, ["Podzolside.png", "podzolside.png"], [104, 76, 50, 255], "Podzolside.png");

    // 6, 7, 10: Grass top albedo + normal (1000200237_Png_*)
    await loadLayer(
        6,
        ["1000200237_Png_albedo.png", "1000200237_basecolor.png"],
        [74, 134, 46, 255],
        "grass albedo"
    );

    totalFiles++;
    setStatus("Loading grass normal...");
    const gNormRes = await fetchImageCandidates(
        bUrls(["1000200237_Png_normal.png", "1000200237_normal.png"]),
        4500
    );
    workCtx.clearRect(0, 0, texSize, texSize);
    if (gNormRes.ok && gNormRes.img) {
        loadedFiles++;
        workCtx.drawImage(gNormRes.img, 0, 0, texSize, texSize);
        closeSource(gNormRes.img);
        logLoad(`Loaded ${gNormRes.url.split("/").pop()}`, "ok");
    } else {
        workCtx.fillStyle = "rgb(128,128,255)";
        workCtx.fillRect(0, 0, texSize, texSize);
        logLoad(`Fallback grass normal (${gNormRes.reason})`, "warn");
    }
    uploadMipmapped(7, true);
    uploadMipmapped(10, true);
    await yieldFrame();

    // 8, 11: Grass packed PBR (ORM + individual maps)
    setStatus("Loading grass PBR maps...");
    totalFiles++;
    const gOrmRes = await fetchImageCandidates(bUrls(["1000200237_Png_ORM.png"]), 4500);
    let ormRgba = null;
    if (gOrmRes.ok && gOrmRes.img) {
        loadedFiles++;
        workCtx.clearRect(0, 0, texSize, texSize);
        workCtx.drawImage(gOrmRes.img, 0, 0, texSize, texSize);
        ormRgba = workCtx.getImageData(0, 0, texSize, texSize).data;
        closeSource(gOrmRes.img);
        logLoad("Loaded 1000200237_Png_ORM.png", "ok");
    } else {
        logLoad(`Skip 1000200237_Png_ORM.png (${gOrmRes.reason})`, "warn");
    }

    let gAo = await fetchGray(["1000200237_ao.png"]);
    let gR  = await fetchGray(["1000200237_Png_roughness.png", "1000200237_roughness.png"]);
    let gM  = await fetchGray(["1000200237_Png_metallic.png", "1000200237_metallic.png"]);
    let gH  = await fetchGray(["1000200237_Png_height.png", "1000200237_height.png"]);
    let gB  = await fetchGray(["1000200237_bump.png"]);

    const pImg = workCtx.createImageData(texSize, texSize);
    const dst = pImg.data;
    for (let i = 0; i < pixelCount; i++) {
        const o = i * 4;
        const ormAo = ormRgba ? ormRgba[o] : 255;
        const ormR  = ormRgba ? ormRgba[o + 1] : 205;
        const ormM  = ormRgba ? ormRgba[o + 2] : 0;
        dst[o]     = gAo ? gAo[i] : ormAo;
        dst[o + 1] = gR ? gR[i] : ormR;
        dst[o + 2] = gM ? gM[i] : ormM;
        dst[o + 3] = gH && gB ? Math.round(gH[i] * 0.65 + gB[i] * 0.35) : gH ? gH[i] : gB ? gB[i] : 128;
    }
    workCtx.putImageData(pImg, 0, 0);
    uploadMipmapped(8, true);
    uploadMipmapped(11, true);
    gAo = gR = gM = gH = gB = ormRgba = null;
    await yieldFrame();

    // 9, 12: Grass side & bottom
    await loadLayer(9, ["1000200235_basecolor.png"], [96, 118, 64, 255], "grass side");
    await loadLayer(12, ["bottomgrass.png"], [110, 82, 56, 255], "bottomgrass.png");

    // 31, 32: Farmland Normal & Packed PBR
    await loadLayer(31, ["1000201365_normal.png"], [128, 128, 255, 255], "farmland normal");

    setStatus("Loading farmland PBR maps...");
    let fAo = await fetchGray(["1000201365_ao.png"]);
    let fR  = await fetchGray(["1000201365_roughness.png"]);
    let fM  = await fetchGray(["1000201365_metallic.png"]);
    let fH  = await fetchGray(["1000201365_height.png"]);
    let fB  = await fetchGray(["1000201365_bump.png"]);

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
    uploadMipmapped(32, true);
    fAo = fR = fM = fH = fB = null;
    await yieldFrame();

    // 13..30: Steve skin ONLY (steve.png, no PBR maps)
    totalFiles++;
    setStatus("Loading steve.png...");
    const steveRes = await fetchImageCandidates([
        "./assets/textures/entity/steve/steve.png",
        "./steve.png"
    ], 4500);
    const sImg = steveRes.ok ? steveRes.img : null;
    if (sImg) {
        loadedFiles++;
        logLoad(`Loaded ${steveRes.url} (${sImg.width}x${sImg.height})`, "ok");
    } else {
        logLoad(`Fallback steve.png (${steveRes.reason})`, "warn");
    }

    const sw = sImg ? sImg.width : 64;
    const sh = sImg ? sImg.height : 64;
    const ux = sw / 64;
    const uy = sh / (sh * 2 === sw ? 32 : 64);

    const steveSlots = [
        { a: 13, n: 14, p: 15, rect: [8, 8, 8, 8],    fb: drawFallbackSteveFace },
        { a: 16, n: 17, p: 18, rect: [0, 8, 8, 8],    fb: drawFallbackSteveSide },
        { a: 19, n: 20, p: 21, rect: [8, 0, 8, 8],    fb: drawFallbackSteveTop },
        { a: 22, n: 23, p: 24, rect: [20, 20, 8, 12], fb: drawFallbackSteveBody },
        { a: 25, n: 26, p: 27, rect: [32, 20, 8, 12], fb: drawFallbackSteveBodyBack },
        { a: 28, n: 29, p: 30, rect: [16, 20, 4, 12], fb: drawFallbackSteveBodyBack }
    ];

    for (const slot of steveSlots) {
        workCtx.clearRect(0, 0, texSize, texSize);
        if (sImg) {
            const [rx, ry, rw, rh] = slot.rect;
            workCtx.imageSmoothingEnabled = false;
            workCtx.drawImage(sImg, rx * ux, ry * uy, rw * ux, rh * uy, 0, 0, texSize, texSize);
        } else {
            slot.fb(workCtx, texSize);
        }
        uploadMipmapped(slot.a, false);
    }
    closeSource(sImg);

    workCtx.fillStyle = "rgb(128,128,255)";
    workCtx.fillRect(0, 0, texSize, texSize);
    for (const slot of steveSlots) uploadMipmapped(slot.n, true);

    workCtx.fillStyle = "rgba(255,210,0,0.5)";
    workCtx.fillRect(0, 0, texSize, texSize);
    for (const slot of steveSlots) uploadMipmapped(slot.p, true);

    workCanvas.width = 1;
    workCanvas.height = 1;
    mipCanvas.width = 1;
    mipCanvas.height = 1;

    return { texArray, loadedFiles, totalFiles, texSize };
}
